import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, escapeMarkdown,
  MediaGalleryBuilder, MediaGalleryItemBuilder,
  MessageFlags, SeparatorBuilder, TextDisplayBuilder,
} from 'discord.js'
import { supportGoalProgress, type SupportGoalInput } from '@yuebot/shared'
import { createCanvas } from '@napi-rs/canvas'

// Use the existing native canvas dependency; no remote asset or new package.
export function renderSupportGoalBar(ratio: number, accentColor: string) {
  const canvas = createCanvas(900, 56)
  const ctx = canvas.getContext('2d')
  const width = 876
  ctx.beginPath()
  ctx.roundRect(12, 10, width, 36, 18)
  ctx.fillStyle = '#42454f'
  ctx.fill()
  if (ratio > 0) {
    ctx.save()
    ctx.clip()
    const gradient = ctx.createLinearGradient(12, 0, 888, 0)
    gradient.addColorStop(0, accentColor)
    gradient.addColorStop(1, '#e3d5ff')
    ctx.fillStyle = gradient
    ctx.fillRect(12, 10, width * Math.min(1, ratio), 36)
    ctx.restore()
  }
  return canvas.toBuffer('image/png')
}

export function buildSupportGoalMessage(goal: SupportGoalInput, count: number, paused = false, withImage = false) {
  const progress = supportGoalProgress(count, goal.target)
  const filled = Math.floor(progress.ratio * 16)
  const bar = '▰'.repeat(filled) + '▱'.repeat(16 - filled)
  const text = (content: string) => new TextDisplayBuilder().setContent(content)
  const container = new ContainerBuilder()
    .setAccentColor(Number.parseInt(goal.accentColor.slice(1), 16))
    .addTextDisplayComponents(text('## 💜 ' + escapeMarkdown(goal.title)))
  const files: AttachmentBuilder[] = []
  if (paused) {
    container.addTextDisplayComponents(text('Meta pausada.'))
  } else {
    if (goal.description) container.addTextDisplayComponents(text(escapeMarkdown(goal.description)))
    container.addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(
        text('### ' + count.toLocaleString('pt-BR') + ' / ' + goal.target.toLocaleString('pt-BR') + ' ' + escapeMarkdown(goal.supporterLabel)),
        text(withImage ? '**' + progress.percent + '% da meta**' : '**' + bar + '  ' + progress.percent + '%**'),
      )
    if (withImage) {
      const name = 'support-goal-progress.png'
      files.push(new AttachmentBuilder(renderSupportGoalBar(progress.ratio, goal.accentColor), { name }))
      container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL('attachment://' + name).setDescription('Progresso: ' + progress.percent + '%'),
      ))
    }
    container.addTextDisplayComponents(
        text(progress.achieved ? '🎉 **Meta alcançada!** Obrigado por fazer parte dessa história.' : 'Faltam **' + progress.remaining.toLocaleString('pt-BR') + '** para atingirmos a meta!'),
      )
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text('-# Obrigado pelo apoio! • Atualizado automaticamente pela Yue'))
    if (goal.buttonUrl) {
      container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Apoiar a comunidade').setURL(goal.buttonUrl),
      ))
    } else {
      container.addTextDisplayComponents(text('-# Use `/apoiar` para conhecer os planos disponíveis.'))
    }
  }
  return { components: [container], files, flags: MessageFlags.IsComponentsV2 as MessageFlags.IsComponentsV2, allowedMentions: { parse: [] as [] } }
}
