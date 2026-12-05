import { DiscordAPIError, RESTJSONErrorCodes, type GuildMember, type Guild, type ChatInputCommandInteraction } from 'discord.js'

export function can_moderate_target(actor: GuildMember, target: GuildMember): boolean {
  if (actor.guild.id !== target.guild.id || actor.id === target.id || target.id === target.guild.ownerId) return false
  return actor.id === actor.guild.ownerId || actor.roles.highest.comparePositionTo(target.roles.highest) > 0
}

export async function fetch_moderation_target(guild: Guild, userId: string): Promise<GuildMember | null> {
  try {
    return await guild.members.fetch({ user: userId, force: true })
  } catch (error) {
    if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMember) return null
    throw error
  }
}

export async function can_execute_moderation(
  interaction: ChatInputCommandInteraction,
  target: GuildMember | null,
  permission: bigint,
  targetId: string,
): Promise<boolean> {
  if (!interaction.guild || interaction.user.id === targetId || interaction.client.user?.id === targetId || interaction.guild.ownerId === targetId) return false
  const actor = await interaction.guild.members.fetch({ user: interaction.user.id, force: true })
  return actor.permissions.has(permission) && (!target || can_moderate_target(actor, target))
}
