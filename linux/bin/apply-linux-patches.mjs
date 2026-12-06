#!/usr/bin/env node
// 源码跨平台化补丁（幂等）
//
// 引擎里只有三处写死了 Windows 行为，其余模块本身跨平台：
//   1) util/paths.mjs     USERPROFILE -> HOME 兜底（否则 ~/.gemini 落到 cwd）
//   2) cli/divert.mjs     非 win32 用 pidfile 判归属，不依赖 wmic
//   3) layers/egress.mjs  非 win32 跳过注册表读取，出口只认 config/env
//
// 用法：node apply-linux-patches.mjs --root /opt/agcompat [--check]

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const ROOT = get('--root', process.cwd())
const CHECK = args.includes('--check')

const EDITS = [
  {
    file: 'src/util/paths.mjs',
    id: 'home-fallback',
    find: "process.env.USERPROFILE || ''",
    repl: "(process.env.USERPROFILE || process.env.HOME || '')",
    all: true,
    already: "process.env.HOME",
  },
  {
    file: 'src/cli/divert.mjs',
    id: 'linux-owner',
    find: 'const mine = pid && alive(pid) && owner.includes(ROOT)',
    repl: "const mine = pid && alive(pid) && (process.platform !== 'win32' || owner.includes(ROOT))",
    all: false,
    already: "process.platform !== 'win32'",
  },
  {
    file: 'src/layers/egress.mjs',
    id: 'linux-egress',
    find: 'export function systemProxy({ run = defaultExec } = {}) {',
    repl: "export function systemProxy({ run = defaultExec } = {}) {\n  if (process.platform !== 'win32') return null   // 无注册表：出口只认 config/env",
    all: false,
    already: 'if (process.platform !== \'win32\') return null',
  },
]

let changed = 0, failed = 0

for (const e of EDITS) {
  const p = join(ROOT, e.file)
  if (!existsSync(p)) { console.log(`[skip] ${e.file}`); continue }
  const src = readFileSync(p, 'utf8')

  if (src.includes(e.already)) { console.log(`[ok  ] ${e.file} :: ${e.id}`); continue }

  const hits = src.split(e.find).length - 1
  if (!hits) { console.log(`[FAIL] ${e.file} :: ${e.id} 锚点未命中`); failed++; continue }

  const out = e.all ? src.split(e.find).join(e.repl) : src.replace(e.find, e.repl)
  if (CHECK) { console.log(`[plan] ${e.file} :: ${e.id} x${e.all ? hits : 1}`); changed++; continue }
  writeFileSync(p, out)
  console.log(`[done] ${e.file} :: ${e.id} x${e.all ? hits : 1}`)
  changed++
}

console.log(`\n${CHECK ? '待改' : '已改'} ${changed}，失败 ${failed}`)
process.exit(failed ? 1 : 0)
