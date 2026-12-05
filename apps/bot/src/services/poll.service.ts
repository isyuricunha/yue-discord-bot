import { with_serializable_retry } from '../utils/prisma-transaction'
import { Colors, EmbedBuilder } from 'discord.js';
import { prisma } from '@yuebot/database';

import { logger } from '../utils/logger';
import { safe_error_details } from '../utils/safe_error';

export type poll_option = {
  id: number;
  text: string;
  votes: number;
};

type create_poll_data = {
  guildId: string;
  channelId: string;
  messageId: string;
  question: string;
  options: poll_option[];
  multiVote: boolean;
  endsAt: Date;
  createdBy: string;
};

async function createPoll(data: create_poll_data) {
  const poll = await prisma.poll.create({
    data: {
      guildId: data.guildId,
      channelId: data.channelId,
      messageId: data.messageId,
      question: data.question,
      options: data.options,
      multiVote: data.multiVote,
      endsAt: data.endsAt,
      createdBy: data.createdBy,
    },
  });

  return poll;
}

async function getPollByMessageId(messageId: string) {
  return prisma.poll.findUnique({
    where: { messageId },
    include: {
      votes: true,
    },
  });
}

async function getPollById(pollId: string) {
  return prisma.poll.findUnique({
    where: { id: pollId },
    include: {
      votes: true,
    },
  });
}

async function vote(pollId: string, userId: string, optionIds: number[]) {
  return with_serializable_retry(async tx => {
    const poll = await tx.poll.findUnique({ where: { id: pollId } })
    if (!poll) throw new Error('Poll not found')
    if (poll.ended || poll.endsAt <= new Date()) throw new Error('Poll has ended')
    const options = poll.options as poll_option[]
    const requested = [...new Set(optionIds)]
    if (!requested.length || requested.some(id => !Number.isInteger(id) || !options.some(o => o.id === id))) {
      throw new Error('Invalid poll option')
    }
    if (!poll.multiVote && requested.length !== 1) throw new Error('Only one option is allowed')
    const where = { pollId_userId: { pollId, userId } }
    const existing = await tx.pollVote.findUnique({ where })
    const previous = new Set((existing?.optionIds as number[] | undefined) ?? [])
    if (!poll.multiVote && existing && !previous.has(requested[0]!)) throw new Error('User has already voted')
    const added = requested.filter(id => !previous.has(id))
    if (!added.length) return options
    const next = [...previous, ...added]
    for (const option of options) {
      if (added.includes(option.id)) option.votes += 1
    }
    await tx.pollVote.upsert({ where, update: { optionIds: next }, create: { pollId, userId, optionIds: next } })
    await tx.poll.update({ where: { id: pollId }, data: { options } })
    return options
  }, { max_attempts: 10 })
}

async function removeVote(pollId: string, userId: string, optionId: number) {
  return with_serializable_retry(async tx => {
    const poll = await tx.poll.findUnique({ where: { id: pollId } })
    if (!poll || poll.ended || poll.endsAt <= new Date()) return null
    const existing = await tx.pollVote.findUnique({ where: { pollId_userId: { pollId, userId } } })
    if (!existing) return null
    const previous = existing.optionIds as number[]
    if (!previous.includes(optionId)) return null
    const options = poll.options as poll_option[]
    const option = options.find(o => o.id === optionId)
    if (!option) return null
    const next = previous.filter(id => id !== optionId)
    option.votes = Math.max(0, option.votes - 1)
    if (!next.length) await tx.pollVote.delete({ where: { id: existing.id } })
    else await tx.pollVote.update({ where: { id: existing.id }, data: { optionIds: next } })
    await tx.poll.update({ where: { id: pollId }, data: { options } })
    return options
  }, { max_attempts: 10 })
}

async function endPoll(messageId: string) {
  const poll = await prisma.poll.findUnique({
    where: { messageId },
    include: {
      votes: true,
    },
  });

  if (!poll) {
    throw new Error('Poll not found');
  }

  if (poll.ended) {
    throw new Error('Poll has already ended');
  }

  const updatedPoll = await prisma.poll.update({
    where: { id: poll.id },
    data: {
      ended: true,
    },
  });

  return updatedPoll;
}

async function sendPollExpirationNotification(
  client: { channels: { fetch: (id: string) => Promise<unknown> } },
  pollData: {
    id: string;
    channelId: string;
    question: string;
    options: poll_option[];
  }
): Promise<boolean> {
  try {
    const channel = await client.channels.fetch(pollData.channelId);
    if (!channel || typeof channel !== 'object' || !('send' in channel)) {
      logger.warn({ channelId: pollData.channelId }, 'Channel not found or not text-based for poll expiration');
      return false;
    }

    const options = pollData.options as poll_option[];
    const totalVotes = options.reduce((sum, opt) => sum + opt.votes, 0);
    
    // Find the winner(s)
    const maxVotes = Math.max(...options.map(o => o.votes));
    const winners = options.filter(o => o.votes === maxVotes);
    
    let winnerText: string;
    if (totalVotes === 0) {
      winnerText = 'Sem votos';
    } else if (winners.length === 1) {
      winnerText = `${winners[0].text} com ${winners[0].votes} voto${winners[0].votes !== 1 ? 's' : ''}`;
    } else {
      winnerText = winners.map(w => `${w.text} (${w.votes} votos)`).join(', ');
    }

    const message = { content: `📊 A enquete "${pollData.question}" acabou!\n🏆 Vencedor: ${winnerText}` };

    await (channel as { send: (msg: { content: string }) => Promise<unknown> }).send(message);
    return true;
  } catch (error) {
    logger.error({ err: safe_error_details(error), pollId: pollData.id }, 'Failed to send poll expiration notification');
    return false;
  }
}

function buildPollResultsEmbed(poll: {
  question: string;
  options: poll_option[];
  multiVote: boolean;
  endsAt: Date;
  ended: boolean;
  createdAt: Date;
}) {
  const options = poll.options as poll_option[];
  const totalVotes = options.reduce((sum, opt) => sum + opt.votes, 0);

  const optionsText = options
    .map(opt => {
      const percentage = totalVotes > 0 ? ((opt.votes / totalVotes) * 100).toFixed(1) : '0.0';
      const bar = '█'.repeat(Math.round((opt.votes / (totalVotes || 1)) * 10));
      return `**${opt.id + 1}.** ${opt.text}\n   ${bar} ${opt.votes} votes (${percentage}%)`;
    })
    .join('\n\n');

  const embed = new EmbedBuilder()
    .setTitle('📊 ' + poll.question)
    .setDescription(optionsText)
    .setColor(poll.ended ? Colors.Grey : Colors.Blue)
    .setFooter({
      text: poll.ended
        ? 'Votação encerrada'
        : `Votação ativa • Ends: ${poll.endsAt.toLocaleString('pt-BR')}`,
    })
    .setTimestamp(poll.createdAt);

  return embed;
}

async function handlePollReactionAdd(
  messageId: string,
  userId: string,
  emoji: string
) {
  try {
    const poll = await getPollByMessageId(messageId);
    if (!poll || poll.ended) {
      return null;
    }

    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
    const emojiIndex = numberEmojis.indexOf(emoji);

    if (emojiIndex === -1) {
      return null;
    }

    const options = poll.options as poll_option[];
    if (emojiIndex >= options.length) {
      return null;
    }

    const optionId = emojiIndex;
    const updated = await vote(poll.id, userId, [optionId]);

    return { ...poll, options: updated };
  } catch (error) {
    logger.warn({ err: safe_error_details(error) }, 'Failed to handle poll reaction add');
    return null;
  }
}

async function handlePollReactionRemove(
  messageId: string,
  userId: string,
  emoji: string
) {
  try {
    const poll = await getPollByMessageId(messageId);
    if (!poll || poll.ended) {
      return null;
    }

    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
    const emojiIndex = numberEmojis.indexOf(emoji);

    if (emojiIndex === -1) {
      return null;
    }

    const options = poll.options as poll_option[];
    if (emojiIndex >= options.length) {
      return null;
    }

    const optionId = emojiIndex;
    const updated = await removeVote(poll.id, userId, optionId);

    return updated ? { ...poll, options: updated } : null;
  } catch (error) {
    logger.warn({ err: safe_error_details(error) }, 'Failed to handle poll reaction remove');
    return null;
  }
}

async function updatePollMessage(poll: {
  messageId: string;
  channelId: string;
  question: string;
  options: poll_option[];
  multiVote: boolean;
  endsAt: Date;
  ended: boolean;
  createdAt: Date;
}, client: { channels: { fetch: (id: string) => Promise<{ isTextBased: () => boolean; messages: { edit: (id: string, data: unknown) => Promise<unknown> } } | null> } }) {
  try {
    const channel = await client.channels.fetch(poll.channelId);
    if (!channel || !channel.isTextBased()) {
      return null;
    }

    const embed = buildPollResultsEmbed(poll);
    await channel.messages.edit(poll.messageId, { embeds: [embed] });

    return true;
  } catch (error) {
    logger.warn({ err: safe_error_details(error) }, 'Failed to update poll message');
    return null;
  }
}

export const pollService = {
  createPoll,
  getPollByMessageId,
  getPollById,
  vote,
  removeVote,
  endPoll,
  buildPollResultsEmbed,
  handlePollReactionAdd,
  handlePollReactionRemove,
  updatePollMessage,
  sendPollExpirationNotification,
};
