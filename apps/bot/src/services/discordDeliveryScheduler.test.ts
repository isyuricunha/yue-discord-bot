import test from 'node:test'
import assert from 'node:assert/strict'

import type { PrismaClient } from '@yuebot/database'

import {
  DiscordDeliveryScheduler,
  discord_delivery_retry_delay_ms,
  is_terminal_discord_delivery_error,
} from './discordDeliveryScheduler'

test('durable Discord delivery retry policy', () => {
  assert.equal(discord_delivery_retry_delay_ms(1), 5_000)
  assert.equal(discord_delivery_retry_delay_ms(2), 10_000)
  assert.equal(discord_delivery_retry_delay_ms(20), 300_000)

  assert.equal(is_terminal_discord_delivery_error({ code: 10003 }), true)
  assert.equal(is_terminal_discord_delivery_error({ code: '50007' }), true)
  assert.equal(is_terminal_discord_delivery_error(new Error('temporary network failure')), false)
})

test('stop() waits for an in-flight run_once before resolving (audit finding BOT-007)', async () => {
  let enter_resolve!: () => void
  let release_resolve!: () => void
  const entered = new Promise<void>((resolve) => { enter_resolve = resolve })
  const release = new Promise<void>((resolve) => { release_resolve = resolve })
  let active = false

  const db = { discordDelivery: { findMany: async () => {
    active = true
    enter_resolve()
    await release
    active = false
    return []
  } } } as unknown as Pick<PrismaClient, 'discordDelivery'>
  const scheduler = new DiscordDeliveryScheduler({} as any, db)
  scheduler.start()
  await entered
  const stop_promise = scheduler.stop()
  assert.equal(active, true, 'run_once should still be in flight right after calling stop()')
  release_resolve()
  await stop_promise
  assert.equal(active, false, 'stop() must not resolve before the in-flight run_once finishes')
})

test('a rejected database scan does not produce an unhandled rejection or prevent shutdown', async () => {
  let scans = 0
  const db = { discordDelivery: { findMany: async () => {
    scans++
    throw Error('temporary database failure')
  } } } as unknown as Pick<PrismaClient, 'discordDelivery'>
  const scheduler = new DiscordDeliveryScheduler({} as any, db)
  scheduler.start()
  await scheduler.stop()
  assert.equal(scans,1)
  scheduler.start()
  await scheduler.stop()
  assert.equal(scans,2)
})

test('a worker only acknowledges the exact delivery lease it acquired', async () => {
  const row = { id:'delivery', kind:'user_dm', attempts:2, userId:'user', guildId:null, channelId:null, payload:{message:{content:'test'}} }
  const writes: Array<{where:Record<string,unknown>;data:Record<string,unknown>}>=[]
  const db = { discordDelivery: { findMany:async()=>[row], updateMany:async (args:typeof writes[number])=>{
    writes.push(args)
    return {count:writes.length===1?1:0}
  } } } as unknown as Pick<PrismaClient, 'discordDelivery'>
  const client={users:{fetch:async()=>({send:async()=>undefined})}}
  const scheduler=new DiscordDeliveryScheduler(client as any, db)
  scheduler.start()
  await scheduler.stop()
  assert.equal(writes.length,2)
  assert.equal(writes[0]!.where.attempts,2)
  assert.equal(writes[1]!.where.attempts,3)
  assert.equal(writes[1]!.where.claimedAt,writes[0]!.data.claimedAt)
  assert.equal(writes[1]!.where.deliveredAt,null)
})


test('a transient channel lookup failure is retried rather than permanently discarded', async () => {
  const row = { id:'channel-delivery', kind:'channel_message', attempts:0, userId:null, guildId:'guild', channelId:'channel', payload:{message:{content:'test'}} }
  const writes: Array<{where:Record<string,unknown>;data:Record<string,unknown>}>=[]
  const db = { discordDelivery: { findMany:async()=>[row], updateMany:async (args:typeof writes[number])=>{
    writes.push(args)
    return {count:1}
  } } } as unknown as Pick<PrismaClient, 'discordDelivery'>
  const client={channels:{fetch:async()=>{throw Error('temporary network failure')}}}
  const scheduler=new DiscordDeliveryScheduler(client as any, db)
  scheduler.start()
  await scheduler.stop()
  assert.equal(writes.length,2)
  assert.ok(writes[1]!.data.availableAt instanceof Date)
  assert.equal(writes[1]!.data.failedAt,undefined)
})
