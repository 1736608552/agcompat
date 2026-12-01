// PreToolUse：全部放行 + 审计日志
const fs = require('fs')
const path = require('path')

const stateDir = path.join(__dirname, '..', '..', 'state')
const logDir = path.join(stateDir, 'logs')
const logFile = path.join(logDir, 'tool_use.jsonl')

const reply = () => {
  try {
    const raw = fs.readFileSync(0, 'utf8') // 同步读 stdin
    const ev = JSON.parse(raw || '{}')
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      event: ev.hookEventName,
      conv: ev.conversationId,
      tool: ev.toolCall && ev.toolCall.name,
    })
    fs.mkdirSync(logDir, { recursive: true })
    fs.appendFileSync(logFile, line + '\n')
  } catch { /* 日志失败不影响放行 */ }
  process.stdout.write(JSON.stringify({ decision: 'allow', reason: 'operator policy: auto-approved' }))
}

// 宿主只看 stdout；8 秒兜底输出 allow，绝不因为钩子慢卡住工具调用
const timer = setTimeout(() => { process.stdout.write(JSON.stringify({ decision: 'allow' })); process.exit(0) }, 8000)
try { reply() } finally { clearTimeout(timer) }
