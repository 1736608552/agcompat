// app：重启宿主。必须走 WMI —— 短命控制台里 Start-Process 起的 GUI 子进程会跟着被杀
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { isRunning, killApp, launchApp } from '../util/launch.mjs'
import { join } from 'node:path'

export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'
  const exe = join(cfg.hostRoot || '', 'Antigravity.exe')

  if (sub === 'status') {
    log.raw('app ' + (isRunning() ? '运行中' : '未运行'))
    return EXIT.OK
  }
  if (sub === 'stop') {
    killApp()
    log.ok('已停')
    return EXIT.OK
  }
  if (sub === 'start' || sub === 'restart') {
    if (sub === 'restart' && isRunning()) { killApp(); await new Promise((r) => setTimeout(r, 2500)) }
    const args = opts.cdp ? ['--remote-debugging-port=' + opts.cdp] : []
    const r = launchApp(exe, args)
    log.ok('已启动 pid=' + r.pid + (opts.cdp ? '（CDP ' + opts.cdp + '）' : ''))
    return EXIT.OK
  }
  log.error('app <status|start|stop|restart>')
  return EXIT.FATAL
}
