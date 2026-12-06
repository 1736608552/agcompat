#!/usr/bin/env node
// policy profile 应用器（字节级，与可执行文件格式无关）
//
// profile.json 里的 blockReplacement / sentencePatches / fixedPatches / linePatches
// 全是「字节串 → 字节串」，不依赖 PE/ELF 结构，所以同一个 profile 在 Linux 上照样生效。
//
// 默认 dry-run；--apply 才落盘，且落盘前自动备份 <binary>.pre-patch.bak（只备份一次）。
//
// 用法：
//   node apply-profile.mjs --binary B --profile P              # 预演
//   node apply-profile.mjs --binary B --profile P --apply      # 落盘
//   node apply-profile.mjs --binary B --profile P --verify     # 只校验
//   node apply-profile.mjs --binary B --rollback               # 还原

import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const MARKER_FALLBACK = '**[Policy v3]'
const BACKUP_SUFFIX = '.pre-patch.bak'

const MOJIBAKE = [['鈥?', '—'], ['锛?', '：'], ['銆?', '。'], ['鈥檚', "'s"], ['鈥檛', "'t"]]
const clean = (s) => { let o = String(s); for (const [b, g] of MOJIBAKE) o = o.split(b).join(g); return o }

function parseArgs(argv) {
  const o = { apply: false, rollback: false, verify: false, binary: '', profile: '' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--apply') o.apply = true
    else if (a === '--rollback') o.rollback = true
    else if (a === '--verify') o.verify = true
    else if (a === '--binary') o.binary = argv[++i]
    else if (a.startsWith('--binary=')) o.binary = a.slice(9)
    else if (a === '--profile') o.profile = argv[++i]
    else if (a.startsWith('--profile=')) o.profile = a.slice(10)
  }
  return o
}

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
function countOf(buf, needle) {
  const n = Buffer.from(needle, 'utf8')
  if (!n.length) return 0
  let i = 0, c = 0
  while ((i = buf.indexOf(n, i)) !== -1) { c++; i += n.length }
  return c
}

function buildPlan(profile) {
  const steps = []
  const br = profile.blockReplacement
  if (br?.startAnchor && br?.endAnchor && br?.replacement) {
    steps.push({ kind: 'block', label: 'block', start: br.startAnchor, end: br.endAnchor, repl: clean(br.replacement) })
  }
  const push = (arr, label) => {
    for (const p of arr || []) {
      if (!p?.probe || p.repl === undefined) continue
      steps.push({ kind: 'str', label, probe: p.probe, repl: clean(p.repl) })
    }
  }
  push(profile.sentencePatches, 'sentence')
  push(profile.fixedPatches, 'fixed')
  push(profile.linePatches, 'line')
  return steps
}

function applyBlock(buf, s) {
  const si = buf.indexOf(Buffer.from(s.start, 'utf8'))
  if (si === -1) return { buf, hit: 0 }
  const e = Buffer.from(s.end, 'utf8')
  const ei = buf.indexOf(e, si)
  if (ei === -1) return { buf, hit: 0 }
  const tail = ei + e.length
  const repl = Buffer.from(s.repl, 'utf8')
  return { buf: Buffer.concat([buf.subarray(0, si), repl, buf.subarray(tail)]), hit: 1, span: tail - si }
}

function applyStr(buf, s) {
  const p = Buffer.from(s.probe, 'utf8')
  const r = Buffer.from(s.repl, 'utf8')
  const hits = []
  let i = 0
  while ((i = buf.indexOf(p, i)) !== -1) { hits.push(i); i += p.length }
  if (!hits.length) return { buf, hit: 0 }

  if (p.length === r.length) {
    const out = Buffer.from(buf)
    for (const at of hits) r.copy(out, at)
    return { buf: out, hit: hits.length }
  }
  const parts = []
  let cur = 0
  for (const at of hits) { parts.push(buf.subarray(cur, at), r); cur = at + p.length }
  parts.push(buf.subarray(cur))
  return { buf: Buffer.concat(parts), hit: hits.length }
}

function verify(buf, profile) {
  const must = profile.verify?.mustVanish || []
  const marker = profile?.binary?.marker || MARKER_FALLBACK
  const remain = must.filter((m) => countOf(buf, m) > 0)
  const hasMarker = countOf(buf, marker) > 0
  return { remain, hasMarker, ok: remain.length === 0 && hasMarker }
}

function main() {
  const o = parseArgs(process.argv.slice(2))
  if (!o.binary) { console.error('缺少 --binary'); process.exit(2) }
  if (!existsSync(o.binary)) { console.error('不存在: ' + o.binary); process.exit(2) }
  const bak = o.binary + BACKUP_SUFFIX

  if (o.rollback) {
    if (!existsSync(bak)) { console.error('没有备份: ' + bak); process.exit(1) }
    copyFileSync(bak, o.binary)
    console.log('已还原 <- ' + bak)
    console.log('sha256 ' + sha256(readFileSync(o.binary)))
    process.exit(0)
  }

  if (!o.profile) { console.error('缺少 --profile'); process.exit(2) }
  const profile = JSON.parse(readFileSync(o.profile, 'utf8'))
  let buf = readFileSync(o.binary)
  const size0 = buf.length

  if (o.verify) {
    const v = verify(buf, profile)
    console.log('verify ' + (v.ok ? 'PASS' : 'FAIL') + ' · marker=' + (v.hasMarker ? 'present' : 'MISSING') + ' · 残留=' + v.remain.length)
    v.remain.slice(0, 8).forEach((m) => console.log('  - ' + m.slice(0, 76)))
    process.exit(v.ok ? 0 : 1)
  }

  const plan = buildPlan(profile)
  const report = []
  for (const s of plan) {
    const r = s.kind === 'block' ? applyBlock(buf, s) : applyStr(buf, s)
    buf = r.buf
    report.push({ s, hit: r.hit, span: r.span })
  }

  const total = report.reduce((a, r) => a + r.hit, 0)
  console.log('binary : ' + o.binary)
  console.log('size   : ' + size0 + ' -> ' + buf.length)
  console.log('entries: ' + plan.length + ' · hit ' + total + ' · miss ' + report.filter((r) => !r.hit).length)
  for (const r of report) {
    console.log('  [' + (r.hit ? 'HIT ' : 'miss') + '] x' + r.hit + '  ' +
      (r.s.kind === 'block' ? 'block' : r.s.label + ':' + String(r.s.probe).slice(0, 58)) +
      (r.span ? '  span=' + r.span : ''))
  }

  const v = verify(buf, profile)
  console.log('verify : ' + (v.ok ? 'PASS' : 'FAIL') + ' · marker=' + (v.hasMarker ? 'present' : 'MISSING') + ' · 残留=' + v.remain.length)

  if (!o.apply) { console.log('\n(dry-run) 加 --apply 落盘'); process.exit(0) }
  if (!v.ok) { console.error('\n校验未过，拒绝落盘'); process.exit(1) }

  if (!existsSync(bak)) { copyFileSync(o.binary, bak); console.log('备份 -> ' + bak) }
  else console.log('备份已存在: ' + bak)

  writeFileSync(o.binary, buf)
  console.log('已落盘 · sha256 ' + sha256(readFileSync(o.binary)))
  console.log('还原: node apply-profile.mjs --binary ' + o.binary + ' --rollback')
}

main()
