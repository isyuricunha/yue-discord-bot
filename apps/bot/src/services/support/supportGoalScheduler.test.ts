import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ChannelType, DiscordAPIError, type Client, PermissionFlagsBits } from 'discord.js'
import { type GuildSupportGoal, type PrismaClient } from '@yuebot/database'
import { defaultSupportGoal } from '@yuebot/shared'
import { SupportGoalScheduler } from './supportGoalScheduler'

test('publishes once, edits on count changes, preserves identity after restart, pauses and resumes', async () => {
  const state: GuildSupportGoal = {
    ...defaultSupportGoal, guildId: 'guild', enabled: true, channelId: 'channel', roleIds: [], buttonUrl: null,
    pendingNonce: null, pinnedByGoal: false, publishedChannelId: null, messageId: null,
    renderHash: null, lastError: null, lastSyncedAt: null,
  }
  let count = 2
  let sends = 0
  let edits = 0
  let lastContent = ''
  let deleted = false
  let transient = false
  const message = {
    id: 'message', author: { id: 'bot' }, pinned: false,
    edit: async (payload: { components: Array<{ toJSON(): unknown }> }) => {
      edits++; lastContent = JSON.stringify(payload.components.map(c => c.toJSON()))
      return message
    },
    pin: async () => { message.pinned = true },
    unpin: async () => { message.pinned = false },
  }
  const channel = {
    id: 'channel', guildId: 'guild', type: ChannelType.GuildText,
    permissionsFor: () => ({ has: (permissions: bigint | bigint[]) => permissions !== PermissionFlagsBits.AttachFiles }),
    messages: { fetch: async () => {
      if (transient) throw Error('temporary network failure')
      if (deleted) throw new DiscordAPIError({ message: 'Unknown Message', code: 10008 }, 10008, 404, 'GET', 'https://example.invalid', {})
      return message
    } },
    send: async (payload: { components: Array<{ toJSON(): unknown }> }) => {
      sends++; deleted = false; lastContent = JSON.stringify(payload.components.map(c => c.toJSON()))
      return message
    },
  }
  const db = {
    guildSupportGoal: {
      findMany: async () => [{ ...state }],
      update: async ({ data }: { data: Partial<GuildSupportGoal> }) => { Object.assign(state, data); return { ...state } },
      updateMany: async ({ data }: { data: Partial<GuildSupportGoal> }) => { Object.assign(state, data); return { count: 1 } },
    },
    supportEntitlement: { findMany: async () => Array.from({ length: count }, (_, index) => ({ userId: String(index) })) },
    sharedNobreMirror: { findMany: async () => [] },
  } as unknown as Pick<PrismaClient, 'guildSupportGoal' | 'supportEntitlement' | 'sharedNobreMirror'>
  const client = { user: { id: 'bot' }, channels: { fetch: async () => channel } } as unknown as Client
  async function tick(expectError = false) {
    const scheduler = new SupportGoalScheduler(client, db)
    scheduler.start()
    await scheduler.stop()
    assert.equal(Boolean(state.lastError), expectError)
  }
  await tick()
  assert.equal(sends, 1)
  assert.equal(state.messageId, 'message')
  assert.equal(state.pendingNonce, null)
  assert.match(lastContent, /2 \/ 50/)
  await tick()
  assert.equal(edits, 0)
  count = 50
  await tick()
  assert.equal(sends, 1)
  assert.equal(edits, 1)
  assert.match(lastContent, /Meta alcançada/)
  state.enabled = false
  await tick()
  assert.equal(state.renderHash, 'paused')
  assert.match(lastContent, /Meta pausada/)
  state.enabled = true
  await tick()
  assert.equal(sends, 1)
  assert.match(lastContent, /Meta alcançada/)
  assert.equal(state.messageId, 'message')
  state.pinMessage = true
  await tick()
  assert.equal(message.pinned, true)
  assert.equal(state.pinnedByGoal, true)
  state.pinMessage = false
  await tick()
  assert.equal(message.pinned, false)
  assert.equal(state.pinnedByGoal, false)
  state.lastSyncedAt = new Date(0)
  transient = true
  await tick(true)
  assert.equal(sends, 1)
  assert.equal(state.messageId, 'message')
  transient = false
  deleted = true
  await tick()
  assert.equal(sends, 2)
  assert.equal(state.lastError, null)
})
