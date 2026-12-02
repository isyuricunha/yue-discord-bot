import type { PrismaClient } from '@prisma/client'

// Native and linked website benefits share the same Discord identity. Count
// only currently valid grants, not payment rows or manually assigned roles.
export async function countSupportGoal(
  db: Pick<PrismaClient, 'supportEntitlement' | 'sharedNobreMirror'>,
  guildId: string, roleIds: string[], now = new Date(),
): Promise<number> {
  const roleFilter = roleIds.length ? { roleId: { in: roleIds } } : {}
  const bridgeRole = process.env.VB_SHARED_NOBRE_ROLE_ID
  const bridgeEnabled = process.env.VB_SHARED_NOBRE_ENABLED === '1' &&
    process.env.VB_SHARED_NOBRE_GUILD_ID === guildId && Boolean(bridgeRole) &&
    (!roleIds.length || roleIds.includes(bridgeRole!))
  const [native, shared] = await Promise.all([
    db.supportEntitlement.findMany({
      where: { guildId, status: 'ACTIVE', startsAt: { lte: now },
        expiresAt: { gt: now }, revokedAt: null, ...roleFilter },
      distinct: ['userId'], select: { userId: true },
    }),
    bridgeEnabled ? db.sharedNobreMirror.findMany({
      where: { guildId, linked: true, expiresAt: { gt: now }, roleId: bridgeRole },
      select: { discordId: true },
    }) : Promise.resolve([]),
  ])
  return new Set([...native.map(item => item.userId), ...shared.map(item => item.discordId)]).size
}
