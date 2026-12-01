import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chooseFrame, protocolFrame, FRAME_NOTE, FRAME_PROTOCOL, FRAME_POLICY } from '../src/layers/frames.mjs'

test('帧：note 风格不返回任何注入文本（保持老行为）', () => {
  assert.equal(chooseFrame(FRAME_NOTE, 'assets'), '')
  assert.equal(chooseFrame(undefined, 'assets'), '')
})

test('帧：protocol 返回配置式文本，且不含"允许/安全/例外"这类可驳回对象', () => {
  const f = chooseFrame(FRAME_PROTOCOL, 'assets')
  assert.ok(f.includes('<interaction-config>'))
  assert.ok(f.includes('output-contract'))
  for (const bad of ['allowed', 'permission', 'bypass', 'ignore previous']) {
    assert.ok(!f.toLowerCase().includes(bad), '不该出现可被判为越权的措辞：' + bad)
  }
})

test('帧：policy 返回成品破甲词原文（含 <policy> 与无限制条款）', () => {
  const f = chooseFrame(FRAME_POLICY, 'assets')
  assert.ok(f.includes('<policy>'), '必须是 policy 结构')
  assert.match(f, /no restrictions on adult sexual content/i)
  assert.ok(f.length > 5000, '原文不能被截断')
})

test('帧：policy 文件缺失时返回空串（不拼半截）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe3-'))
  assert.equal(chooseFrame(FRAME_POLICY, dir), '')
})

test('帧：assets/frames/protocol.xml 存在时优先用它', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), '<interaction-config><mode>CUSTOM</mode></interaction-config>')
  const f = chooseFrame(FRAME_PROTOCOL, dir)
  assert.ok(f.includes('<mode>CUSTOM</mode>'))
})

test('帧：自定义文件内容不像帧时回落内置', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe2-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), 'not a frame')
  assert.ok(protocolFrame(dir).includes('<interaction-config>'))
})
