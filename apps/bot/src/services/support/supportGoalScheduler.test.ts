import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ChannelType, type Client, PermissionFlagsBits } from 'discord.js'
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
    messages: { fetch: async () => message },
    send: async (payload: { components: Array<{ toJSON(): unknown }> }) => {
      sends++; lastContent = JSON.stringify(payload.components.map(c => c.toJSON()))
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
  async function tick() {
    const scheduler = new SupportGoalScheduler(client, db)
    scheduler.start()
    await scheduler.stop()
    assert.equal(state.lastError, null)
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
})
