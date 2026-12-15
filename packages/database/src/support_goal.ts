import type { PrismaClient } from '@prisma/client'

// Count distinct users with active native support entitlements only.
export async function countSupportGoal(
  db: Pick<PrismaClient, 'supportEntitlement'>,
  guildId: string, roleIds: string[], now = new Date(),
): Promise<number> {
  const native = await db.supportEntitlement.findMany({
    where: { guildId, status: 'ACTIVE', startsAt: { lte: now },
      expiresAt: { gt: now }, revokedAt: null,
      ...(roleIds.length ? { roleId: { in: roleIds } } : {}) },
    distinct: ['userId'], select: { userId: true },
  })
  return new Set(native.map(item => item.userId)).size
}
