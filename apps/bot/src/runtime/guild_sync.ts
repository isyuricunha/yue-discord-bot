import { DiscordAPIError, Events, RESTJSONErrorCodes, type Client } from 'discord.js'
import { CONFIG } from '../config'
import { safe_error_details } from '../utils/safe_error'
import { reconcileGuildMembership } from './guild_reconciliation'
import { prisma } from '@yuebot/database'

import { logger } from '../utils/logger'
import { map_with_concurrency } from '../utils/concurrency'

const GUILD_SYNC_CONCURRENCY = 5

export async function prune_stale_guilds_from_database(discord_client: Client) {
  if (!CONFIG.discord.reconcileOfflineGuildRemovals) return
  const connection = new AbortController()
  const invalidate = () => connection.abort()
  discord_client.on(Events.ShardDisconnect, invalidate)
  discord_client.on(Events.ShardReconnecting, invalidate)
  try {
    const removed = await reconcileGuildMembership(true, {
      isStable: () => !connection.signal.aborted && discord_client.isReady() &&
        discord_client.user?.id === CONFIG.discord.clientId,
      isCached: id => discord_client.guilds.cache.has(id),
      listStored: async () => (await prisma.guild.findMany({ select: { id: true } })).map(g => g.id),
      listRemote: async (after, limit) => [...(await discord_client.guilds.fetch({ after, limit })).keys()],
      confirmAbsent: async id => {
        try {
          await discord_client.guilds.fetch({ guild: id, force: true, cache: false, withCounts: false })
          return false
        } catch (error) {
          if (error instanceof DiscordAPIError &&
            ((error.status === 404 && error.code === RESTJSONErrorCodes.UnknownGuild) ||
             (error.status === 403 && error.code === RESTJSONErrorCodes.MissingAccess))) return true
          throw error
        }
      },
      remove: async ids => (await prisma.guild.deleteMany({ where: { id: { in: ids } } })).count,
    })
    if (removed) logger.info({ count: removed }, 'Removed confirmed offline guild departures')
  } catch (error) {
    logger.warn({ error: safe_error_details(error) }, 'Could not verify guild departures; keeping guild data')
  } finally {
    discord_client.off(Events.ShardDisconnect, invalidate)
    discord_client.off(Events.ShardReconnecting, invalidate)
  }
}

export async function sync_guilds_to_database(discord_client: Client) {
  const guilds = Array.from(discord_client.guilds.cache.values())
  const started_at = Date.now()
  let failed_count = 0

  logger.info(
    {
      guildCount: guilds.length,
      concurrency: GUILD_SYNC_CONCURRENCY,
    },
    '🔄 Sincronizando guilds no banco de dados...'
  )

  await map_with_concurrency(guilds, GUILD_SYNC_CONCURRENCY, async (guild) => {
    try {
      await prisma.guild.upsert({
        where: { id: guild.id },
        update: {
          name: guild.name,
          icon: guild.icon,
          ownerId: guild.ownerId,
        },
        create: {
          id: guild.id,
          name: guild.name,
          icon: guild.icon,
          ownerId: guild.ownerId,
        },
      })
    } catch (error) {
      failed_count += 1
      logger.error(
        { error, guildId: guild.id },
        '❌ Erro ao sincronizar guild no banco'
      )
    }
  })

  logger.info(
    {
      guildCount: guilds.length,
      failedCount: failed_count,
      durationMs: Date.now() - started_at,
    },
    '✅ Sincronização de guilds concluída'
  )
}
