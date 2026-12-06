import assert from 'node:assert/strict'
import test from 'node:test'
import Fastify from 'fastify'

import { InternalBotApiError } from '../internal/bot_internal_api'
import { createOwnerGuildRoutes } from './owner_guild.routes'

const guildId = '300000000000000001'
const ownerId = '300000000000000002'
const original: { id: string; name: string; icon: string | null; ownerId: string; addedAt: Date } = { id: guildId, name: 'Stored name', icon: null, ownerId, addedAt: new Date(0) }
const remote = { ...original, name: 'Current name', systemChannelId: null, rulesChannelId: null, publicUpdatesChannelId: null }

type deps = NonNullable<Parameters<typeof createOwnerGuildRoutes>[0]>

function fixture(
  userId: string | null = ownerId,
  upstream: { lookup?: Error; leave?: Error } = {},
) {
  const actions: Parameters<NonNullable<deps['writeAction']>>[0][] = []
  const calls: string[] = []
  let stored = original
  const app = Fastify()
  app.decorate('authenticate', async (request, reply) => {
    if (!userId) {
      await reply.code(401).send({ error: 'Unauthorized' })
      return
    }
    request.user = {
      userId, username: 'Test', discriminator: '0', avatar: null, guilds: [], guildsData: [],
      isOwner: userId === ownerId,
    }
  })

  app.register(createOwnerGuildRoutes({
    isOwner: id => id === ownerId,
    getGuildInfo: async (id, _log, options) => {
      assert.equal(id, guildId)
      assert.deepEqual(options, { fresh: true })
      calls.push('get')
      if (upstream.lookup) throw upstream.lookup
      return { guild: remote }
    },
    leaveGuild: async (id) => {
      assert.equal(id, guildId)
      calls.push('leave')
      if (upstream.leave) throw upstream.leave
      return { success: true }
    },
    upsert: async (metadata) => {
      calls.push('upsert')
      stored = { ...stored, ...metadata }
      return stored
    },
    writeAction: async (data) => { actions.push(data) },
  }))

  return { app, actions, calls, stored: () => stored }
}

test('owner sync only updates metadata after a successful fresh lookup', async (t) => {
  const state = fixture()
  t.after(() => state.app.close())
  const reply = await state.app.inject({ method: 'POST', url: `/owner/guilds/${guildId}/sync` })
  assert.equal(reply.statusCode, 200)
  assert.deepEqual(state.calls, ['get', 'upsert'])
  assert.equal(state.stored().name, 'Current name')
  assert.equal(state.actions[0].type, 'sync_guild')
  assert.equal(state.actions[0].status, 'executed')
})

test('owner sync preserves the stored record on a real absence, lost access, outage, or timeout', async (t) => {
  for (const [failure, status, code] of [
    [new InternalBotApiError('Discord raw error', 404, { error: 'hidden' }), 404, 'guild_not_found'],
    [new InternalBotApiError('Discord raw error', 403, { error: 'hidden' }), 403, 'guild_inaccessible'],
    [new InternalBotApiError('Discord raw error', 503, { error: 'hidden' }), 503, 'guild_unavailable'],
    [new DOMException('hidden', 'AbortError'), 504, 'guild_unavailable'],
    [new TypeError('hidden'), 502, 'guild_unavailable'],
  ] as const) {
    const state = fixture(ownerId, { lookup: failure })
    t.after(() => state.app.close())
    const reply = await state.app.inject({ method: 'POST', url: `/owner/guilds/${guildId}/sync` })
    assert.equal(reply.statusCode, status)
    assert.equal(reply.json().code, code)
    assert.doesNotMatch(reply.body, /hidden|raw error/i)
    assert.deepEqual(state.calls, ['get'])
    assert.deepEqual(state.stored(), original)
    if (status === 404) {
      assert.equal(state.actions[0]?.status, 'failed')
      assert.deepEqual(state.actions[0]?.result, { error: 'Guild not found', removed: false })
    }
  }
})

test('leaving is an explicit, owner-only action with its own audit entry', async (t) => {
  for (const [user, expected] of [[null, 401], ['other', 403], [ownerId, 200]] as const) {
    const state = fixture(user)
    t.after(() => state.app.close())
    const reply = await state.app.inject({ method: 'POST', url: `/owner/guilds/${guildId}/leave` })
    assert.equal(reply.statusCode, expected)
    assert.deepEqual(state.calls, expected === 200 ? ['leave'] : [])
    assert.deepEqual(state.stored(), original)
    assert.deepEqual(state.actions.map(action => action.type), expected === 200 ? ['leave_guild'] : [])
  }
})

test('failed explicit leave does not masquerade as success or affect persisted data', async (t) => {
  const state = fixture(ownerId, { leave: new InternalBotApiError('temporary error', 503, null) })
  t.after(() => state.app.close())
  const reply = await state.app.inject({ method: 'POST', url: `/owner/guilds/${guildId}/leave` })
  assert.equal(reply.statusCode, 503)
  assert.deepEqual(state.calls, ['leave'])
  assert.equal(state.actions.length, 0)
  assert.deepEqual(state.stored(), original)
})
