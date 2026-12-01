// doctor：环境门。写 exe/asar 前必须过。
import { existsSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { EXIT } from '../util/args.mjs'
import { processRunning, listening } from '../probe/alive.mjs'

export async function run(cfg, { flags }) {
  const items = []
  const push = (name, ok, detail = '') => items.push({ name, ok, detail })

  push('node>=20', Number(process.versions.node.split('.')[0]) >= 20, process.versions.node)
  push('宿主目录', Boolean(cfg.hostRoot), cfg.hostRoot || '未找到')
  push('language_server.exe', existsSync(cfg.binaryPath || ''), cfg.binaryPath || '')
  push('app.asar', existsSync(cfg.asarPath || ''), cfg.asarPath || '')

  // 可写性：在 asar 同目录试写临时文件（比只看进程名可靠）
  let writable = false
  try {
    const probe = join(cfg.hostRoot || '', 'resources', '.agarmor-write-test')
    writeFileSync(probe, 'x')
    rmSync(probe, { force: true })
    writable = true
  } catch { writable = false }
  push('resources 可写', writable, writable ? '' : '被占用或权限不足')

  // 应用在跑 / 端口被占都是装好之后的常态，按信息项报，不算环境不合格
  const app = processRunning('Antigravity.exe').running ? { running: true } : processRunning('Antigravity.exe')
  push('Antigravity 状态', true, app.running ? '运行中 → 写 exe/asar 会 deferred；重启用 agarmor app restart' : '未运行 → 可直接写 exe/asar')
  for (const port of [cfg.divert?.port ?? 50100, cfg.hud?.port ?? 50101]) {
    let busy = listening(port).listening
    if (!busy) { await new Promise((r) => setTimeout(r, 200)); busy = listening(port).listening }
    push(`端口 ${port}`, true, busy ? '被占用' : '空闲')
  }

  const ok = items.every((i) => i.ok)
  if (flags.json) { console.log(JSON.stringify({ ok, items }, null, 2)); return ok ? EXIT.OK : EXIT.ACTION }
  for (const i of items) console.log(`${i.ok ? 'OK  ' : 'WARN'} ${i.name}${i.detail ? '  ' + i.detail : ''}`)
  return ok ? EXIT.OK : EXIT.ACTION
}
