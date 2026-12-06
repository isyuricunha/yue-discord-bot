import assert from 'node:assert/strict'
import test from 'node:test'
import { panel_ai_metrics } from './panel_ai_metrics'

test('reports the real latency window separately from lifetime counters', () => {
  const before = panel_ai_metrics.snapshot().turns
  assert.equal(before.latencySampleCount, 0)
  assert.equal(before.avgLatencyMs, null)
  panel_ai_metrics.recordTurn({ latencyMs: 99999, ok: false })
  for (let i = 0; i < before.latencySampleLimit; i++) {
    panel_ai_metrics.recordTurn({ latencyMs: 10, ok: true })
  }
  const after = panel_ai_metrics.snapshot().turns
  assert.equal(after.total, before.latencySampleLimit + 1)
  assert.equal(after.failed, 1)
  assert.equal(after.latencySampleCount, before.latencySampleLimit)
  assert.equal(after.avgLatencyMs, 10)
  assert.equal(after.maxLatencyMs, 10)
})
