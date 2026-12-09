import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import Fastify from 'fastify'
import { prisma } from '@yuebot/database'
import giveawayRoutes from './giveaways'
import { giveawayPage, parseGiveawayCursor, parseGiveawayLimit } from '../utils/giveaway_page'

test('giveaway page input is bounded and positions round-trip without losing milliseconds', () => {
  assert.equal(parseGiveawayLimit(undefined), 25)
  for (const bad of ['0', '101', '1.2', '-1', '1e1', '', []]) assert.equal(parseGiveawayLimit(bad), null)
  assert.equal(parseGiveawayLimit('100'), 100)
  for (const bad of ['bad', 'x'.repeat(257), Buffer.from('invalid|id').toString('base64url')]) {
    assert.equal(parseGiveawayCursor(bad), null)
  }
  const now = new Date('2026-01-03T12:00:00.123Z')
  const first = { id: 'anchor-1', createdAt: now }
  const result = giveawayPage([first, { id: 'anchor-2', createdAt: now }], 1)
  assert.deepEqual(result.page, [first])
  assert.deepEqual(parseGiveawayCursor(result.nextCursor), first)
  assert.equal(giveawayPage([first], 1).nextCursor, null)
})

test('large giveaway collections preserve counts, guild boundaries and deterministic independent pages',
  { skip: process.env.RUN_DATABASE_INTEGRATION !== '1' }, async (t) => {
    const scope = randomUUID()
    const guildId = 'giveaway-page-' + scope
    const otherGuild = 'giveaway-other-' + scope
    const app = Fastify()
    app.decorate('authenticate', async (req) => {
      Object.assign(req, { user: { userId: 'fixture', guilds: [guildId] } })
    })
    app.register(giveawayRoutes)
    t.after(async () => { await app.close() })
    await prisma.guild.createMany({ data: [guildId, otherGuild].map((id) => ({ id, name: 'Fixture', ownerId: 'fixture' })) })
    t.after(async () => { await prisma.guild.deleteMany({ where: { id: { in: [guildId, otherGuild] } } }) })
    const createdAt = new Date('2026-01-01T00:00:00.123Z')
    const ids = Array.from({ length: 61 }, (_, i) => `${scope}-${String(i).padStart(3, '0')}`)
    const row = { guildId, title: 'Fixture', description: '', channelId: 'test', creatorId: 'fixture',
      maxWinners: 25, createdAt, endsAt: createdAt }
    await prisma.giveaway.createMany({ data: [
      ...ids.map((id) => ({ ...row, id, publicId: 'public-' + id })),
      { ...row, guildId: otherGuild, id: scope + '-foreign' },
    ] })
    const id = ids[0]
    await prisma.giveawayEntry.createMany({ data: ids.map((entry, i) => ({
      id: entry, giveawayId: id, userId: entry, username: entry, createdAt, disqualified: i === 60,
    })) })
    await prisma.giveawayWinner.createMany({ data: ids.slice(0, 30).map((winner) => ({
      id: winner, giveawayId: id, userId: winner, username: winner, createdAt,
    })) })

    const path = '/' + guildId + '/giveaways'
    const call = async (url: string) => {
      const response = await app.inject({ method: 'GET', url })
      assert.equal(response.statusCode, 200, response.body)
      return response.json()
    }
    assert.equal((await app.inject({ method: 'GET', url: path + '?limit=101' })).statusCode, 400)
    assert.equal((await app.inject({ method: 'GET', url: path + '/' + id + '?winnerCursor=bad' })).statusCode, 400)
    assert.equal((await app.inject({ method: 'GET', url: path + '/' + scope + '-foreign' })).statusCode, 404)
    assert.equal((await app.inject({ method: 'GET', url: '/' + otherGuild + '/giveaways' })).statusCode, 403)
    const first = await call(path)
    assert.deepEqual(first.giveaways.map((g: { id: string }) => g.id), ids.slice(36).reverse())
    await prisma.giveaway.delete({ where: { id: ids[36] } })
    const second = await call(path + '?cursor=' + first.nextCursor)
    assert.deepEqual(second.giveaways.map((g: { id: string }) => g.id), ids.slice(11,36).reverse())
    const last = await call(path + '?cursor=' + second.nextCursor)
    assert.equal(last.giveaways.length, 11)
    assert.equal(last.nextCursor, null)

    const detail = path + '/public-' + id
    const top = await call(detail)
    assert.deepEqual(top.giveaway._count, { entries: 60, winners: 30 })
    assert.deepEqual(top.giveaway.entries.map((x: { id: string }) => x.id), ids.slice(35,60).reverse())
    assert.deepEqual(top.giveaway.winners.map((x: { id: string }) => x.id), ids.slice(0,25))
    const more = await call(detail + '?entryCursor=' + top.entryNextCursor)
    assert.deepEqual(more.giveaway.entries.map((x: { id: string }) => x.id), ids.slice(10,35).reverse())
    assert.equal(more.winnerNextCursor, top.winnerNextCursor)
    const final = await call(detail + '?entryCursor=' + more.entryNextCursor + '&winnerCursor=' + top.winnerNextCursor)
    assert.deepEqual(final.giveaway.entries.map((x: { id: string }) => x.id), ids.slice(0,10).reverse())
    assert.deepEqual(final.giveaway.winners.map((x: { id: string }) => x.id), ids.slice(25,30))
    assert.equal(final.entryNextCursor, null)
    assert.equal(final.winnerNextCursor, null)
  })
