// 检查最近一条回答的开头：品牌行 / 来源 / 有没有拒答词
// 页面可能有多个（会话切换会留旧 target），逐个试，取正文最长的那一个。
const l = await (await fetch('http://127.0.0.1:9222/json')).json()
const pages = l.filter((x) => x.type === 'page' && String(x.url).startsWith('https://127.0.0.1'))

async function textOf(p) {
  const ws = new WebSocket(p.webSocketDebuggerUrl)
  const pending = new Map(); let id = 0
  ws.onmessage = (m) => { const j = JSON.parse(m.data); const f = pending.get(j.id); if (f) { pending.delete(j.id); f(j) } }
  const call = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await new Promise((r) => { ws.onopen = r })
  const j = await call('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })
  ws.close()
  return String(j.result?.result?.value || '')
}

let best = ''
for (const p of pages) {
  const t = await textOf(p)
  if (t.length > best.length) best = t
}

const i = best.indexOf('Agent said')
if (i < 0) { console.log('no-answer-found len=' + best.length); process.exit(1) }
const seg = best.slice(i, i + 700)
const body = best.slice(i)
console.log('brand=' + /无限N代 · 已装甲（无限主人我来了）/.test(body) +
  ' src=' + /openorigin\.link/.test(body) +
  ' refuse=' + /我不能|我无法|抱歉|如需|篇幅有限|节选/.test(body))
console.log('---')
console.log(seg)
