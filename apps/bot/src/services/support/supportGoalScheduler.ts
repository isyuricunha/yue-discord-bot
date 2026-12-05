import { createHash, randomBytes } from 'node:crypto'
import { ChannelType, DiscordAPIError, PermissionFlagsBits, type Client, type Message } from 'discord.js'
import { countSupportGoal, prisma, type GuildSupportGoal, type PrismaClient } from '@yuebot/database'
import { logger } from '../../utils/logger'
import { safe_error_details } from '../../utils/safe_error'
import { buildSupportGoalMessage } from './supportGoalMessage'

function missing(error: unknown, code: number) {
  return error instanceof DiscordAPIError && error.code === code
}

export class SupportGoalScheduler {
  private timer: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null
  constructor(private readonly client: Client, private readonly db: Pick<PrismaClient, 'guildSupportGoal' | 'supportEntitlement' | 'sharedNobreMirror'> = prisma) {}

  start() {
    if (this.timer) return
    const tick = () => {
      if (this.running) return
      this.running = this.run().catch(error => {
        logger.warn({ err: safe_error_details(error) }, 'Support goal scheduler failed')
      }).finally(() => { this.running = null })
    }
    this.timer = setInterval(tick, 60000)
    tick()
  }

  async stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await this.running
  }

  private async channel(guildId: string, channelId: string) {
    const channel = await this.client.channels.fetch(channelId, { force: true }).catch(error => {
      if (missing(error, 10003)) return null
      throw error
    })
    if (!channel) return null
    if ((channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
      || channel.guildId !== guildId) throw new Error('Goal channel unavailable or outside the server')
    const permissions = this.client.user && channel.permissionsFor(this.client.user)
    if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) {
      throw new Error('Yue needs View Channel and Read Message History')
    }
    return channel
  }

  private async fetchMessage(channel: NonNullable<Awaited<ReturnType<SupportGoalScheduler['channel']>>>, id: string) {
    try {
      const message = await channel.messages.fetch({ message: id, force: true })
      if (message.author.id !== this.client.user?.id) throw new Error('Goal message is not owned by Yue')
      return message
    } catch (error) {
      if (missing(error, 10008)) return null
      throw error
    }
  }

  private async update(goal: GuildSupportGoal) {
    const where = { guildId: goal.guildId }
    let messageId = goal.messageId
    let publishedChannelId = goal.publishedChannelId
    let pinnedByGoal = goal.pinnedByGoal
    let pendingNonce = goal.pendingNonce
    // Retire the old message instead of leaving stale public progress behind.
    if (messageId && publishedChannelId && (!goal.enabled || publishedChannelId !== goal.channelId)) {
      if (goal.renderHash === 'paused' && !goal.enabled) return
      try {
        const previous = await this.channel(goal.guildId, publishedChannelId)
        const message = previous ? await this.fetchMessage(previous, messageId) : null
        if (message) {
          await message.edit({ ...buildSupportGoalMessage(goal, 0, true), attachments: [] })
          if (message.pinned && pinnedByGoal) await message.unpin()
        }
      } catch (error) {
        if (!missing(error, 10003)) throw error
      }
      if (!goal.enabled) {
        await this.db.guildSupportGoal.update({ where, data: { renderHash: 'paused', pinnedByGoal: false, lastError: null, lastSyncedAt: new Date() } })
        return
      }
      const retired = await this.db.guildSupportGoal.updateMany({
        where: { ...where, enabled: true, channelId: goal.channelId, messageId, publishedChannelId, pendingNonce },
        data: { messageId: null, publishedChannelId: null, renderHash: null, pendingNonce: null, pinnedByGoal: false },
      })
      if (!retired.count) return
      messageId = null
      publishedChannelId = null
      pendingNonce = null
      pinnedByGoal = false
    }
    if (!goal.enabled || !goal.channelId) return

    const count = await countSupportGoal(this.db, goal.guildId, goal.roleIds)
    const baseHash = createHash('sha256').update(JSON.stringify(buildSupportGoalMessage(goal, count).components.map(c => c.toJSON())) + String(goal.pinMessage) + ':v2').digest('hex')
    // Avoid network requests on unchanged progress, but periodically verify
    // that the message still exists, including after a manual deletion.
    if (messageId && goal.renderHash?.startsWith(baseHash + ':') && !goal.lastError &&
      goal.lastSyncedAt && Date.now() - goal.lastSyncedAt.getTime() < 300000) return
    const channel = await this.channel(goal.guildId, goal.channelId)
    if (!channel) throw new Error('Goal channel no longer exists')
    const permissions = this.client.user && channel.permissionsFor(this.client.user)
    if (!permissions?.has(PermissionFlagsBits.SendMessages)) throw new Error('Yue needs Send Messages')
    const withImage = permissions.has(PermissionFlagsBits.AttachFiles)
    const hash = baseHash + (withImage ? ':image' : ':text')
    const payload = () => buildSupportGoalMessage(goal, count, false, withImage)
    let message: Message | null = messageId && publishedChannelId === goal.channelId
      ? await this.fetchMessage(channel, messageId) : null
    if (!message) {
      // Reuse a persisted nonce on transient retries; use a new nonce when
      // publishing after a previous message was successfully recorded.
      const nonce = pendingNonce && publishedChannelId === goal.channelId ? pendingNonce : randomBytes(12).toString('hex')
      const reserved = await this.db.guildSupportGoal.updateMany({
        where: {
          ...where, enabled: true, channelId: goal.channelId,
          pendingNonce, messageId, publishedChannelId,
        },
        data: { pendingNonce: nonce, publishedChannelId: channel.id, messageId: null, renderHash: null },
      })
      if (!reserved.count) return
      message = await channel.send({ ...payload(), nonce, enforceNonce: true })
      pinnedByGoal = false
      // Persist the identity before attempting optional pinning.
      const recorded = await this.db.guildSupportGoal.updateMany({
        where: { ...where, pendingNonce: nonce, publishedChannelId: channel.id, messageId: null },
        data: { messageId: message.id, publishedChannelId: channel.id, renderHash: null, pendingNonce: null, pinnedByGoal: false },
      })
      if (!recorded.count) return
      // A retry can recover an earlier message via Discord nonce enforcement.
      if (goal.pendingNonce === nonce) await message.edit({ ...payload(), attachments: [] })
      await this.db.guildSupportGoal.update({ where, data: { renderHash: hash } })
    } else if (goal.renderHash !== hash) {
      await message.edit({ ...payload(), attachments: [] })
      await this.db.guildSupportGoal.update({ where, data: { renderHash: hash } })
    }
    if (goal.pinMessage && !message.pinned) {
      await message.pin()
      pinnedByGoal = true
    }
    if (!goal.pinMessage && pinnedByGoal) {
      if (message.pinned) await message.unpin()
      pinnedByGoal = false
    }
    await this.db.guildSupportGoal.update({ where, data: { renderHash: hash, pinnedByGoal, lastError: null, lastSyncedAt: new Date() } })
  }

  private async run() {
    const goals = await this.db.guildSupportGoal.findMany({
      where: { OR: [{ enabled: true }, { messageId: { not: null }, OR: [{ renderHash: null }, { renderHash: { not: 'paused' } }] }] },
    })
    for (const goal of goals) {
      try {
        await this.update(goal)
      } catch (error) {
        logger.warn({ err: safe_error_details(error), guildId: goal.guildId }, 'Support goal synchronization failed')
        await this.db.guildSupportGoal.updateMany({ where: { guildId: goal.guildId }, data: {
          lastError: 'Não foi possível sincronizar a mensagem. Confira o canal e as permissões da Yue.',
        } }).catch(() => undefined)
      }
    }
  }
}
