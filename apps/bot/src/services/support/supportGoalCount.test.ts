import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countSupportGoal, type PrismaClient } from '@yuebot/database'

test('deduplicates native and shared identities and restricts query to valid benefits', async () => {
  const previous = { enabled: process.env.VB_SHARED_NOBRE_ENABLED, guild: process.env.VB_SHARED_NOBRE_GUILD_ID, role: process.env.VB_SHARED_NOBRE_ROLE_ID }
  process.env.VB_SHARED_NOBRE_ENABLED = '1'
  process.env.VB_SHARED_NOBRE_GUILD_ID = 'guild'
  process.env.VB_SHARED_NOBRE_ROLE_ID = 'role'
  const now = new Date('2026-12-02T00:00:00Z')
  let nativeWhere: unknown
  let sharedWhere: unknown
  let sharedCalls = 0
  const db = {
    supportEntitlement: { findMany: async (query: { where: unknown }) => {
      nativeWhere = query.where
      return [{ userId: 'a' }, { userId: 'a' }, { userId: 'b' }]
    } },
    sharedNobreMirror: { findMany: async (query: { where: unknown }) => {
      sharedCalls++
      sharedWhere = query.where
      return [{ discordId: 'a' }, { discordId: 'c' }]
    } },
  } as unknown as Pick<PrismaClient, 'supportEntitlement' | 'sharedNobreMirror'>
  try {
    assert.equal(await countSupportGoal(db, 'guild', ['role'], now), 3)
    assert.deepEqual(nativeWhere, { guildId: 'guild', status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now }, revokedAt: null, roleId: { in: ['role'] } })
    assert.deepEqual(sharedWhere, { guildId: 'guild', linked: true, expiresAt: { gt: now }, roleId: 'role' })
    assert.equal(await countSupportGoal(db, 'other', [], now), 2)
    assert.equal(await countSupportGoal(db, 'guild', ['other-role'], now), 2)
    process.env.VB_SHARED_NOBRE_ENABLED = '0'
    assert.equal(await countSupportGoal(db, 'guild', [], now), 2)
    assert.equal(sharedCalls, 1)
  } finally {
    for (const [key, value] of Object.entries({ VB_SHARED_NOBRE_ENABLED: previous.enabled, VB_SHARED_NOBRE_GUILD_ID: previous.guild, VB_SHARED_NOBRE_ROLE_ID: previous.role })) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
