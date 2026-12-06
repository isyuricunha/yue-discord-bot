import { can_moderate_target, fetch_moderation_target } from '../utils/moderation_authorization'
import http from 'node:http';
import { PermissionFlagsBits, DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import type { Client, Guild, GuildBasedChannel, GuildMember, Role, User, RESTPostAPIApplicationCommandsJSONBody } from 'discord.js';
import { prisma } from '@yuebot/database';
import { discord_timeout_max_ms, parseDurationMs } from '@yuebot/shared'
import {
  internal_moderation_body_schema,
  internal_music_action_body_schema,
  internal_panel_publish_body_schema,
  internal_profile_body_schema,
  internal_support_role_body_schema,
  type internal_moderation_body,
  type internal_panel_publish_body,
  type internal_profile_body,
  type internal_support_role_body,
} from '@yuebot/shared/internal-api-contract'
import { CONFIG } from '../config';
import { moderationLogService } from '../services/moderationLog.service';
import { ticketService } from '../services/ticket.service';
import { reactionRoleService } from '../services/reactionRole.service'
import { supportService } from '../services/support/support.service'
import { apply_presence, normalize_presence_body } from '../services/presence.service'
import {
  apply_app_description,
  normalize_app_description_body,
  save_app_description_settings,
} from '../services/app_description.service'
import { DiscordAutoModSyncService } from '../services/discordAutoModSync.service'
import { autoModService } from '../services/automod.service'
import { musicService } from '../services/music.service'
import { logger } from '../utils/logger';
import { is_lavalink_player_not_found_error, safe_error_details } from '../utils/safe_error';

type internal_api_options = {
  host: string;
  port: number;
  secret: string;
  maxBodyBytes: number;
};

function guild_operation_failure(error: unknown) {
  if (error instanceof DiscordAPIError) {
    if (error.status === 404 && error.code === RESTJSONErrorCodes.UnknownGuild) {
      return { status: 404, body: { error: 'Guild not found' } }
    }
    if (error.status === 403 && error.code === RESTJSONErrorCodes.MissingAccess) {
      return { status: 403, body: { error: 'Bot cannot access the guild' } }
    }
  }
  return { status: 503, body: { error: 'Discord guild operation unavailable' } }
}

type api_error_body = {
  error: string;
};

function is_internal_api_authorized(req: http.IncomingMessage, options: internal_api_options): boolean {
  const auth = req.headers.authorization;
  return auth === `Bearer ${options.secret}`;
}

async function run_lavalink_action(action: () => unknown): Promise<void> {
  try {
    await action()
  } catch (error: unknown) {
    if (is_lavalink_player_not_found_error(error)) return
    throw error
  }
}

type send_message_body = {
  content: string;
  imageUrl?: string | null;
};

type ticket_panel_publish_body = internal_panel_publish_body
type reaction_role_panel_publish_body = internal_panel_publish_body

type support_role_validate_body = internal_support_role_body

type moderation_action = 'ban' | 'unban' | 'kick' | 'timeout' | 'untimeout'

type moderation_body = internal_moderation_body

type admin_check_response = {
  isAdmin: boolean
}

type bot_permissions_response = {
  permissions: {
    viewAuditLog: boolean
    manageGuild: boolean
    manageRoles: boolean
    manageChannels: boolean
    manageMessages: boolean
    banMembers: boolean
    kickMembers: boolean
    moderateMembers: boolean
    sendMessages: boolean
    embedLinks: boolean
  }
}

type bot_channel_permissions_response = {
  permissions: {
    viewChannel: boolean
    sendMessages: boolean
    embedLinks: boolean
    readMessageHistory: boolean
    pinMessages: boolean
  }
}

type guild_counts_response = {
  approximateMemberCount: number
}

type internal_commands_response = {
  slashCommands: Array<{ name: string; json: RESTPostAPIApplicationCommandsJSONBody }>
  contextMenuCommands: Array<{ name: string; json: RESTPostAPIApplicationCommandsJSONBody }>
}

type bot_stats_response = {
  servers: number
  users: number
}

type presence_update_response = {
  presence: {
    presenceEnabled: boolean
    presenceStatus: string
    activityType: string | null
    activityName: string | null
    activityUrl: string | null
  }
}

type profile_sync_body = internal_profile_body

type profile_sync_response = {
  success: true
  profile: {
    userId: string
    bio: string | null
  }
}

type app_description_update_response = {
  success: true
  appDescription: string | null
}

type music_action_body = {
  action: 'pause' | 'resume' | 'skip' | 'stop' | 'volume'
  volume?: number
}

type music_status_response = {
  hasSession: boolean
  playing: boolean
  paused: boolean
  volume: number
  current: {
    title: string
    uri: string
    author: string
    thumbnail: string | null
    duration: number
    position: number
  } | null
  queue: Array<{
    title: string
    uri: string
    author: string
    duration: number
  }>
}

async function ensure_member_row(input: {
  guildId: string
  userId: string
  username: string
  avatar: string | null
  joinedAt: Date
}) {
  await prisma.guildMember.upsert({
    where: {
      userId_guildId: {
        userId: input.userId,
        guildId: input.guildId,
      },
    },
    update: {
      username: input.username,
      avatar: input.avatar,
    },
    create: {
      userId: input.userId,
      guildId: input.guildId,
      username: input.username,
      avatar: input.avatar,
      joinedAt: input.joinedAt,
    },
  })
}

function send_json(reply: http.ServerResponse, statusCode: number, body: unknown) {
  const payload = JSON.stringify(body);
  reply.statusCode = statusCode;
  reply.setHeader('content-type', 'application/json; charset=utf-8');
  reply.setHeader('content-length', Buffer.byteLength(payload));
  reply.end(payload);
}

function extract_path_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/(channels|roles|members|info)$/);
  if (!match) return null;
  return { guildId: match[1], resource: match[2] as 'channels' | 'roles' | 'members' | 'info' };
}

function extract_send_message_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/channels\/([^/]+)\/messages$/);
  if (!match) return null;
  return { guildId: match[1], channelId: match[2] };
}

function extract_ticket_panel_publish_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/tickets\/panel$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_reaction_role_panel_publish_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/reaction-roles\/panels\/([^/]+)\/publish$/)
  if (!match) return null
  return { guildId: match[1], panelId: match[2] }
}

function extract_moderation_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/moderation\/(ban|unban|kick|timeout|untimeout)$/)
  if (!match) return null
  return { guildId: match[1], action: match[2] as moderation_action }
}

function extract_admin_check_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/permissions\/admin\/([^/]+)$/)
  if (!match) return null
  return { guildId: match[1], userId: match[2] }
}

function extract_bot_permissions_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/permissions\/bot$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_bot_channel_permissions_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/channels\/([^/]+)\/permissions\/bot$/)
  if (!match) return null
  return { guildId: match[1], channelId: match[2] }
}

function extract_guild_counts_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/counts$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_automod_sync_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/automod\/sync$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_music_status_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/music$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_music_action_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/music\/action$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_support_role_validate_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/support\/roles\/validate$/)
  if (!match) return null
  return { guildId: match[1] }
}

function extract_support_payment_verify_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/support\/payments\/([^/]+)\/verify$/)
  if (!match) return null
  return { guildId: match[1], paymentId: match[2] }
}

function extract_support_entitlement_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/support\/entitlements\/([^/]+)\/(sync|remove-role)$/)
  if (!match) return null
  return { guildId: match[1], entitlementId: match[2], action: match[3] as 'sync' | 'remove-role' }
}

function extract_guild_leave_params(pathname: string) {
  const match = pathname.match(/^\/internal\/guilds\/([^/]+)\/leave$/)
  if (!match) return null
  return { guildId: match[1] }
}

function required_permission_for_action(action: moderation_action) {
  switch (action) {
    case 'ban':
    case 'unban':
      return PermissionFlagsBits.BanMembers
    case 'kick':
      return PermissionFlagsBits.KickMembers
    case 'timeout':
    case 'untimeout':
      return PermissionFlagsBits.ModerateMembers
  }
}

function is_valid_moderation_body(body: unknown): body is moderation_body {
  return internal_moderation_body_schema.safeParse(body).success
}

function is_valid_ticket_panel_publish_body(body: unknown): body is ticket_panel_publish_body {
  return internal_panel_publish_body_schema.safeParse(body).success
}

function is_valid_reaction_role_panel_publish_body(body: unknown): body is reaction_role_panel_publish_body {
  return internal_panel_publish_body_schema.safeParse(body).success
}

function is_valid_support_role_validate_body(body: unknown): body is support_role_validate_body {
  return internal_support_role_body_schema.safeParse(body).success
}

function normalize_profile_sync_body(body: unknown): profile_sync_body | null {
  const parsed = internal_profile_body_schema.safeParse(body)
  return parsed.success ? parsed.data : null
}

class InternalApiBodyTooLargeError extends Error {
  constructor() {
    super('Internal API request body is too large')
    this.name = 'InternalApiBodyTooLargeError'
  }
}

async function read_json_body(req: http.IncomingMessage, max_bytes: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    total += buffer.byteLength
    if (total > max_bytes) throw new InternalApiBodyTooLargeError()
    chunks.push(buffer)
  }

  if (chunks.length === 0) return null
  const raw = Buffer.concat(chunks, total).toString('utf8')
  if (!raw.trim()) return null
  return JSON.parse(raw) as unknown
}

async function read_json_body_or_null(req: http.IncomingMessage, max_bytes: number): Promise<unknown> {
  try {
    return await read_json_body(req, max_bytes)
  } catch (error) {
    if (error instanceof InternalApiBodyTooLargeError) throw error
    return null
  }
}

function pick_channel(channel: GuildBasedChannel) {
  return {
    id: channel.id,
    name: channel.name,
    type: channel.type,
  };
}

function pick_role(role: Role) {
  return {
    id: role.id,
    name: role.name,
    color: role.color,
    position: role.position,
    managed: role.managed,
  };
}

function pick_member(member: GuildMember) {
  return {
    userId: member.user.id,
    username: member.user.username,
    avatar: member.user.avatar,
    joinedAt: member.joinedAt ? member.joinedAt.toISOString() : null,
  };
}

// Cache state for bot stats
const bot_stats_cache = {
  value: { servers: 0, users: 0 } as bot_stats_response | null,
  expires_at: 0,
  last_calculated_at: 0,
}

function get_bot_stats_cache_ttl_ms(): number {
  const env = process.env.BOT_STATS_CACHE_TTL_MS
  if (!env) return 30_000 // 30 seconds default
  const parsed = Number.parseInt(env, 10)
  if (Number.isNaN(parsed) || parsed <= 0) return 30_000
  return parsed
}

function get_bot_stats_cache_max_age_ms(): number {
  const env = process.env.BOT_STATS_CACHE_MAX_AGE_MS
  if (!env) return 60_000 // 60 seconds max age
  const parsed = Number.parseInt(env, 10)
  if (Number.isNaN(parsed) || parsed <= 0) return 60_000
  return parsed
}

export function start_internal_api(client: Client, options: internal_api_options) {
  const server = http.createServer(async (req, res) => {
    const request_id = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : ''
    if (request_id) {
      res.setHeader('x-request-id', request_id)
    }

    const log = request_id ? logger.child({ requestId: request_id }) : logger

    try {
      const url = new URL(req.url ?? '/', 'http://localhost');

      if (!is_internal_api_authorized(req, options)) {
        return send_json(res, 401, { error: 'Unauthorized' } satisfies api_error_body);
      }

      if (url.pathname === '/internal/health') {
        return send_json(res, 200, { status: 'ok' });
      }

      if (req.method === 'GET' && url.pathname === '/internal/stats') {
        const now = Date.now()
        const cache_ttl = get_bot_stats_cache_ttl_ms()
        const cache_max_age = get_bot_stats_cache_max_age_ms()

        // Check if we have a valid cache
        if (bot_stats_cache.value &&
            bot_stats_cache.expires_at > now &&
            (now - bot_stats_cache.last_calculated_at) <= cache_max_age) {
          log.info({ cached: true, ...bot_stats_cache.value }, 'Serving cached bot stats')
          return send_json(res, 200, bot_stats_cache.value satisfies bot_stats_response)
        }

        const serverCount = client.guilds.cache.size
        let totalUsers = 0

        // Primary method: Use cached guild values (fast path)
        // Sum approximateMemberCount from all cached guilds
        let allCached = true
        for (const guild of client.guilds.cache.values()) {
          if (typeof guild.approximateMemberCount === 'number') {
            totalUsers += guild.approximateMemberCount
          } else if (typeof guild.memberCount === 'number') {
            totalUsers += guild.memberCount
          } else {
            allCached = false
            break
          }
        }

        // If we have all cached values, use them
        if (allCached && serverCount > 0) {
          const response = {
            servers: serverCount,
            users: totalUsers,
          } satisfies bot_stats_response

          // Update cache
          bot_stats_cache.value = response
          bot_stats_cache.expires_at = now + cache_ttl
          bot_stats_cache.last_calculated_at = now

          log.info({ totalUsers, serverCount, source: 'cached_guilds' }, 'Stats calculated using cached guilds')
          return send_json(res, 200, response)
        }

        // If some guilds don't have counts cached, fetch from Discord API
        try {
          // Fetch guilds with counts to get approximate member counts from Discord API
          const guilds = await Promise.all(
            client.guilds.cache.map(async (guild) => {
              try {
                // Use withCounts: true but WITHOUT force: true to respect Discord cache
                const fetchedGuild = await client.guilds.fetch({ guild: guild.id, withCounts: true })
                return fetchedGuild
              } catch (error) {
                log.warn({ err: safe_error_details(error), guildId: guild.id }, 'Failed to fetch guild with counts')
                return guild // Return cached guild as fallback
              }
            })
          )

          totalUsers = 0
          for (const guild of guilds) {
            if (typeof guild.approximateMemberCount === 'number') {
              totalUsers += guild.approximateMemberCount
            } else if (typeof guild.memberCount === 'number') {
              totalUsers += guild.memberCount
            }
          }

          log.info({ totalUsers, serverCount }, 'Stats calculated using Discord API')
        } catch (error) {
          log.warn({ err: safe_error_details(error) }, 'Failed to fetch guilds with counts, using cached guilds fallback')

          // Fallback: use cached guilds (may be incomplete but better than nothing)
          totalUsers = 0
          for (const guild of client.guilds.cache.values()) {
            if (typeof guild.approximateMemberCount === 'number') {
              totalUsers += guild.approximateMemberCount
            } else if (typeof guild.memberCount === 'number') {
              totalUsers += guild.memberCount
            }
          }
          log.info({ totalUsers, serverCount }, 'Stats calculated using cached guilds fallback')
        }

        const response = {
          servers: serverCount,
          users: totalUsers,
        } satisfies bot_stats_response

        // Update cache
        bot_stats_cache.value = response
        bot_stats_cache.expires_at = now + cache_ttl
        bot_stats_cache.last_calculated_at = now

        return send_json(res, 200, response)
      }

      if (req.method === 'GET' && url.pathname === '/internal/commands') {
        const slash = Array.from(client.commands.values())
          .map((cmd) => ({ name: cmd.data.name, json: cmd.data.toJSON() }))
          .sort((a, b) => a.name.localeCompare(b.name))

        const context = Array.from(client.contextMenuCommands.values())
          .map((cmd) => ({ name: cmd.data.name, json: cmd.data.toJSON() }))
          .sort((a, b) => a.name.localeCompare(b.name))

        return send_json(res, 200, {
          slashCommands: slash,
          contextMenuCommands: context,
        } satisfies internal_commands_response)
      }

      if (req.method === 'GET') {
        const bot_permissions = extract_bot_permissions_params(url.pathname)
        if (bot_permissions) {
          const guild = await client.guilds.fetch(bot_permissions.guildId).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const me = await guild.members.fetchMe().catch(() => null)
          if (!me) {
            return send_json(res, 404, { error: 'Bot not found' } satisfies api_error_body)
          }

          return send_json(res, 200, {
            permissions: {
              viewAuditLog: me.permissions.has(PermissionFlagsBits.ViewAuditLog),
              manageGuild: me.permissions.has(PermissionFlagsBits.ManageGuild),
              manageRoles: me.permissions.has(PermissionFlagsBits.ManageRoles),
              manageChannels: me.permissions.has(PermissionFlagsBits.ManageChannels),
              manageMessages: me.permissions.has(PermissionFlagsBits.ManageMessages),
              banMembers: me.permissions.has(PermissionFlagsBits.BanMembers),
              kickMembers: me.permissions.has(PermissionFlagsBits.KickMembers),
              moderateMembers: me.permissions.has(PermissionFlagsBits.ModerateMembers),
              sendMessages: me.permissions.has(PermissionFlagsBits.SendMessages),
              embedLinks: me.permissions.has(PermissionFlagsBits.EmbedLinks),
            },
          } satisfies bot_permissions_response)
        }

        const bot_channel_permissions = extract_bot_channel_permissions_params(url.pathname)
        if (bot_channel_permissions) {
          const guild = await client.guilds.fetch(bot_channel_permissions.guildId).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const channel = await guild.channels.fetch(bot_channel_permissions.channelId, { force: true }).catch(() => null)
          if (!channel || channel.guildId !== bot_channel_permissions.guildId || !channel.isTextBased() || channel.isDMBased()) {
            return send_json(res, 404, { error: 'Channel not found' } satisfies api_error_body)
          }

          const me = await guild.members.fetchMe({ force: true }).catch(() => null)
          if (!me) {
            return send_json(res, 404, { error: 'Bot not found' } satisfies api_error_body)
          }

          const perms =
            'permissionsFor' in channel && typeof channel.permissionsFor === 'function'
              ? channel.permissionsFor(me)
              : null

          return send_json(res, 200, {
            permissions: {
              viewChannel: Boolean(perms?.has(PermissionFlagsBits.ViewChannel)),
              readMessageHistory: Boolean(perms?.has(PermissionFlagsBits.ReadMessageHistory)),
              pinMessages: Boolean(perms?.has(PermissionFlagsBits.PinMessages)),
              sendMessages: Boolean(perms?.has(PermissionFlagsBits.SendMessages)),
              embedLinks: Boolean(perms?.has(PermissionFlagsBits.EmbedLinks)),
            },
          } satisfies bot_channel_permissions_response)
        }

        const admin_check = extract_admin_check_params(url.pathname)
        if (admin_check) {
          const guild = await client.guilds.fetch({ guild: admin_check.guildId, force: true })
          await guild.roles.fetch()
          const member = await guild.members.fetch({ user: admin_check.userId, force: true }).catch(error => {
            if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMember) return null
            throw error
          })
          const is_admin = Boolean(member?.permissions.has(PermissionFlagsBits.ManageGuild))
          return send_json(res, 200, { isAdmin: is_admin } satisfies admin_check_response)
        }

        const counts_check = extract_guild_counts_params(url.pathname)
        if (counts_check) {
          const guild = await client.guilds.fetch({ guild: counts_check.guildId, withCounts: true }).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const count = typeof guild.approximateMemberCount === 'number' ? guild.approximateMemberCount : 0
          return send_json(res, 200, { approximateMemberCount: count } satisfies guild_counts_response)
        }

        const music_status = extract_music_status_params(url.pathname)
        if (music_status) {
          const player = musicService?.kazagumo?.players.get(music_status.guildId)
          if (!player) {
            return send_json(res, 200, {
              hasSession: false,
              playing: false,
              paused: false,
              volume: 70,
              current: null,
              queue: [],
            } satisfies music_status_response)
          }

          const current = player.queue.current
          return send_json(res, 200, {
            hasSession: true,
            playing: player.playing,
            paused: player.paused,
            volume: player.volume,
            current: current ? {
              title: current.title,
              uri: current.uri ?? '',
              author: current.author ?? '',
              thumbnail: current.thumbnail ?? null,
              duration: current.length ?? 0,
              position: player.position,
            } : null,
            queue: player.queue.slice(0, 50).map((t) => ({
              title: t.title,
              uri: t.uri ?? '',
              author: t.author ?? '',
              duration: t.length ?? 0,
            })),
          } satisfies music_status_response)
        }
      }

      if (req.method === 'POST') {
        if (url.pathname === '/internal/presence') {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          const parsed = normalize_presence_body(body)
          if (!parsed) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          apply_presence(client, parsed)

          return send_json(res, 200, {
            presence: {
              presenceEnabled: parsed.presenceEnabled,
              presenceStatus: parsed.presenceStatus,
              activityType: parsed.activityType,
              activityName: parsed.activityName,
              activityUrl: parsed.activityUrl,
            },
          } satisfies presence_update_response)
        }

        if (url.pathname === '/internal/app-description') {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          const parsed = normalize_app_description_body(body)
          if (!parsed) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          const saved = await save_app_description_settings(parsed)
          await apply_app_description(client, saved)

          return send_json(res, 200, {
            success: true,
            appDescription: saved.appDescription,
          } satisfies app_description_update_response)
        }

        if (url.pathname === '/internal/profile') {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          const parsed = normalize_profile_sync_body(body)
          if (!parsed) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          await prisma.user.upsert({
            where: { id: parsed.userId },
            update: {},
            create: { id: parsed.userId },
          })

          const profile = await prisma.userProfile.upsert({
            where: { userId: parsed.userId },
            update: { bio: parsed.bio ?? null },
            create: { userId: parsed.userId, bio: parsed.bio ?? null },
            select: { userId: true, bio: true },
          })

          return send_json(res, 200, { success: true, profile } satisfies profile_sync_response)
        }

        const leave_params = extract_guild_leave_params(url.pathname)
        if (leave_params) {
          try {
            const guild = await client.guilds.fetch({ guild: leave_params.guildId, force: true, cache: false, withCounts: false })
            await guild.leave()
          } catch (error: unknown) {
            const failure = guild_operation_failure(error)
            if (failure.status === 503) {
              log.warn({ err: safe_error_details(error), guildId: leave_params.guildId }, 'Discord guild leave unavailable')
            }
            return send_json(res, failure.status, failure.body)
          }
          return send_json(res, 200, { success: true })
        }

        const automod_sync_params = extract_automod_sync_params(url.pathname);
        if (automod_sync_params) {
          autoModService.clearCache(automod_sync_params.guildId);
          const syncService = new DiscordAutoModSyncService(client);
          await syncService.syncGuild(automod_sync_params.guildId);

          return send_json(res, 200, { success: true });
        }

        const support_role_validate = extract_support_role_validate_params(url.pathname)
        if (support_role_validate) {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          if (!is_valid_support_role_validate_body(body)) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          const guild = await client.guilds.fetch(support_role_validate.guildId).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const result = await supportService.validate_support_role(guild, body.roleId)
          return send_json(res, 200, result)
        }

        const support_payment_verify = extract_support_payment_verify_params(url.pathname)
        if (support_payment_verify) {
          const result = await supportService.verify_and_fulfill_payment(
            client,
            support_payment_verify.guildId,
            support_payment_verify.paymentId
          )
          return send_json(res, 200, result)
        }

        const support_entitlement = extract_support_entitlement_params(url.pathname)
        if (support_entitlement) {
          const result =
            support_entitlement.action === 'sync'
              ? await supportService.sync_entitlement_role(client, support_entitlement.entitlementId)
              : await supportService.remove_entitlement_role(client, support_entitlement.entitlementId)
          return send_json(res, 200, result)
        }

        const ticket_panel_params = extract_ticket_panel_publish_params(url.pathname)
        if (ticket_panel_params) {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          if (!is_valid_ticket_panel_publish_body(body)) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          const guild = await client.guilds.fetch(ticket_panel_params.guildId).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const is_owner_moderator = CONFIG.admin.ownerUserIds.includes(body.moderatorId)
          if (!is_owner_moderator) {
            const moderator = await guild.members.fetch(body.moderatorId).catch(() => null)
            if (!moderator) {
              return send_json(res, 404, { error: 'Moderator not found' } satisfies api_error_body)
            }

            const can_manage =
              moderator.permissions.has(PermissionFlagsBits.ManageGuild) ||
              moderator.permissions.has(PermissionFlagsBits.Administrator)
            if (!can_manage) {
              return send_json(res, 403, { error: 'Forbidden' } satisfies api_error_body)
            }
          }

          const channel = await guild.channels.fetch(body.channelId).catch(() => null)
          if (!channel || !channel.isTextBased() || channel.isDMBased()) {
            return send_json(res, 404, { error: 'Channel not found' } satisfies api_error_body)
          }

          const me = await guild.members.fetchMe().catch(() => null)
          if (!me) {
            return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
          }

          const perms =
            'permissionsFor' in channel &&
            typeof channel.permissionsFor === 'function'
              ? channel.permissionsFor(me)
              : null

          if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) {
            return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
          }

          const current = await prisma.ticketConfig.findUnique({
            where: { guildId: guild.id },
            select: { panelMessageId: true },
          })

          const ensured = await ticketService.ensure_panel_message(guild, body.channelId, current?.panelMessageId ?? null)

          await prisma.ticketConfig.upsert({
            where: { guildId: guild.id },
            update: {
              panelChannelId: body.channelId,
              panelMessageId: ensured.messageId,
            },
            create: {
              guildId: guild.id,
              panelChannelId: body.channelId,
              panelMessageId: ensured.messageId,
            },
          })

          return send_json(res, 200, { messageId: ensured.messageId })
        }

        const rr_publish_params = extract_reaction_role_panel_publish_params(url.pathname)
        if (rr_publish_params) {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          if (!is_valid_reaction_role_panel_publish_body(body)) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          const guild = await client.guilds.fetch(rr_publish_params.guildId).catch(() => null)
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          const is_owner_moderator = CONFIG.admin.ownerUserIds.includes(body.moderatorId)
          if (!is_owner_moderator) {
            const moderator = await guild.members.fetch(body.moderatorId).catch(() => null)
            if (!moderator) {
              return send_json(res, 404, { error: 'Moderator not found' } satisfies api_error_body)
            }

            const can_manage =
              moderator.permissions.has(PermissionFlagsBits.ManageGuild) ||
              moderator.permissions.has(PermissionFlagsBits.Administrator)
            if (!can_manage) {
              return send_json(res, 403, { error: 'Forbidden' } satisfies api_error_body)
            }
          }

          const panel = await prisma.reactionRolePanel.findUnique({
            where: { id: rr_publish_params.panelId },
            select: { id: true, guildId: true, messageId: true },
          })

          if (!panel || panel.guildId !== guild.id) {
            return send_json(res, 404, { error: 'Panel not found' } satisfies api_error_body)
          }

          const channel = await guild.channels.fetch(body.channelId).catch(() => null)
          if (!channel || !channel.isTextBased() || channel.isDMBased()) {
            return send_json(res, 404, { error: 'Channel not found' } satisfies api_error_body)
          }

          const me = await guild.members.fetchMe().catch(() => null)
          if (!me) {
            return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
          }

          const perms =
            'permissionsFor' in channel &&
            typeof channel.permissionsFor === 'function'
              ? channel.permissionsFor(me)
              : null

          if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) {
            return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
          }

          const ensured = await reactionRoleService.ensure_panel_message(guild, panel.id, body.channelId, panel.messageId ?? null)

          await prisma.reactionRolePanel.update({
            where: { id: panel.id },
            data: {
              channelId: body.channelId,
              messageId: ensured.messageId,
            },
          })

          return send_json(res, 200, { messageId: ensured.messageId })
        }

        const message_params = extract_send_message_params(url.pathname);
        if (message_params) {
          const body = await read_json_body_or_null(req, options.maxBodyBytes);
          const content =
            body && typeof (body as send_message_body).content === 'string'
              ? (body as send_message_body).content
              : '';

          const image_url_raw = body ? (body as send_message_body).imageUrl : null;
          const imageUrl = typeof image_url_raw === 'string' ? image_url_raw.trim() : null;

          if (!content.trim()) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body);
          }

          if (content.length > 2000) {
            return send_json(res, 400, { error: 'Message too long' } satisfies api_error_body);
          }

          const guild = await client.guilds.fetch(message_params.guildId).catch(() => null);
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body);
          }

          const channel = await guild.channels.fetch(message_params.channelId).catch(() => null);
          if (!channel || !channel.isTextBased() || channel.isDMBased()) {
            return send_json(res, 404, { error: 'Channel not found' } satisfies api_error_body);
          }

          const me = await guild.members.fetchMe().catch(() => null);
          if (me) {
            const perms = channel.permissionsFor(me)
            const needs = imageUrl
              ? [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks]
              : [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]
            if (!perms?.has(needs)) {
              return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
            }
          }

          if (imageUrl) {
            if (imageUrl.length > 2048) {
              return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
            }
            if (!/^https?:\/\//i.test(imageUrl)) {
              return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
            }
          }

          const sent = await channel.send({
            content,
            embeds: imageUrl ? [{ image: { url: imageUrl } }] : undefined,
            allowedMentions: { parse: [] },
          });
          return send_json(res, 200, { messageId: sent.id });
        }

        const moderation_params = extract_moderation_params(url.pathname)
        if (moderation_params) {
          const body = await read_json_body_or_null(req, options.maxBodyBytes)
          if (!is_valid_moderation_body(body)) {
            return send_json(res, 400, { error: 'Invalid body' } satisfies api_error_body)
          }

          const is_owner_moderator = CONFIG.admin.ownerUserIds.includes(body.moderatorId)

          const guild = await client.guilds.fetch({ guild: moderation_params.guildId, force: true })
          if (!guild) {
            return send_json(res, 404, { error: 'Guild not found' } satisfies api_error_body)
          }

          await guild.roles.fetch()
          const required = required_permission_for_action(moderation_params.action)
          let moderator: GuildMember | null = null
          let staff_user: User | null = null

          if (!is_owner_moderator) {
            moderator = await fetch_moderation_target(guild, body.moderatorId)
            if (!moderator) {
              return send_json(res, 404, { error: 'Moderator not found' } satisfies api_error_body)
            }

            if (!moderator.permissions.has(required)) {
              return send_json(res, 403, { error: 'Forbidden' } satisfies api_error_body)
            }

            staff_user = moderator.user
          } else {
            staff_user = await client.users.fetch(body.moderatorId).catch(() => null)
            if (!staff_user) {
              return send_json(res, 404, { error: 'Moderator not found' } satisfies api_error_body)
            }
          }

          const me = await guild.members.fetchMe({ force: true })
          if (!me || !me.permissions.has(required)) {
            return send_json(res, 403, { error: 'Bot lacks permissions' } satisfies api_error_body)
          }

          if (body.userId === body.moderatorId) {
            return send_json(res, 400, { error: 'Cannot target self' } satisfies api_error_body)
          }

          if (client.user?.id && body.userId === client.user.id) {
            return send_json(res, 400, { error: 'Cannot target bot' } satisfies api_error_body)
          }

          if (body.userId === guild.ownerId) {
            return send_json(res, 403, { error: 'Cannot target guild owner' } satisfies api_error_body)
          }

          const reason = typeof body.reason === 'string' && body.reason.trim().length > 0 ? body.reason.trim() : undefined
          const effective_reason = reason ?? 'Não especificada'

          const target_user = await client.users.fetch(body.userId).catch(() => null)
          if (!target_user) {
            return send_json(res, 404, { error: 'User not found' } satisfies api_error_body)
          }

          if (moderation_params.action === 'ban') {
            const target_member = await fetch_moderation_target(guild, body.userId)
            if (target_member) {

              if (!is_owner_moderator && (!moderator || !can_moderate_target(moderator, target_member))) {
                return send_json(res, 403, { error: 'Target has higher or equal role' } satisfies api_error_body)
              }

              if (!can_moderate_target(me, target_member)) {
                return send_json(res, 403, { error: 'Bot cannot moderate this target' } satisfies api_error_body)
              }
            }

            const days = typeof body.deleteMessageDays === 'number' ? body.deleteMessageDays : 0
            const clamped_days = Math.max(0, Math.min(7, Math.floor(days)))
            await guild.members.ban(body.userId, {
              reason: effective_reason,
              deleteMessageSeconds: clamped_days * 86_400,
            })

            await ensure_member_row({
              guildId: guild.id,
              userId: target_user.id,
              username: target_user.username,
              avatar: target_user.avatar,
              joinedAt: target_member?.joinedAt ?? new Date(),
            })

            await prisma.modLog.create({
              data: {
                guildId: guild.id,
                userId: target_user.id,
                moderatorId: body.moderatorId,
                action: 'ban',
                reason: effective_reason,
                metadata: { deleteMessageDays: clamped_days },
              },
            })

            await moderationLogService.notify({
              guild,
              user: target_user,
              staff: staff_user,
              punishment: 'ban',
              reason: effective_reason,
              duration: '',
            })

            return send_json(res, 200, { success: true })
          }

          if (moderation_params.action === 'unban') {
            await guild.bans.remove(body.userId, effective_reason)

            await ensure_member_row({
              guildId: guild.id,
              userId: target_user.id,
              username: target_user.username,
              avatar: target_user.avatar,
              joinedAt: new Date(),
            })

            await prisma.modLog.create({
              data: {
                guildId: guild.id,
                userId: target_user.id,
                moderatorId: body.moderatorId,
                action: 'unban',
                reason: effective_reason,
              },
            })

            await moderationLogService.notify({
              guild,
              user: target_user,
              staff: staff_user,
              punishment: 'unban',
              reason: effective_reason,
              duration: '',
            })

            return send_json(res, 200, { success: true })
          }

          if (moderation_params.action === 'kick') {
            const target_member = await fetch_moderation_target(guild, body.userId)
            if (!target_member) {
              return send_json(res, 404, { error: 'Target not found' } satisfies api_error_body)
            }

            if (!is_owner_moderator && (!moderator || !can_moderate_target(moderator, target_member))) {
              return send_json(res, 403, { error: 'Target has higher or equal role' } satisfies api_error_body)
            }

            if (!can_moderate_target(me, target_member)) {
              return send_json(res, 403, { error: 'Bot cannot moderate this target' } satisfies api_error_body)
            }

            await target_member.kick(effective_reason)

            await ensure_member_row({
              guildId: guild.id,
              userId: target_user.id,
              username: target_user.username,
              avatar: target_user.avatar,
              joinedAt: target_member.joinedAt ?? new Date(),
            })

            await prisma.modLog.create({
              data: {
                guildId: guild.id,
                userId: target_user.id,
                moderatorId: body.moderatorId,
                action: 'kick',
                reason: effective_reason,
              },
            })

            await moderationLogService.notify({
              guild,
              user: target_user,
              staff: staff_user,
              punishment: 'kick',
              reason: effective_reason,
              duration: '',
            })

            return send_json(res, 200, { success: true })
          }

          if (moderation_params.action === 'timeout') {
            const target_member = await fetch_moderation_target(guild, body.userId)
            if (!target_member) {
              return send_json(res, 404, { error: 'Target not found' } satisfies api_error_body)
            }

            const duration = typeof body.duration === 'string' ? body.duration : ''
            const ms = duration
              ? parseDurationMs(duration, { maxMs: discord_timeout_max_ms, clampToMax: false })
              : null
            if (!ms) {
              return send_json(res, 400, { error: 'Invalid duration' } satisfies api_error_body)
            }

            if (!is_owner_moderator && (!moderator || !can_moderate_target(moderator, target_member))) {
              return send_json(res, 403, { error: 'Target has higher or equal role' } satisfies api_error_body)
            }

            if (!can_moderate_target(me, target_member)) {
              return send_json(res, 403, { error: 'Bot cannot moderate this target' } satisfies api_error_body)
            }

            await target_member.timeout(ms, effective_reason)

            await ensure_member_row({
              guildId: guild.id,
              userId: target_user.id,
              username: target_user.username,
              avatar: target_user.avatar,
              joinedAt: target_member.joinedAt ?? new Date(),
            })

            await prisma.modLog.create({
              data: {
                guildId: guild.id,
                userId: target_user.id,
                moderatorId: body.moderatorId,
                action: 'mute',
                reason: effective_reason,
                duration,
              },
            })

            await moderationLogService.notify({
              guild,
              user: target_user,
              staff: staff_user,
              punishment: 'mute',
              reason: effective_reason,
              duration,
            })

            return send_json(res, 200, { success: true })
          }

          // untimeout
          const target_member = await fetch_moderation_target(guild, body.userId)
          if (!target_member) {
            return send_json(res, 404, { error: 'Target not found' } satisfies api_error_body)
          }

          if (!is_owner_moderator && (!moderator || !can_moderate_target(moderator, target_member))) {
            return send_json(res, 403, { error: 'Target has higher or equal role' } satisfies api_error_body)
          }

          if (!can_moderate_target(me, target_member)) {
            return send_json(res, 403, { error: 'Bot cannot moderate this target' } satisfies api_error_body)
          }

          await target_member.timeout(null, effective_reason)

          await ensure_member_row({
            guildId: guild.id,
            userId: target_user.id,
            username: target_user.username,
            avatar: target_user.avatar,
            joinedAt: target_member.joinedAt ?? new Date(),
          })

          await prisma.modLog.create({
            data: {
              guildId: guild.id,
              userId: target_user.id,
              moderatorId: body.moderatorId,
              action: 'unmute',
              reason: effective_reason,
            },
          })

          await moderationLogService.notify({
            guild,
            user: target_user,
            staff: staff_user,
            punishment: 'unmute',
            reason: effective_reason,
            duration: '',
          })

          return send_json(res, 200, { success: true })
        }

        const music_action = extract_music_action_params(url.pathname)
        if (music_action) {
          const parsed_music_body = internal_music_action_body_schema.safeParse(
            await read_json_body_or_null(req, options.maxBodyBytes)
          )
          if (!parsed_music_body.success) {
            return send_json(res, 400, { error: 'Invalid music action' } satisfies api_error_body)
          }
          const body = parsed_music_body.data

          const player = musicService?.kazagumo?.players.get(music_action.guildId)
          if (!player) {
            return send_json(res, 404, { error: 'No active music player' } satisfies api_error_body)
          }

          switch (body.action) {
            case 'pause':
              await run_lavalink_action(() => player.pause(true))
              break
            case 'resume':
              await run_lavalink_action(() => player.pause(false))
              break
            case 'skip':
              await run_lavalink_action(() => player.skip())
              break
            case 'stop':
              await run_lavalink_action(() => player.destroy())
              break
            case 'volume':
              if (typeof body.volume === 'number' && body.volume >= 1 && body.volume <= 150) {
                await run_lavalink_action(() => player.setVolume(body.volume))
              }
              break
          }

          return send_json(res, 200, { success: true })
        }

        return send_json(res, 404, { error: 'Not found' } satisfies api_error_body);
      }

      if (req.method !== 'GET') {
        return send_json(res, 405, { error: 'Method not allowed' } satisfies api_error_body);
      }

      const params = extract_path_params(url.pathname);
      if (!params) {
        return send_json(res, 404, { error: 'Not found' } satisfies api_error_body);
      }

      let guild: Guild
      try {
        guild = params.resource === 'info'
          ? await client.guilds.fetch({ guild: params.guildId, force: true, cache: false, withCounts: false })
          : await client.guilds.fetch(params.guildId)
      } catch (error: unknown) {
        const failure = guild_operation_failure(error)
        if (failure.status === 503) {
          log.warn({ err: safe_error_details(error), guildId: params.guildId }, 'Discord guild lookup unavailable')
        }
        return send_json(res, failure.status, failure.body)
      }

      if (params.resource === 'info') {
        return send_json(res, 200, {
          guild: {
            id: guild.id,
            name: guild.name,
            icon: guild.icon,
            ownerId: guild.ownerId,
            systemChannelId: guild.systemChannelId ?? null,
            rulesChannelId: guild.rulesChannelId ?? null,
            publicUpdatesChannelId: guild.publicUpdatesChannelId ?? null,
          },
        });
      }

      if (params.resource === 'channels') {
        const channels = await guild.channels.fetch();
        const result = channels
          .filter((c) => c !== null)
          .map(pick_channel);

        return send_json(res, 200, { channels: result });
      }

      if (params.resource === 'members') {
        const members = await guild.members.fetch();
        const result = members.map(pick_member);
        return send_json(res, 200, { members: result });
      }

      const roles = await guild.roles.fetch();
      const result = roles
        .filter((r): r is Role => Boolean(r))
        .sort((a, b) => b.position - a.position)
        .map(pick_role);

      return send_json(res, 200, { roles: result });
    } catch (error) {
      if (error instanceof InternalApiBodyTooLargeError) {
        return send_json(res, 413, { error: 'Request body too large' } satisfies api_error_body)
      }
      log.error({ err: safe_error_details(error) }, 'Internal API error');
      return send_json(res, 500, { error: 'Internal server error' } satisfies api_error_body);
    }
  });

  server.listen(options.port, options.host, () => {
    logger.info(`🔒 Internal API listening on http://${options.host}:${options.port}`);
  });

  return server;
}
