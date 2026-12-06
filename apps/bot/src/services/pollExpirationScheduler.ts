import { prisma } from '@yuebot/database'
import { enqueue_discord_delivery } from './discordDelivery.service'
import { with_serializable_retry } from '../utils/prisma-transaction'
import { logger } from '../utils/logger'
import { safe_error_details } from '../utils/safe_error'

const BATCH_SIZE = 50
const notification_prefix = 'poll:expiration:notification:'
const edit_prefix = 'poll:expiration:edit:'

export class PollExpirationScheduler {
  private interval: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null

  start() {
    if (this.interval) return
    this.interval = setInterval(() => void this.tick(), 60_000)
    void this.tick()
    logger.info('📊 Poll expiration scheduler started')
  }

  async stop() {
    if (this.interval) clearInterval(this.interval)
    this.interval = null
    await this.running
    logger.info('📊 Poll expiration scheduler stopped')
  }

  private tick(): Promise<void> {
    if (!this.running) this.running = this.run_batch().finally(() => { this.running = null })
    return this.running
  }

  async run_batch(now = new Date()) {
    try {
      // Only open polls enter this queue. Older closed polls are never replayed;
      // DiscordDelivery owns every retry after a successful transaction.
      const due = await prisma.poll.findMany({
        where: { ended: false, endsAt: { lte: now } },
        select: { id: true },
        orderBy: [{ endsAt: 'asc' }, { id: 'asc' }],
        take: BATCH_SIZE,
      })
      for (const { id } of due) {
        try {
          await this.close_and_queue(id, now)
        } catch (error) {
          logger.warn({ err: safe_error_details(error), pollId: id }, 'Failed to queue expired poll delivery')
        }
      }
    } catch (error) {
      logger.error({ err: safe_error_details(error) }, 'Error processing poll expiration scheduler')
    }
  }

  private async close_and_queue(id: string, now: Date) {
    await with_serializable_retry(async tx => {
      const closed = await tx.poll.updateMany({
        where: { id, ended: false, endsAt: { lte: now } },
        data: { ended: true },
      })
      if (!closed.count) return
      const poll = await tx.poll.findUniqueOrThrow({ where: { id } })
      const scope = { guildId: poll.guildId, channelId: poll.channelId, payload: { pollId: id } }
      if (!poll.expirationNotifiedAt) {
        await enqueue_discord_delivery(tx, {
          ...scope, dedupeKey: notification_prefix + id, kind: 'poll_expiration_notification',
        })
      }
      if (!poll.expirationMessageUpdatedAt) {
        await enqueue_discord_delivery(tx, {
          ...scope, dedupeKey: edit_prefix + id, kind: 'poll_expiration_message_edit',
        })
      }
    })
  }
}
