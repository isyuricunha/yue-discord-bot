import type { FastifyInstance, FastifyReply } from 'fastify'
import { prisma, type Guild, type Prisma } from '@yuebot/database'

import { get_guild_info, InternalBotApiError, leave_guild } from '../internal/bot_internal_api'
import { is_owner } from '../utils/permissions'
import { safe_error_details } from '../utils/safe_error'

type guild_metadata = Pick<Guild, 'id' | 'name' | 'icon' | 'ownerId'>

type owner_guild_deps = {
  getGuildInfo: typeof get_guild_info
  leaveGuild: typeof leave_guild
  upsert: (metadata: guild_metadata) => Promise<Guild>
  writeAction: (data: Prisma.OwnerActionLogCreateInput) => Promise<unknown>
  isOwner: typeof is_owner
}

function send_guild_error(reply: FastifyReply, error: unknown) {
  if (error instanceof InternalBotApiError) {
    if (error.status === 404) {
      return reply.code(404).send({ error: 'Guild not found', code: 'guild_not_found' })
    }
    if (error.status === 403) {
      return reply.code(403).send({ error: 'Bot cannot access the guild', code: 'guild_inaccessible' })
    }
    if (error.status === 503) {
      return reply.code(503).send({ error: 'Discord guild operation unavailable', code: 'guild_unavailable' })
    }
  }
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return reply.code(504).send({ error: 'Discord guild operation timed out', code: 'guild_unavailable' })
  }
  return reply.code(502).send({ error: 'Could not reach the bot', code: 'guild_unavailable' })
}

export function createOwnerGuildRoutes(overrides: Partial<owner_guild_deps> = {}) {
  const deps: owner_guild_deps = {
    getGuildInfo: get_guild_info,
    leaveGuild: leave_guild,
    upsert: (guild) => prisma.guild.upsert({
      where: { id: guild.id },
      update: { name: guild.name, icon: guild.icon, ownerId: guild.ownerId },
      create: guild,
    }),
    writeAction: (data) => prisma.ownerActionLog.create({ data }),
    isOwner: is_owner,
    ...overrides,
  }

  return async function ownerGuildRoutes(fastify: FastifyInstance) {
    fastify.post<{ Params: { guildId: string } }>('/owner/guilds/:guildId/sync', {
      preHandler: [fastify.authenticate],
    }, async (request, reply) => {
      if (!deps.isOwner(request.user.userId)) {
        return reply.code(403).send({ error: 'Forbidden' })
      }

      const { guildId } = request.params
      if (!/^\d{17,20}$/.test(guildId)) {
        return reply.code(400).send({ error: 'Invalid guildId' })
      }

      let info
      try {
        info = await deps.getGuildInfo(guildId, request.log, { fresh: true })
        if (info.guild.id !== guildId) throw new Error('Unexpected guild ID from internal bot API')
      } catch (error: unknown) {
        request.log.warn({ err: safe_error_details(error), guildId }, 'Could not query guild metadata; keeping guild data')
        if (error instanceof InternalBotApiError && error.status === 404) {
          await deps.writeAction({
            actorUserId: request.user.userId,
            type: 'sync_guild',
            status: 'failed',
            request: { guildId },
            result: { error: 'Guild not found', removed: false },
            executedAt: new Date(),
          })
        }
        return send_guild_error(reply, error)
      }

      const { id, name, icon, ownerId, systemChannelId } = info.guild
      const guild = await deps.upsert({ id, name, icon, ownerId })
      await deps.writeAction({
        actorUserId: request.user.userId,
        type: 'sync_guild',
        status: 'executed',
        request: { guildId },
        result: {
          guild: { ...guild, addedAt: guild.addedAt.toISOString() },
          internal: { systemChannelId },
        },
        executedAt: new Date(),
      })

      return reply.send({ success: true, guild })
    })

    fastify.post<{ Params: { guildId: string } }>('/owner/guilds/:guildId/leave', {
      preHandler: [fastify.authenticate],
    }, async (request, reply) => {
      if (!deps.isOwner(request.user.userId)) {
        return reply.code(403).send({ error: 'Forbidden' })
      }

      const { guildId } = request.params
      if (!/^\d{17,20}$/.test(guildId)) {
        return reply.code(400).send({ error: 'Invalid guildId' })
      }

      try {
        await deps.leaveGuild(guildId, request.log)
      } catch (error: unknown) {
        request.log.warn({ err: safe_error_details(error), guildId }, 'Could not leave guild via internal bot API')
        return send_guild_error(reply, error)
      }
      await deps.writeAction({
        actorUserId: request.user.userId,
        type: 'leave_guild',
        status: 'executed',
        request: { guildId },
        result: { success: true },
        executedAt: new Date(),
      })

      return reply.send({ success: true })
    })
  }
}
