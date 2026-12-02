import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultSupportGoal, supportGoalProgress, supportGoalSchema } from '@yuebot/shared'
import { buildSupportGoalMessage, renderSupportGoalBar } from './supportGoalMessage'

test('progress supports empty, complete and exceeded goals', () => {
  assert.deepEqual(supportGoalProgress(0, 50), { remaining: 50, percent: 0, ratio: 0, achieved: false })
  assert.deepEqual(supportGoalProgress(60, 50), { remaining: 0, percent: 120, ratio: 1, achieved: true })
  assert.equal(supportGoalProgress(37, 50).percent, 74)
})

test('configuration rejects invalid channels, targets and links', () => {
  assert.equal(supportGoalSchema.safeParse({ ...defaultSupportGoal, enabled: true }).success, false)
  assert.equal(supportGoalSchema.safeParse({ ...defaultSupportGoal, target: 0 }).success, false)
  assert.equal(supportGoalSchema.safeParse({ ...defaultSupportGoal, buttonUrl: 'javascript:alert(1)' }).success, false)
  assert.equal(supportGoalSchema.safeParse({ ...defaultSupportGoal, buttonUrl: 'https://a:b@example.com' }).success, false)
  assert.equal(supportGoalSchema.safeParse(defaultSupportGoal).success, true)
})

test('native Discord message serializes, prevents pings, and celebrates achievement', () => {
  const goal = { ...defaultSupportGoal, buttonUrl: 'https://example.com' }
  const payload = buildSupportGoalMessage(goal, 50)
  assert.match(JSON.stringify(payload.components.map(c => c.toJSON())), /Meta alcançada/)
  assert.deepEqual(payload.allowedMentions.parse, [])
  assert.match(JSON.stringify(buildSupportGoalMessage(goal, 1, true).components.map(c => c.toJSON())), /Meta pausada/)
})

test('graphical progress uses a real PNG attachment and accessible description', () => {
  const png = renderSupportGoalBar(0.74, '#A78BFA')
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const payload = buildSupportGoalMessage(defaultSupportGoal, 37, false, true)
  assert.equal(payload.files.length, 1)
  assert.match(JSON.stringify(payload.components.map(c => c.toJSON())), /attachment:\/\/support-goal-progress.png/)
  assert.match(JSON.stringify(payload.components.map(c => c.toJSON())), /Progresso: 74%/)
})
