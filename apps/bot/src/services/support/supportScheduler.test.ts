import test from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from 'discord.js'
import { SupportScheduler } from './supportScheduler'

test('support scheduler drains an active batch before shutdown completes', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let entered!: () => void
  const started = new Promise<void>(resolve => { entered = resolve })
  let reminders = 0
  const scheduler = new SupportScheduler({} as Client, {
    run_expiration_batch: async () => { entered(); await gate },
    run_role_reconciliation_batch: async () => {},
    run_reminder_batch: async () => { reminders++ },
  }, async () => {})
  scheduler.start()
  await started
  let stopped = false
  const stop = scheduler.stop().then(() => { stopped = true })
  await Promise.resolve()
  assert.equal(stopped, false)
  release()
  await stop
  assert.equal(reminders, 1)
  assert.equal(stopped, true)
})
