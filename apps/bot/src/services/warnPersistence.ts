import { Prisma } from '@yuebot/database'
import { with_serializable_retry } from '../utils/prisma-transaction'

type warn_input = {
  guildId: string
  userId: string
  username: string
  avatar: string | null
  joinedAt: Date
  moderatorId: string
  reason: string
  metadata?: Prisma.InputJsonValue
}

export async function record_warning(input: warn_input) {
  const { guildId, userId, username, avatar, joinedAt, moderatorId, reason, metadata } = input
  return with_serializable_retry(async tx => {
    const member = await tx.guildMember.upsert({
      where: { userId_guildId: { guildId, userId } },
      update: { warnings: { increment: 1 }, username, avatar },
      create: { guildId, userId, username, avatar, joinedAt, warnings: 1 },
    })
    await tx.modLog.create({ data: { guildId, userId, moderatorId, reason, action: 'warn', metadata } })
    return member
  }, { max_attempts: 10 })
}

export async function remove_warnings(input: { guildId: string; userId: string; moderatorId: string; quantity: number | null }) {
  const { guildId, userId, moderatorId, quantity } = input
  if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity <= 0)) throw new Error('Invalid warning quantity')
  return with_serializable_retry(async tx => {
    const where = { userId_guildId: { guildId, userId } }
    const member = await tx.guildMember.findUnique({ where, select: { warnings: true } })
    if (!member || member.warnings <= 0) return null
    const previousWarnings = member.warnings
    const newWarnings = quantity === null ? 0 : Math.max(0, previousWarnings - quantity)
    // Retire oldest active warnings first. warnExpiredAt denotes inactive warn
    // records; the unwarn audit preserves the reason for their retirement.
    const active = await tx.modLog.findMany({
      where: { guildId, userId, action: 'warn', warnExpiredAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
      ...(newWarnings === 0 ? {} : { take: previousWarnings - newWarnings }),
    })
    await tx.modLog.updateMany({
      where: { guildId, userId, id: { in: active.map(row => row.id) }, warnExpiredAt: null },
      data: { warnExpiredAt: new Date() },
    })
    await tx.guildMember.update({ where, data: { warnings: newWarnings } })
    await tx.modLog.create({ data: {
      guildId, userId, moderatorId, action: 'unwarn',
      reason: quantity === null ? 'Todos os avisos removidos' : `Removidos ${previousWarnings - newWarnings} aviso(s)`,
      metadata: { retiredWarningIds: active.map(row => row.id) },
    } })
    return { previousWarnings, newWarnings }
  }, { max_attempts: 10 })
}
