import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { get_ranked_suggestions } from './community.routes'

const enabled = process.env.RUN_DATABASE_INTEGRATION === '1'

test('ranks the complete guild/timeframe by net score even beyond 1000 rows', { skip: !enabled }, async () => {
  const guildId = randomUUID()
  const otherGuild = randomUUID()
  await prisma.guild.createMany({ data: [guildId, otherGuild].map(id => ({ id, name: 'Ranking test', ownerId: 'owner' })) })
  const now = new Date()
  const older = new Date(now.getTime() - 1000)
  const outside = new Date(now.getTime() - 86400000)
  const make = (id: string, guild: string, upvotes: number, downvotes: number, createdAt: Date) => ({
    id: guild + '-' + id, guildId: guild, userId: 'user', sourceChannelId: 'channel',
    sourceMessageId: id, messageId: guild + '-message-' + id, content: 'test', upvotes, downvotes, createdAt,
  })
  try {
    await prisma.suggestion.createMany({ data: [
      ...Array.from({ length: 1001 }, (_, i) => make('noisy-' + i, guildId, 100, 100, now)),
      make('winner', guildId, 20, 0, older),
      make('tie-a', guildId, 25, 10, now),
      make('tie-b', guildId, 25, 10, now),
      make('tie-old', guildId, 25, 10, older),
      make('tie-fewer-upvotes', guildId, 15, 0, now),
      make('outside', guildId, 999, 0, outside),
      make('other-guild', otherGuild, 999, 0, now),
    ] })
    const rows = await get_ranked_suggestions(guildId, new Date(now.getTime() - 60000), 5)
    assert.deepEqual(rows.map(row => row.id), ['winner','tie-a','tie-b','tie-old','tie-fewer-upvotes'].map(id => guildId + '-' + id))
    assert.ok(rows.every(row => row.createdAt instanceof Date && row.content === 'test'))
  } finally {
    await prisma.guild.deleteMany({ where: { id: { in: [guildId, otherGuild] } } })
  }
})
