import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { prisma } from '@yuebot/database'
import { get_blocked_guild_ids, update_blocked_guild } from './owner_guild_blocklist'

const enabled = process.env.RUN_DATABASE_INTEGRATION === '1'

test('concurrent guild block/unblock operations preserve all distinct changes and the corresponding audit records',
  { skip: !enabled }, async () => {
    const actorUserId = `blocklist-fixture-${randomUUID()}`
    const guilds: string[] = Array.from({ length: 6 }, () => randomUUID())
    const where = { id: 'global' }
    const baseline = await get_blocked_guild_ids()
    const old = await prisma.botSettings.findUnique({ where })
    try {
      await Promise.all(guilds.map(guildId => update_blocked_guild({ guildId, blocked: true, actorUserId })))
      assert.deepEqual(new Set(await get_blocked_guild_ids()), new Set([...baseline, ...guilds]))

      const results = await Promise.all(guilds.slice(0, 3).map(guildId =>
        update_blocked_guild({ guildId, blocked: false, actorUserId })))
      assert.deepEqual(new Set(await get_blocked_guild_ids()), new Set([...baseline, ...guilds.slice(3)]))

      const records = await prisma.ownerActionLog.findMany({ where: { actorUserId } })
      assert.equal(records.length, 9)
      for (const guildId of guilds) {
        const entry = records.find(row => row.type === 'block_guild' &&
          (row.request as { guildId?: string }).guildId === guildId)
        assert.ok((entry?.result as { blockedGuildIds: string[] }).blockedGuildIds.includes(guildId))
      }
      for (const [index, guildId] of guilds.slice(0, 3).entries()) {
        const entry = records.find(row => row.type === 'unblock_guild' &&
          (row.request as { guildId?: string }).guildId === guildId)
        assert.ok(!results[index]?.includes(guildId))
        assert.deepEqual(entry?.result, { blockedGuildIds: results[index] })
      }
    } finally {
      await prisma.ownerActionLog.deleteMany({ where: { actorUserId } })
      // Restore only this fixture's IDs without touching unrelated test settings.
      const others = (await get_blocked_guild_ids()).filter(id => !guilds.includes(id))
      if (old || others.length) await prisma.botSettings.update({ where, data: { blockedGuildIds: others } })
      else await prisma.botSettings.deleteMany({ where })
    }
  })
