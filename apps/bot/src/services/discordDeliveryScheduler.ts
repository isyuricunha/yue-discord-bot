import { Client, EmbedBuilder } from 'discord.js'
import { createHash } from 'node:crypto'
import {
  prisma,
  SupportEntitlementStatus,
  SupportRoleSyncStatus,
  type DiscordDelivery,
  type PrismaClient,
} from '@yuebot/database'
import { COLORS, EMOJIS } from '@yuebot/shared'
import { getSendableChannel } from '../utils/discord'
import { pollService, type poll_option } from './poll.service'
import { supportService } from './support/support.service'
import { logger } from '../utils/logger'
import { safe_error_details } from '../utils/safe_error'

const INTERVAL_MS = 5_000
const CLAIM_LEASE_MS = 2 * 60_000
const RUN_WAIT_POLL_MS = 50
const MAX_ATTEMPTS = 12
const MAX_BACKOFF_MS = 5 * 60_000

class TerminalDeliveryError extends Error {}

function error_code(error: unknown): string {
  const code = (error as { code?: unknown })?.code
  return typeof code === 'string' || typeof code === 'number' ? String(code) : ''
}

export function is_terminal_discord_delivery_error(error: unknown): boolean {
  if (error instanceof TerminalDeliveryError) return true
  return new Set(['10003', '10007', '10008', '10013', '50001', '50007', '50013']).has(error_code(error))
}

export function discord_delivery_retry_delay_ms(attempt: number): number {
  const exponent = Math.max(0, Math.min(10, attempt - 1))
  return Math.min(MAX_BACKOFF_MS, 5_000 * (2 ** exponent))
}

function error_message(error: unknown): string {
  // Persist diagnostic codes, never arbitrary upstream messages, which may
  // contain user content, credentials, request URLs or provider response bodies.
  const code = error_code(error)
  if (/^[0-9]{1,10}$/.test(code) || /^[A-Z][A-Z0-9_]{1,63}$/.test(code)) return `discord_delivery_error:${code}`
  if (error instanceof TerminalDeliveryError && /^[a-z_]{1,100}$/.test(error.message)) return error.message
  return 'discord_delivery_failed'
}

function payload_of(row: DiscordDelivery): Record<string, unknown> {
  if (!row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload)) return {}
  return row.payload as Record<string, unknown>
}

function required_string(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new TerminalDeliveryError(`invalid_${name}`)
  return value
}

function required_number(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TerminalDeliveryError(`invalid_${name}`)
  return value
}

function delivery_log_data(row: DiscordDelivery, attempt: number) {
  return {
    deliveryId: row.id,
    kind: row.kind,
    guildId: row.guildId,
    channelId: row.channelId,
    userId: row.userId,
    attempt,
  }
}

export class DiscordDeliveryScheduler {
  private timer: NodeJS.Timeout | null = null
  private running = false

  constructor(private readonly client: Client, private readonly db: Pick<PrismaClient, 'discordDelivery'> = prisma) {}

  start() {
    if (this.timer) return
    const tick = () => {
      void this.run_once().catch(error => {
        logger.warn({ err: safe_error_details(error) }, 'Discord delivery scheduler failed')
      })
    }
    this.timer = setInterval(tick, INTERVAL_MS)
    this.timer.unref?.()
    tick()
    logger.info('📨 Scheduler de entregas Discord iniciado')
  }

  async stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }

    // Waits for any in-flight run_once() so shutdown does not race a live
    // delivery attempt against Prisma disconnecting (audit finding BOT-007).
    while (this.running) {
      await new Promise((resolve) => setTimeout(resolve, RUN_WAIT_POLL_MS))
    }
  }

  private async run_once() {
    if (this.running) return
    this.running = true
    try {
      const now = new Date()
      const lease_cutoff = new Date(now.getTime() - CLAIM_LEASE_MS)
      const due = await this.db.discordDelivery.findMany({
        where: {
          deliveredAt: null,
          failedAt: null,
          availableAt: { lte: now },
          OR: [{ claimedAt: null }, { claimedAt: { lte: lease_cutoff } }],
        },
        orderBy: [{ availableAt: 'asc' }, { createdAt: 'asc' }],
        take: 50,
      })

      for (const row of due) {
        const claimed_at = new Date()
        const claimed = await this.db.discordDelivery.updateMany({
          where: {
            id: row.id,
            deliveredAt: null,
            failedAt: null,
            availableAt: { lte: claimed_at },
            attempts: row.attempts,
            OR: [{ claimedAt: null }, { claimedAt: { lte: lease_cutoff } }],
          },
          data: { claimedAt: claimed_at, attempts: { increment: 1 } },
        })
        if (claimed.count === 0) continue

        const attempt = row.attempts + 1
        try {
          await this.deliver(row)
          const acknowledged = await this.db.discordDelivery.updateMany({
            where: { id: row.id, claimedAt: claimed_at, attempts: attempt, deliveredAt: null, failedAt: null },
            data: { deliveredAt: new Date(), claimedAt: null, lastError: null },
          })
          if (!acknowledged.count) continue

          const log_data = delivery_log_data(row, attempt)
          if (row.kind === 'free_game_announcement') {
            logger.info(log_data, '✅ Jogo grátis entregue no Discord')
          } else {
            logger.debug(log_data, '✅ Entrega Discord concluída')
          }
        } catch (error) {
          const terminal = is_terminal_discord_delivery_error(error) || attempt >= MAX_ATTEMPTS
          const message = error_message(error)
          const acknowledged = await this.db.discordDelivery.updateMany({
            where: { id: row.id, claimedAt: claimed_at, attempts: attempt, deliveredAt: null, failedAt: null },
            data: terminal
              ? { failedAt: new Date(), claimedAt: null, lastError: message }
              : {
                  claimedAt: null,
                  availableAt: new Date(Date.now() + discord_delivery_retry_delay_ms(attempt)),
                  lastError: message,
                },
          })
          if (!acknowledged.count) continue
          const log_data = {
            ...delivery_log_data(row, attempt),
            terminal,
            errorCode: message,
          }
          if (terminal) logger.error(log_data, '❌ Entrega Discord falhou permanentemente')
          else logger.warn(log_data, '⚠️ Entrega Discord falhou; nova tentativa agendada')
        }
      }
    } finally {
      this.running = false
    }
  }

  private message_options(row: DiscordDelivery, message: unknown) {
    if (typeof message !== 'string' && (!message || typeof message !== 'object' || Array.isArray(message))) {
      throw new TerminalDeliveryError('invalid_message')
    }
    const options = typeof message === 'string' ? { content: message } : message
    return {
      allowedMentions: { parse: [] },
      ...options,
      nonce: createHash('sha256').update(row.id).digest('hex').slice(0,25),
      enforceNonce: true,
    }
  }

  private async send_channel_message(row: DiscordDelivery, channel_id: string, message: unknown) {
    const channel = await this.client.channels.fetch(channel_id)
    const sendable = getSendableChannel(channel)
    if (!sendable) throw new TerminalDeliveryError('channel_not_sendable')
    if (row.guildId && (!channel || !('guildId' in channel) || channel.guildId !== row.guildId)) throw new TerminalDeliveryError('channel_guild_mismatch')
    await sendable.send(this.message_options(row, message) as any)
  }

  private async send_user_message(row: DiscordDelivery, user_id: string, message: unknown) {
    const user = await this.client.users.fetch(user_id)
    await user.send(this.message_options(row, message) as any)
  }

  private async deliver(row: DiscordDelivery): Promise<void> {
    const payload = payload_of(row)

    if (row.kind === 'channel_message' || row.kind === 'free_game_announcement') {
      await this.send_channel_message(row, required_string(row.channelId, 'channel_id'), payload.message)
      return
    }

    if (row.kind === 'user_dm') {
      await this.send_user_message(row, required_string(row.userId, 'user_id'), payload.message)
      return
    }

    if (row.kind === 'poll_expiration_notification' || row.kind === 'poll_expiration_message_edit') {
      await this.deliver_poll_expiration(row, required_string(payload.pollId, 'poll_id'))
      return
    }

    if (row.kind === 'giveaway_result') {
      await this.deliver_giveaway_result(row, required_string(payload.giveawayId, 'giveaway_id'))
      return
    }

    if (row.kind === 'giveaway_message_edit') {
      await this.deliver_giveaway_message_edit(row, required_string(payload.giveawayId, 'giveaway_id'))
      return
    }

    if (row.kind === 'giveaway_winner_dm') {
      await this.deliver_giveaway_winner_dm(
        row,
        required_string(payload.giveawayId, 'giveaway_id'),
        required_string(payload.userId, 'user_id'),
      )
      return
    }

    if (row.kind === 'anilist_episode_dm' || row.kind === 'anilist_episode_channel') {
      const embed = this.build_anilist_embed(payload)
      if (row.kind === 'anilist_episode_dm') {
        await this.send_user_message(row, required_string(row.userId, 'user_id'), { embeds: [embed] })
      } else {
        const user_id = required_string(row.userId, 'user_id')
        await this.send_channel_message(row, required_string(row.channelId, 'channel_id'), {
          content: `<@${user_id}>`,
          embeds: [embed],
          allowedMentions: { users: [user_id] },
        })
      }
      return
    }

    if (row.kind === 'support_payment_dm') {
      await this.deliver_support_payment_dm(row, payload)
      return
    }

    if (row.kind === 'support_reminder_dm') {
      await this.deliver_support_reminder_dm(row, payload)
      return
    }

    if (row.kind === 'support_role_remove') {
      await this.deliver_support_role_remove(row, payload)
      return
    }

    throw new TerminalDeliveryError(`unknown_delivery_kind:${row.kind}`)
  }

  private async deliver_poll_expiration(row: DiscordDelivery, poll_id: string) {
    const poll = await prisma.poll.findUnique({ where: { id: poll_id } })
    if (!poll || !poll.ended) return
    if (row.guildId !== poll.guildId || row.channelId !== poll.channelId) {
      throw new TerminalDeliveryError('poll_delivery_scope_mismatch')
    }
    const results = { ...poll, options: poll.options as poll_option[] }
    if (row.kind === 'poll_expiration_notification') {
      if (poll.expirationNotifiedAt) return
      await this.send_channel_message(row, poll.channelId, pollService.buildPollExpirationNotification(results))
      await prisma.poll.updateMany({
        where: { id: poll.id, expirationNotifiedAt: null },
        data: { expirationNotifiedAt: new Date() },
      })
      return
    }

    if (poll.expirationMessageUpdatedAt) return
    const channel = await this.client.channels.fetch(poll.channelId)
    if (!channel || !channel.isTextBased() || !('guildId' in channel) || channel.guildId !== poll.guildId) {
      throw new TerminalDeliveryError('poll_channel_not_editable')
    }
    await channel.messages.edit(poll.messageId, { embeds: [pollService.buildPollResultsEmbed(results)] })
    await prisma.poll.updateMany({
      where: { id: poll.id, expirationMessageUpdatedAt: null },
      data: { expirationMessageUpdatedAt: new Date() },
    })
  }

  private async deliver_giveaway_result(row: DiscordDelivery, giveaway_id: string) {
    const giveaway = await prisma.giveaway.findUnique({
      where: { id: giveaway_id },
      include: { winners: true },
    })
    if (!giveaway || !giveaway.ended || giveaway.cancelled) return
    if (row.guildId !== giveaway.guildId) throw new TerminalDeliveryError('giveaway_delivery_scope_mismatch')

    const winners = giveaway.winners
    const results = winners.length === 0
      ? 'Nenhum participante elegível. O sorteio foi encerrado sem vencedores.'
      : giveaway.format === 'list' && winners[0]?.prize
        ? winners.map((winner) => `<@${winner.userId}>: **${winner.prize}**`).join('\n')
        : winners.map((winner) => `<@${winner.userId}>`).join(', ')

    const embed = new EmbedBuilder()
      .setTitle((winners.length === 0 ? `😔 Sorteio Finalizado: ${giveaway.title}` : `🎊 Sorteio Finalizado: ${giveaway.title}`).slice(0,256))
      .setDescription(winners.length === 0 ? results : `**Vencedores:**\n${results.length > 3960 ? results.slice(0,3960) + '\n… Lista extensa; consulte todos os vencedores no painel.' : results}\n\nParabéns! 🎉`)
      .setColor(winners.length === 0 ? 0xEF4444 : 0x10B981)
      .setTimestamp()

    if (winners.length > 0) embed.setFooter({ text: `${winners.length} vencedor(es)` })
    await this.send_channel_message(row, giveaway.channelId, { embeds: [embed] })
  }

  private async deliver_giveaway_message_edit(row: DiscordDelivery, giveaway_id: string) {
    const giveaway = await prisma.giveaway.findUnique({
      where: { id: giveaway_id },
      include: { _count: { select: { winners: true, entries: true } } },
    })
    if (!giveaway?.messageId || !giveaway.ended || giveaway.cancelled) return
    if (row.guildId !== giveaway.guildId) throw new TerminalDeliveryError('giveaway_delivery_scope_mismatch')

    const channel = await this.client.channels.fetch(giveaway.channelId, { force: true })
    const sendable = getSendableChannel(channel)
    if (!sendable) throw new TerminalDeliveryError('channel_not_sendable')
    if (!channel || !('guildId' in channel) || channel.guildId !== giveaway.guildId) throw new TerminalDeliveryError('channel_guild_mismatch')
    const message = await sendable.messages.fetch({ message: giveaway.messageId, force: true })
    if (message.author.id !== this.client.user?.id) throw new TerminalDeliveryError('giveaway_message_not_owned')
    const oldEmbed = message.embeds?.[0]
    if (!oldEmbed) return

    const embed = new EmbedBuilder()
       .setTitle(`🏁 ${giveaway.title}`.slice(0,256))
      .setDescription((oldEmbed.description || giveaway.description || 'Sorteio finalizado.').slice(0,4096))
      .addFields(
        { name: '🏆 Vencedores', value: String(giveaway._count.winners), inline: true },
        { name: '⏰ Finalizado', value: `<t:${Math.floor(giveaway.endsAt.getTime() / 1000)}:R>`, inline: true },
        { name: '📋 Participantes', value: String(giveaway._count.entries), inline: true },
      )
      .setColor(0xEF4444)
      .setFooter({ text: 'Sorteio finalizado!' })
      .setTimestamp(giveaway.endsAt)

    await message.edit({ embeds: [embed] })
  }

  private async deliver_giveaway_winner_dm(row: DiscordDelivery, giveaway_id: string, user_id: string) {
    const winner = await prisma.giveawayWinner.findUnique({
      where: { giveawayId_userId: { giveawayId: giveaway_id, userId: user_id } },
      include: { giveaway: true },
    })
    if (!winner || winner.notified || !winner.giveaway.ended || winner.giveaway.cancelled) return
    if (row.guildId !== winner.giveaway.guildId || row.userId !== winner.userId) throw new TerminalDeliveryError('giveaway_delivery_scope_mismatch')

    const guild = await this.client.guilds.fetch(winner.giveaway.guildId).catch(() => null)
    const server_name = guild?.name ?? 'Servidor desconhecido'
    const embed = new EmbedBuilder()
      .setColor(COLORS.GIVEAWAY)
      .setTitle(`${EMOJIS.GIVEAWAY} Parabéns! Você ganhou um sorteio!`)
       .setDescription(`Você foi selecionado como vencedor no sorteio: **${winner.giveaway.title.slice(0, 1000)}**`)
      .addFields(
        { name: '🎁 Sorteio', value: winner.giveaway.title.slice(0,1024) || 'Sorteio', inline: true },
        { name: '🏠 Servidor', value: server_name.slice(0,1024), inline: true },
        ...(winner.prize ? [{ name: '🎯 Prêmio', value: winner.prize.slice(0,1024), inline: false }] : []),
      )
      .setFooter({ text: 'Obrigado por participar! 🎉', iconURL: this.client.user?.avatarURL() || undefined })
      .setTimestamp()

    await this.send_user_message(row, winner.userId, { embeds: [embed] })
    await prisma.giveawayWinner.update({ where: { id: winner.id }, data: { notified: true } })
  }

  private build_anilist_embed(payload: Record<string, unknown>) {
    const title = required_string(payload.title, 'title')
    const airing_at = required_number(payload.airingAt, 'airing_at')
    const episode = required_number(payload.episode, 'episode')
    const site_url = typeof payload.siteUrl === 'string' ? payload.siteUrl : null
    const image_url = typeof payload.imageUrl === 'string' ? payload.imageUrl : null

    const embed = new EmbedBuilder()
      .setColor(COLORS.INFO)
      .setTitle(`${EMOJIS.INFO} Novo episódio disponível!`)
      .setDescription(`**${title}**${site_url ? `\n${site_url}` : ''}`)
      .addFields(
        { name: 'Episódio', value: String(episode), inline: true },
        { name: 'Quando', value: `<t:${airing_at}:F> (<t:${airing_at}:R>)`, inline: true },
      )
    if (image_url) embed.setThumbnail(image_url)
    return embed
  }

  private assert_entitlement_scope(row: DiscordDelivery, entitlement: { guildId: string; userId: string }) {
    if (row.guildId !== entitlement.guildId || row.userId !== entitlement.userId) {
      throw new TerminalDeliveryError('support_delivery_scope_mismatch')
    }
  }

  private async deliver_support_payment_dm(row: DiscordDelivery, payload: Record<string, unknown>) {
    const entitlement_id = required_string(payload.entitlementId, 'entitlement_id')
    const entitlement = await prisma.supportEntitlement.findUnique({ where: { id: entitlement_id } })
    if (!entitlement) return
    this.assert_entitlement_scope(row, entitlement)
    const now = new Date()
    if (entitlement.status !== SupportEntitlementStatus.ACTIVE || entitlement.revokedAt || entitlement.startsAt > now || entitlement.expiresAt <= now) return
    if (entitlement.roleSyncStatus !== SupportRoleSyncStatus.SYNCED) throw new Error('support_role_not_synced')

    const guild = await this.client.guilds.fetch(required_string(row.guildId, 'guild_id')).catch(() => null)
    if (!guild) throw new Error('support_guild_unavailable')
    const expires_at = entitlement.expiresAt
    await this.send_user_message(row, required_string(row.userId, 'user_id'), {
      content:
        `Seu pagamento em **${guild.name}** foi confirmado e o cargo foi atualizado.\n` +
        `Expira em: <t:${Math.floor(expires_at.getTime() / 1000)}:F>`,
      allowedMentions: { parse: [] },
    })
  }

  private async deliver_support_reminder_dm(row: DiscordDelivery, payload: Record<string, unknown>) {
    const entitlement_id = required_string(payload.entitlementId, 'entitlement_id')
    const expected_expiration = required_string(payload.expiresAt, 'expires_at')
    const entitlement = await prisma.supportEntitlement.findUnique({ where: { id: entitlement_id } })
    if (!entitlement) return
    this.assert_entitlement_scope(row, entitlement)
    if (entitlement.status !== SupportEntitlementStatus.ACTIVE || entitlement.revokedAt || entitlement.startsAt > new Date()) return
    if (entitlement.expiresAt.toISOString() !== expected_expiration || entitlement.expiresAt.getTime() <= Date.now()) return

    const guild = await this.client.guilds.fetch(required_string(row.guildId, 'guild_id')).catch(() => null)
    if (!guild) throw new Error('support_guild_unavailable')
    await this.send_user_message(row, required_string(row.userId, 'user_id'), {
      content:
        `Seu apoio em **${guild.name}** expira em <t:${Math.floor(entitlement.expiresAt.getTime() / 1000)}:F>.\n` +
        'Use `/apoiar` no servidor se quiser renovar.',
      allowedMentions: { parse: [] },
    })

    await prisma.supportAuditEvent.create({
      data: {
        guildId: entitlement.guildId,
        userId: entitlement.userId,
        action: 'support.reminder_sent',
        metadata: { roleId: entitlement.roleId },
      },
    })
  }

  private async deliver_support_role_remove(row: DiscordDelivery, payload: Record<string, unknown>) {
    const entitlement_id = required_string(payload.entitlementId, 'entitlement_id')
    const entitlement = await prisma.supportEntitlement.findUnique({ where: { id: entitlement_id } })
    if (!entitlement) return

    this.assert_entitlement_scope(row, entitlement)
    if (entitlement.expiresAt.toISOString() !== required_string(payload.expiresAt, 'expires_at')) return

    if (entitlement.status === SupportEntitlementStatus.ACTIVE && entitlement.expiresAt.getTime() > Date.now()) {
      return
    }

    const result = await supportService.remove_entitlement_role(this.client, entitlement_id)
    if (result.status === 'failed') throw new Error('support_role_remove_failed')
  }
}
