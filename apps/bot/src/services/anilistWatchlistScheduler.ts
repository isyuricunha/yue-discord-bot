import type { Client } from 'discord.js'
import { logger } from '../utils/logger'
import { safe_error_details } from '../utils/safe_error'
import { aniListService } from './anilist.service'
import { anilistWatchlistService } from './anilistWatchlist.service'
import { compute_watchlist_scheduler_outcome } from './anilistWatchlistScheduler.logic'
import { Queue, Worker, Job } from 'bullmq'
import { get_redis_connection } from './queue.connection'

function to_unix_seconds(date: Date) {
  return Math.floor(date.getTime() / 1000)
}

export class AniListWatchlistScheduler {
  private queue: Queue
  private worker: Worker

  constructor(_client: Client, options: { connection?: ReturnType<typeof get_redis_connection>; queueName?: string } = {}) {
    const redis_connection = options.connection ?? get_redis_connection()
    const queueName = options.queueName ?? 'anilist-queue'
    this.queue = new Queue(queueName, { connection: redis_connection as any })
    this.worker = new Worker(
      queueName,
      async (job: Job) => {
        if (job.name === 'tick') await this.tick()
      },
      { connection: redis_connection as any },
    )
    this.queue.on('error', err => logger.warn({ err: safe_error_details(err) }, 'AniList queue error'))
    this.worker.on('error', err => logger.warn({ err: safe_error_details(err) }, 'AniList worker error'))
    this.worker.on('failed', (job, err) => {
      logger.error({ err: safe_error_details(err), jobId: job?.id }, '❌ Erro no Worker do AniList Watchlist')
    })
  }

  async start() {
    // Migrate only the legacy repeat configuration owned by this scheduler.
    await this.queue.removeRepeatable('tick', { every: 60_000 }, 'anilist-tick')
    await this.queue.upsertJobScheduler('anilist-watchlist-v2', { every: 60_000 }, {
      name: 'tick', data: {}, opts: {
        removeOnComplete: true,
        removeOnFail: { count: 100, age: 24 * 60 * 60 },
      },
    })
    logger.info('📺 AniList watchlist scheduler (BullMQ) started')
  }

  async stop() {
    // Do not delete a shared recurring schedule when one worker exits.
    await this.worker.close()
    await this.queue.close()
    logger.info('📺 AniList watchlist scheduler (BullMQ) stopped')
  }

  private async tick() {
    try {
      const now = new Date()
      const now_sec = to_unix_seconds(now)
      const due = await anilistWatchlistService.get_due_anime_items(now)
      // One lookup per anime per cycle, including failed lookups. A provider
      // outage must not multiply requests by the number of subscribers.
      const airing = new Map<number, ReturnType<typeof aniListService.get_anime_next_airing_episode>>()
      for (const item of due) {
        const claimed = await anilistWatchlistService.claim_for_tick({ id: item.id, now })
        if (!claimed) continue
        let lookup = airing.get(item.mediaId)
        if (!lookup) {
          lookup = aniListService.get_anime_next_airing_episode({ animeId: item.mediaId })
          airing.set(item.mediaId, lookup)
        }
        await this.process_one({ now, now_sec, item, lookup })
      }
    } catch (error) {
      logger.error({ err: safe_error_details(error) }, 'Erro ao processar AniList watchlist scheduler')
    }
  }

  private async process_one(input: {
    now: Date
    now_sec: number
    lookup: ReturnType<typeof aniListService.get_anime_next_airing_episode>
    item: {
      id: string
      userId: string
      mediaId: number
      title: string
      siteUrl: string | null
      imageUrl: string | null
      nextAiringAt: number | null
      nextAiringEpisode: number | null
      lastNotifiedAiringAt: number | null
    }
  }) {
    const { now, now_sec, item } = input

    try {
      const next = await input.lookup
      const outcome = compute_watchlist_scheduler_outcome({
        nowMs: now.getTime(),
        nowSec: now_sec,
        cachedNextAiringAt: item.nextAiringAt,
        cachedNextAiringEpisode: item.nextAiringEpisode,
        next,
        lastNotifiedAiringAt: item.lastNotifiedAiringAt,
      })

      if (outcome.shouldNotify) {
        if (!outcome.notifyAiringAt || !outcome.notifyEpisode) {
          logger.error({ anilistWatchlistItemId: item.id, outcome }, 'Invalid AniList notification outcome')
          await anilistWatchlistService.update_airing_cache({
            id: item.id,
            claimedAt: now,
            nextAiringAt: outcome.nextAiringAt,
            nextAiringEpisode: outcome.nextAiringEpisode,
            nextCheckAt: new Date(outcome.nextCheckAtMs),
          })
          return
        }

        await anilistWatchlistService.queue_episode_notifications({
          id: item.id,
          claimedAt: now,
          userId: item.userId,
          title: item.title,
          siteUrl: item.siteUrl,
          imageUrl: item.imageUrl,
          airingAt: outcome.notifyAiringAt,
          episode: outcome.notifyEpisode,
          nextAiringAt: outcome.nextAiringAt,
          nextAiringEpisode: outcome.nextAiringEpisode,
          nextCheckAt: new Date(outcome.nextCheckAtMs),
        })
        return
      }

      await anilistWatchlistService.update_airing_cache({
        id: item.id,
        claimedAt: now,
        nextAiringAt: outcome.nextAiringAt,
        nextAiringEpisode: outcome.nextAiringEpisode,
        nextCheckAt: new Date(outcome.nextCheckAtMs),
      })
    } catch (error) {
      logger.error({ err: safe_error_details(error), anilistWatchlistItemId: item.id }, 'Erro ao processar item da watchlist AniList')
      await anilistWatchlistService.update_airing_cache({
        id: item.id,
        claimedAt: now,
        nextAiringAt: item.nextAiringAt,
        nextAiringEpisode: item.nextAiringEpisode,
        nextCheckAt: new Date(now.getTime() + 15 * 60 * 1000),
      })
    }
  }
}
