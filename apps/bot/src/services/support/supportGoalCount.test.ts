import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countSupportGoal, type PrismaClient } from '@yuebot/database'

test('counts distinct native supporters, scoped to active grants and selected roles', async () => {
  const now = new Date('2026-12-02T00:00:00Z')
  let where: unknown
  const db = { supportEntitlement: { findMany: async (query: { where: unknown }) => {
    where = query.where
    return [{ userId: 'a' }, { userId: 'a' }, { userId: 'b' }]
  } } } as unknown as Pick<PrismaClient, 'supportEntitlement'>
  assert.equal(await countSupportGoal(db, 'guild', ['role'], now), 2)
  assert.deepEqual(where, { guildId: 'guild', status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now }, revokedAt: null, roleId: { in: ['role'] } })
  assert.equal(await countSupportGoal(db, 'other', [], now), 2)
  assert.deepEqual(where, { guildId: 'other', status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now }, revokedAt: null })
})
