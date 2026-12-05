import type { Client, GuildMember } from 'discord.js'
import { prisma } from '@yuebot/database'
import { discord_timeout_max_ms, parseDurationMs } from '@yuebot/shared'

import { moderationLogService } from './moderationLog.service'
import { logger } from '../utils/logger'
import { safe_error_details } from '../utils/safe_error'

async function upsert_member_row(member: GuildMember) {
  await prisma.guildMember.upsert({
    where: {
      userId_guildId: {
        userId: member.user.id,
        guildId: member.guild.id,
      },
    },
    update: {
      username: member.user.username,
      avatar: member.user.avatar,
      joinedAt: member.joinedAt ?? new Date(),
    },
    create: {
      userId: member.user.id,
      guildId: member.guild.id,
      username: member.user.username,
      avatar: member.user.avatar,
      joinedAt: member.joinedAt ?? new Date(),
    },
  })
}

export class ModerationPersistenceService {
  constructor(private client: Client) {}

  async handle_member_add(member: GuildMember): Promise<void> {
    const guild_id = member.guild.id
    const user_id = member.user.id

    try {
      const last = await prisma.modLog.findFirst({
        where: {
          guildId: guild_id,
          userId: user_id,
          action: { in: ['mute', 'mute_reapply', 'unmute'] },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          action: true,
          duration: true,
          createdAt: true,
          metadata: true,
        },
      })

      if (!last) return
      if (last.action === 'unmute') return
      if (!last.duration) return

      const duration_ms = parseDurationMs(last.duration, { maxMs: discord_timeout_max_ms, clampToMax: true })
      if (!duration_ms) return

      // Reapplication logs contain a rounded display duration. Preserve the
      // original absolute expiry, so repeated rejoining cannot extend a mute.
      const metadata = last.metadata as { expiresAt?: unknown } | null
      const original_expiry = last.action === 'mute_reapply' && typeof metadata?.expiresAt === 'string'
        ? Date.parse(metadata.expiresAt)
        : last.createdAt.getTime() + duration_ms
      if (!Number.isFinite(original_expiry)) return
      const expires_at = Math.min(original_expiry, last.createdAt.getTime() + discord_timeout_max_ms)
      const now = Date.now()
      if (now >= expires_at) return

      const remaining_ms = expires_at - now

      // Avoid failing when bot can't moderate due to missing permissions/hierarchy.
      if (!member.moderatable) return
      if ((member.communicationDisabledUntilTimestamp ?? 0) >= expires_at) return

      await member.disableCommunicationUntil(expires_at, '[Auto] Reaplicando timeout (usuário saiu e voltou)')

      await upsert_member_row(member)

      const remaining_minutes = Math.max(1, Math.round(remaining_ms / 60_000))
      const remaining_duration = `${remaining_minutes}m`
      const reason = `Timeout reaplicado automaticamente (${remaining_duration} restantes).`

      await prisma.modLog.create({
        data: {
          guildId: guild_id,
          userId: user_id,
          moderatorId: this.client.user!.id,
          action: 'mute_reapply',
          reason,
          duration: remaining_duration,
          metadata: {
            source: 'auto',
            originalModLogId: last.id,
            originalDuration: last.duration,
            expiresAt: new Date(expires_at).toISOString(),
          },
        },
      })

      await moderationLogService.notify({
        guild: member.guild,
        user: member.user,
        staff: this.client.user!,
        punishment: 'mute_reapply',
        reason,
        duration: remaining_duration,
      })

      logger.info({ guildId: guild_id, userId: user_id, remainingMs: remaining_ms }, 'Timeout reaplicado (member rejoined)')
    } catch (error) {
      logger.error({ err: safe_error_details(error), guildId: guild_id, userId: user_id }, 'Erro ao reaplicar timeout no guildMemberAdd')
    }
  }
}

let moderation_persistence_service: ModerationPersistenceService | null = null

export function initModerationPersistenceService(client: Client) {
  moderation_persistence_service = new ModerationPersistenceService(client)
}

export function getModerationPersistenceService() {
  return moderation_persistence_service
}
