import { setTimeout as delay } from 'node:timers/promises'
import { Prisma, prisma } from '@yuebot/database'

const settings_key = { id: 'global' }
const max_attempts = 8

function guild_ids(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id.trim().length > 0) : []
}

export async function get_blocked_guild_ids() {
  const row = await prisma.botSettings.findUnique({ where: settings_key, select: { blockedGuildIds: true } })
  return guild_ids(row?.blockedGuildIds)
}

export async function update_blocked_guild(
  input: { guildId: string; blocked: boolean; actorUserId: string },
): Promise<string[]> {
  const { guildId, blocked, actorUserId } = input
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const current = await tx.botSettings.findUnique({
          where: settings_key, select: { blockedGuildIds: true },
        })
        const ids = new Set(guild_ids(current?.blockedGuildIds))
        if (blocked) ids.add(guildId)
        else ids.delete(guildId)
        const next = [...ids]
        if (current) {
          await tx.botSettings.update({ where: settings_key, data: { blockedGuildIds: next } })
        } else {
          await tx.botSettings.create({ data: { ...settings_key, blockedGuildIds: next } })
        }
        await tx.ownerActionLog.create({
          data: {
            actorUserId,
            type: blocked ? 'block_guild' : 'unblock_guild',
            status: 'executed',
            request: { guildId, blocked },
            result: { blockedGuildIds: next },
            executedAt: new Date(),
          },
        })
        return next
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) {
      // P2002 can arise when concurrent first writers try to create the global row.
      // Both the setting and its audit entry are retried as one unit.
      const conflict = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || error.code === 'P2002')
      if (!conflict || attempt >= max_attempts) throw error
      await delay(Math.random() * Math.min(200, 10 * 2 ** attempt))
    }
  }
}
