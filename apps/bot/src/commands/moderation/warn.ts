import { can_execute_moderation, fetch_moderation_target } from '../../utils/moderation_authorization';
import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { record_warning } from '../../services/warnPersistence';
import { WarnService } from '../../services/warnService';
import { logger } from '../../utils/logger';
import { COLORS, EMOJIS } from '@yuebot/shared';
import { moderationLogService } from '../../services/moderationLog.service';
import { safe_reply_ephemeral } from '../../utils/interaction';
import type { Command } from '../index';

export const warnCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('warn')
    .setNameLocalizations({ 'pt-BR': 'avisar' })
    .setDescription('Advertir um usuário')
    .setDescriptionLocalizations({ 'pt-BR': 'Advertir um usuário' })
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(option =>
      option
        .setName('usuario')
        .setDescription('Usuário a ser advertido')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('razao')
        .setDescription('Razão da advertência')
        .setRequired(true)
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild || !interaction.member) {
      await safe_reply_ephemeral(interaction, {
        content: `${EMOJIS.ERROR} Este comando só pode ser usado em servidores!`,
      });
      return;
    }

    const targetUser = interaction.options.getUser('usuario', true);
    const reason = interaction.options.get('razao')?.value as string;

    if (targetUser.id === interaction.user.id) {
      await safe_reply_ephemeral(interaction, {
        content: `${EMOJIS.ERROR} Você não pode advertir a si mesmo!`,
      });
      return;
    }

    if (targetUser.id === interaction.client.user?.id) {
      await safe_reply_ephemeral(interaction, {
        content: `${EMOJIS.ERROR} Você não pode me advertir!`,
      });
      return;
    }

    try {
      const targetMember = await fetch_moderation_target(interaction.guild, targetUser.id);

      if (!targetMember) {
        await safe_reply_ephemeral(interaction, {
          content: `${EMOJIS.ERROR} Usuário não encontrado no servidor!`,
        });
        return;
      }

      if (!await can_execute_moderation(interaction, targetMember, PermissionFlagsBits.ModerateMembers, targetUser.id)) {
        await safe_reply_ephemeral(interaction, { content: `${EMOJIS.ERROR} Você não tem permissão para moderar este usuário.` });
        return;
      }

      // Registrar warn no banco
      // Incrementar contador de warns
      const updatedMember = await record_warning({
        guildId: interaction.guildId, userId: targetUser.id, username: targetUser.username,
        avatar: targetUser.displayAvatarURL(), joinedAt: targetMember.joinedAt || new Date(),
        moderatorId: interaction.user.id, reason,
      });

      await moderationLogService.notify({
        guild: interaction.guild,
        user: targetUser,
        staff: interaction.user,
        punishment: 'warn',
        reason,
        duration: '',
      });

      const totalWarnings = updatedMember.warnings;

      // Verificar e aplicar thresholds automáticos
      const warnService = new WarnService(interaction.client);
      await warnService.checkAndApplyThresholds(
        interaction.guildId,
        targetUser.id,
        updatedMember.warnings
      );

      // Tentar enviar DM
      try {
        const dmEmbed = new EmbedBuilder()
          .setColor(COLORS.WARN)
          .setTitle(`${EMOJIS.WARNING} Você recebeu uma advertência!`)
          .setDescription(`Você foi advertido no servidor **${interaction.guild.name}**`)
          .addFields([
            { name: 'Moderador', value: interaction.user.tag, inline: true },
            { name: 'Total de Warns', value: totalWarnings.toString(), inline: true },
            { name: 'Razão', value: reason, inline: false },
          ])
          .setTimestamp();

        await targetUser.send({ embeds: [dmEmbed] });
      } catch (error) {
        logger.debug(`Não foi possível enviar DM para ${targetUser.tag}`);
      }

      const successEmbed = new EmbedBuilder()
        .setColor(COLORS.WARN)
        .setTitle(`${EMOJIS.WARNING} Usuário Advertido`)
        .setDescription(`**${targetUser.tag}** foi advertido.`)
        .addFields([
          { name: 'ID', value: targetUser.id, inline: true },
          { name: 'Moderador', value: interaction.user.tag, inline: true },
          { name: 'Total de Warns', value: totalWarnings.toString(), inline: true },
          { name: 'Razão', value: reason, inline: false },
        ])
        .setThumbnail(targetUser.displayAvatarURL())
        .setTimestamp();

      await interaction.reply({ embeds: [successEmbed] });

      logger.info(
        `Warn: ${targetUser.tag} (${targetUser.id}) advertido por ${interaction.user.tag}. Total: ${totalWarnings}`
      );
    } catch (error) {
      logger.error({ error }, 'Erro ao advertir usuário');
      await safe_reply_ephemeral(interaction, {
        content: `${EMOJIS.ERROR} Erro ao advertir o usuário.`,
      });
    }
  },
};
