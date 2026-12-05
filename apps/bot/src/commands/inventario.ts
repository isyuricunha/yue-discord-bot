import { EmbedBuilder, SlashCommandBuilder, type Role } from 'discord.js'
import type { AutocompleteInteraction, ChatInputCommandInteraction } from 'discord.js'

import { COLORS, EMOJIS } from '@yuebot/shared'

import type { Command } from './index'
import { inventoryService } from '../services/inventory.service'
import { safe_defer_ephemeral, safe_reply_ephemeral } from '../utils/interaction'

function normalize_hex_color(input: string): string | null {
  const trimmed = input.trim()
  const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) return null
  return normalized.toUpperCase()
}

export function is_safe_color_role(role: Role, color: string): boolean {
  return role.name === `Yue Color ${color}` && role.color === Number.parseInt(color.slice(1), 16)
    && role.id !== role.guild.id && !role.managed && role.editable
    && role.permissions.bitfield === 0n && !role.mentionable
}

function clamp_autocomplete_name(input: string): string {
  return input.length > 100 ? input.slice(0, 100) : input
}

function format_item_line(item: {
  id: string
  kind: string
  title: string
  quantity: number
  usedQuantity: number
  expiresAt: Date | null
}): string {
  const remaining = Math.max(0, item.quantity - item.usedQuantity)
  const expires = item.expiresAt ? ` — expira <t:${Math.floor(item.expiresAt.getTime() / 1000)}:R>` : ''
  return `\`${item.id}\` — **${item.title}** (${item.kind}) — restante: **${remaining}**/${item.quantity}${expires}`
}

function count_total_items(
  items: Array<{ quantity: number; usedQuantity: number }>
): number {
  return items.reduce((acc, item) => acc + Math.max(0, item.quantity - item.usedQuantity), 0)
}

export const inventarioCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('inventario')
    .setDescription('Inventário: ver e usar itens')
    .addSubcommand((sub) => sub.setName('listar').setDescription('Listar itens do seu inventário'))
    .addSubcommand((sub) => sub.setName('global').setDescription('Ver inventário de todos os servidores'))
    .addSubcommand((sub) =>
      sub
        .setName('usar')
        .setDescription('Usar um item do inventário')
        .addStringOption((opt) =>
          opt
            .setName('item_id')
            .setDescription('ID do item no inventário')
            .setRequired(true)
            .setAutocomplete(true)
        )
    ),

  async autocomplete(interaction: AutocompleteInteraction) {
    const focused = interaction.options.getFocused(true)
    if (focused.name !== 'item_id') {
      await interaction.respond([])
      return
    }

    const query = typeof focused.value === 'string' ? focused.value.trim() : ''

    const rows = await inventoryService.find_usable_for_autocomplete({
      userId: interaction.user.id,
      guildId: interaction.guildId ?? null,
      query,
    })

    await interaction.respond(
      rows.map((r) => ({
        name: clamp_autocomplete_name(`${r.title} (${r.kind}) — ${r.id}`),
        value: r.id,
      }))
    )
  },

  async execute(interaction: ChatInputCommandInteraction) {
    const sub = interaction.options.getSubcommand()

    if (sub === 'listar') {
      await safe_defer_ephemeral(interaction)

      const rows = await inventoryService.list({ userId: interaction.user.id, guildId: interaction.guildId ?? null })
      if (rows.length === 0) {
        await interaction.editReply({ content: `${EMOJIS.INFO} Seu inventário está vazio.` })
        return
      }

      const lines = rows.slice(0, 15).map((r) =>
        format_item_line({
          id: r.id,
          kind: r.kind,
          title: r.title,
          quantity: r.quantity,
          usedQuantity: r.usedQuantity,
          expiresAt: r.expiresAt,
        })
      )

      const embed = new EmbedBuilder()
        .setColor(COLORS.INFO)
        .setTitle('🎒 Inventário')
        .setDescription(lines.join('\n').slice(0, 4096))
        .setFooter({ text: rows.length > 15 ? `Mostrando 15 de ${rows.length}` : `${rows.length} item(ns)` })

      await interaction.editReply({ embeds: [embed] })
      return
    }

    if (sub === 'global') {
      await safe_defer_ephemeral(interaction)

      const allInventories = await inventoryService.list_all_for_user({ userId: interaction.user.id })

      if (allInventories.length === 0 || allInventories.every((inv) => inv.items.length === 0)) {
        await interaction.editReply({ content: `${EMOJIS.INFO} Você não tem itens em nenhum servidor.` })
        return
      }

      let totalItems = 0
      const embedFields: { name: string; value: string; inline?: boolean }[] = []

      for (const inventory of allInventories) {
        const itemCount = count_total_items(inventory.items)
        if (itemCount === 0) continue

        totalItems += itemCount

        const guildIcon = inventory.guildIcon
          ? `https://cdn.discordapp.com/icons/${inventory.guildId}/${inventory.guildIcon}.png`
          : null

        const topItems = inventory.items.slice(0, 5).map((item) => {
          const remaining = Math.max(0, item.quantity - item.usedQuantity)
          return `• **${item.title}**: ${remaining}`
        })

        embedFields.push({
          name: `${guildIcon ? '' : '🌐'} ${inventory.guildName}`.slice(0, 256),
          value: `Itens: **${itemCount}**\n${topItems.join('\n')}${inventory.items.length > 5 ? `\n*+${inventory.items.length - 5} mais...*` : ''}`.slice(0, 1024),
          inline: true,
        })
      }

      if (embedFields.length === 0) {
        await interaction.editReply({ content: `${EMOJIS.INFO} Você não tem itens em nenhum servidor.` })
        return
      }

      // Discord allows at most 25 fields and 6000 aggregate embed characters.
      // Reserve space for title, description and footer; keep the exact total.
      const visibleFields: typeof embedFields = []
      let fieldCharacters = 0
      for (const field of embedFields) {
        const length = field.name.length + field.value.length
        if (visibleFields.length === 25 || fieldCharacters + length > 5500) break
        visibleFields.push(field)
        fieldCharacters += length
      }
      const embed = new EmbedBuilder()
        .setColor(COLORS.INFO)
        .setTitle('🎒 Inventário Global')
        .setDescription(`Total de itens: **${totalItems}** em ${allInventories.filter((i) => count_total_items(i.items) > 0).length} servidor(es)`)
        .setFields(visibleFields)
        .setFooter({ text: `Mostrando ${visibleFields.length} de ${embedFields.length} grupos. Use /inventario listar para consultar cada servidor.` })

      await interaction.editReply({ embeds: [embed] })
      return
    }

    if (sub === 'usar') {
      if (!interaction.guildId) {
        await safe_reply_ephemeral(interaction, { content: `${EMOJIS.ERROR} Use isso em um servidor.` })
        return
      }

      await safe_defer_ephemeral(interaction)

      const item_id = interaction.options.getString('item_id', true).trim()

      // Routing by kind
      const all = await inventoryService.list({ userId: interaction.user.id, guildId: interaction.guildId })
      const picked = all.find((i) => i.id === item_id)
      if (!picked) {
        await interaction.editReply({ content: `${EMOJIS.ERROR} Item não encontrado.` })
        return
      }

      if (picked.kind === 'xp_boost') {
        const res = await inventoryService.activate_xp_boost({ userId: interaction.user.id, guildId: interaction.guildId, inventoryItemId: item_id })
        if (!res.success) {
          const err = 'error' in res ? res.error : 'invalid_metadata'
          await interaction.editReply({ content: `${EMOJIS.ERROR} Não foi possível ativar este item (${err}).` })
          return
        }

        const expires = res.item.expiresAt ? `<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:F> (<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:R>)` : '—'
        const embed = new EmbedBuilder()
          .setColor(COLORS.SUCCESS)
          .setTitle(`${EMOJIS.SUCCESS} XP boost ativado`)
          .setDescription(`Expira em: ${expires}`)

        await interaction.editReply({ embeds: [embed] })
        return
      }

      if (picked.kind === 'temp_role') {
        const res = await inventoryService.activate_role({
          userId: interaction.user.id,
          guildId: interaction.guildId,
          inventoryItemId: item_id,
          add_role: async (role_id) => {
            try {
              const member = await interaction.guild?.members.fetch(interaction.user.id)
              if (!member) return false
              await member.roles.add(role_id)
              return true
            } catch {
              return false
            }
          },
        })

        if (!res.success) {
          const err = 'error' in res ? res.error : 'invalid_metadata'
          await interaction.editReply({ content: `${EMOJIS.ERROR} Não foi possível ativar este item (${err}).` })
          return
        }

        const expires = res.item.expiresAt ? `<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:F> (<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:R>)` : '—'
        const embed = new EmbedBuilder()
          .setColor(COLORS.SUCCESS)
          .setTitle(`${EMOJIS.SUCCESS} Cargo aplicado`)
          .setDescription(`Expira em: ${expires}`)

        await interaction.editReply({ embeds: [embed] })
        return
      }

      if (picked.kind === 'nick_color') {
        const guild = interaction.guild
        if (!guild) {
          await interaction.editReply({ content: `${EMOJIS.ERROR} Guild não encontrada.` })
          return
        }

        const res = await inventoryService.activate_nick_color({
          userId: interaction.user.id,
          guildId: interaction.guildId,
          inventoryItemId: item_id,
          ensure_color_role: async (color_raw) => {
            const color = normalize_hex_color(color_raw)
            if (!color) return null

            // Names alone are not provenance: a similarly named privileged
            // role must never be granted as a cosmetic shop item.
            const roles = await guild.roles.fetch()
            const existing = roles.find(r => is_safe_color_role(r, color))
            if (existing) return existing.id
            if (roles.some(r => r.name === `Yue Color ${color}`)) return null

            const parsed = Number.parseInt(color.slice(1), 16)
            if (!Number.isFinite(parsed)) return null

            try {
              const created = await guild.roles.create({
                name: `Yue Color ${color}`,
                color: parsed,
                permissions: [],
                mentionable: false,
                reason: 'inventory nick_color activation',
              })
              return created.id
            } catch {
              return null
            }
          },
          add_role: async (role_id) => {
            try {
              const member = await guild.members.fetch(interaction.user.id)
              await member.roles.add(role_id)
              return true
            } catch {
              return false
            }
          },
          remove_role: async (role_id) => {
            try {
              const member = await guild.members.fetch(interaction.user.id)
              await member.roles.remove(role_id)
            } catch {
              // ignore
            }
          },
        })

        if (!res.success) {
          const err = 'error' in res ? res.error : 'invalid_metadata'
          await interaction.editReply({ content: `${EMOJIS.ERROR} Não foi possível ativar este item (${err}).` })
          return
        }

        const expires = res.item.expiresAt
          ? `<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:F> (<t:${Math.floor(res.item.expiresAt.getTime() / 1000)}:R>)`
          : '—'

        const embed = new EmbedBuilder()
          .setColor(COLORS.SUCCESS)
          .setTitle(`${EMOJIS.SUCCESS} Cor do nick aplicada`)
          .setDescription(`Expira em: ${expires}`)

        await interaction.editReply({ embeds: [embed] })
        return
      }

      if (picked.kind === 'waifu_reroll_ticket') {
        await interaction.editReply({ content: `${EMOJIS.INFO} Use /reroll para utilizar seu ticket automaticamente. Ele será consumido somente durante o reroll.` })
        return
      }

      await interaction.editReply({ content: `${EMOJIS.ERROR} Este item não pode ser usado por aqui ainda.` })
      return
    }

    await safe_reply_ephemeral(interaction, { content: `${EMOJIS.ERROR} Subcomando inválido.` })
  },
}
