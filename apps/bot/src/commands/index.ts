import { Collection, SlashCommandBuilder } from 'discord.js';
import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Client,
  MessageContextMenuCommandInteraction,
  RESTPostAPIApplicationCommandsJSONBody,
} from 'discord.js';

type command_data =
  | SlashCommandBuilder
  | {
      name: string;
      toJSON: () => RESTPostAPIApplicationCommandsJSONBody;
    };

export interface Command {
  data: command_data;
  execute: (interaction: ChatInputCommandInteraction) => Promise<unknown>;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<unknown>;
}

type context_menu_command_data = {
  name: string;
  toJSON: () => RESTPostAPIApplicationCommandsJSONBody;
};

export interface ContextMenuCommand {
  data: context_menu_command_data;
  execute: (interaction: MessageContextMenuCommandInteraction) => Promise<unknown>;
}

export async function loadCommands(client: Client): Promise<void> {
  const commands = new Collection<string, Command>();

  // Import moderation commands
  const { banCommand } = await import('./moderation/ban');
  const { kickCommand } = await import('./moderation/kick');
  const { muteCommand } = await import('./moderation/mute');
  const { unmuteCommand } = await import('./moderation/unmute');
  const { warnCommand } = await import('./moderation/warn');
  const { unwarnCommand } = await import('./moderation/unwarn');
  const { modlogCommand } = await import('./moderation/modlog');
  const { baninfoCommand } = await import('./moderation/baninfo');
  const { antiraidCommand } = await import('./moderation/antiraid');
  const { honeypotCommand } = await import('./moderation/honeypot');

  // Import utility commands
  const { limparCommand } = await import('./utility/limpar');
  const { lockCommand } = await import('./utility/lock');
  const { unlockCommand } = await import('./utility/unlock');
  const { painelCommand } = await import('./utility/painel');
  const { sayCommand } = await import('./utility/say');
  const { ticketCommand } = await import('./utility/ticket');
  const { configCommand } = await import('./utility/config');
  const { reportCommand } = await import('./utility/report')
  const { reactionrolesCommand } = await import('./utility/reactionroles')
  const { eventoCommand } = await import('./utility/evento')
  const { petCommand } = await import('./utility/pet')
  const { triviaCommand } = await import('./utility/trivia')
  const { dailyCommand } = await import('./utility/daily')
  const { pollCommand } = await import('./utility/poll')
  const { afkCommand, volteiCommand } = await import('./utility/afk')
  const { pingCommand } = await import('./utility/ping')
  const { aniversarioCommand } = await import('./utility/aniversario')
  const { jogosGratisCommand } = await import('./utility/freegames')
  const { gatilhoCommand } = await import('./utility/gatilho')
  const { estatisticasCommand } = await import('./utility/estatisticas')
  const { apoiarCommand } = await import('./utility/apoiar')
  
  // Import giveaway commands
  const giveawayCommand = await import('./giveaway');
  const giveawayListaCommand = await import('./sorteio-lista');
  const giveawayWizardCommand = await import('./sorteio-wizard');

  // Import XP commands
  const { rankCommand } = await import('./xp/rank');
  const { leaderboardCommand } = await import('./xp/leaderboard');
  const { prestigeCommand } = await import('./xp/prestige');
  const { levelUpCommand } = await import('./xp/levelup');
  const { transferCommand } = await import('./xp/transfer');

  // Import profile commands
  const { profileCommand } = await import('./profile/profile');
  const { badgesCommand } = await import('./profile/badges');

  // Import fan art commands
  const fanartCommand = await import('./fanart')

  // Authenticated message commands
  const { verifyMessageCommand } = await import('./authenticated/verify_message');

  // Anime commands
  const { animeCommand } = await import('./anime')

  // Pokedex command
  const { pokedexCommand } = await import('./pokedex')

  // Economy commands
  const { luazinhasCommand } = await import('./luazinhas');
  const { lojaCommand } = await import('./loja')
  const { inventarioCommand } = await import('./inventario')
  const { bancoCommand } = await import('./economy/banco')

  // Coinflip commands
  const { coinflipCommand } = await import('./coinflip');

  // Waifu commands
  const { waifuCommand } = await import('./waifu/waifu')
  const { husbandoCommand } = await import('./waifu/husbando')
  const { casarCommand } = await import('./waifu/casar')
  const { rerollCommand } = await import('./waifu/reroll')
  const { meuharemCommand } = await import('./waifu/meuharem')
  const { divorciarCommand } = await import('./waifu/divorciar')
  const { infocasamentoCommand } = await import('./waifu/infocasamento')
  const { desejosCommand } = await import('./waifu/desejos')
  const { waifupontosCommand } = await import('./waifu/waifupontos')
  const { wishlistCommand } = await import('./waifu/wishlist')
  const { haremCommand } = await import('./waifu/harem')
  const { marryCommand } = await import('./waifu/marry')
  const { divorceCommand } = await import('./waifu/divorce')
  const { rankingCommand } = await import('./waifu/ranking')

  // Music commands
  const playCommand = (await import('./music/play')).default;
  const skipCommand = (await import('./music/skip')).default;
  const stopCommand = (await import('./music/stop')).default;
  const volumeCommand = (await import('./music/volume')).default;
  const queueCommand = (await import('./music/queue')).default;
  const playlistCommand = (await import('./music/playlist')).default;
  const nowplayingCommand = (await import('./music/nowplaying')).default;
  const djCommand = (await import('./music/dj')).default;

  // Register commands
  commands.set(banCommand.data.name, banCommand);
  commands.set(kickCommand.data.name, kickCommand);
  commands.set(muteCommand.data.name, muteCommand);
  commands.set(unmuteCommand.data.name, unmuteCommand);
  commands.set(warnCommand.data.name, warnCommand);
  commands.set(unwarnCommand.data.name, unwarnCommand);
  commands.set(modlogCommand.data.name, modlogCommand);
  commands.set(baninfoCommand.data.name, baninfoCommand);
  commands.set(antiraidCommand.data.name, antiraidCommand);
  commands.set(honeypotCommand.data.name, honeypotCommand);
  commands.set(limparCommand.data.name, limparCommand);
  commands.set(lockCommand.data.name, lockCommand);
  commands.set(unlockCommand.data.name, unlockCommand);
  commands.set(painelCommand.data.name, painelCommand);
  commands.set(sayCommand.data.name, sayCommand);
  commands.set('estatisticas', estatisticasCommand);

  if (typeof process.env.CUSTOM_PROVIDER_BASE_URL === 'string' && process.env.CUSTOM_PROVIDER_BASE_URL.trim().length > 0) {
    const { askCommand } = await import('./utility/ask')
    commands.set(askCommand.data.name, askCommand)
  }
  commands.set(ticketCommand.data.name, ticketCommand);
  commands.set(configCommand.data.name, configCommand);
  commands.set(reportCommand.data.name, reportCommand)
  commands.set(reactionrolesCommand.data.name, reactionrolesCommand)
  commands.set(eventoCommand.data.name, eventoCommand)
  commands.set(petCommand.data.name, petCommand)
  commands.set(triviaCommand.data.name, triviaCommand)
  commands.set(dailyCommand.data.name, dailyCommand)
  commands.set(pollCommand.data.name, pollCommand)
  commands.set(afkCommand.data.name, afkCommand)
  commands.set(volteiCommand.data.name, volteiCommand)
  commands.set(aniversarioCommand.data.name, aniversarioCommand)
  commands.set(jogosGratisCommand.data.name, jogosGratisCommand)
  commands.set(gatilhoCommand.data.name, gatilhoCommand)
  commands.set(pingCommand.data.name, pingCommand)
  commands.set(apoiarCommand.data.name, apoiarCommand)
  commands.set(giveawayCommand.data.name, { data: giveawayCommand.data, execute: giveawayCommand.execute });
  commands.set(giveawayListaCommand.data.name, { data: giveawayListaCommand.data, execute: giveawayListaCommand.execute });
  commands.set(giveawayWizardCommand.data.name, { data: giveawayWizardCommand.data, execute: giveawayWizardCommand.execute });
  commands.set(rankCommand.data.name, rankCommand);
  commands.set(leaderboardCommand.data.name, leaderboardCommand);
  commands.set(transferCommand.data.name, transferCommand);
  commands.set(prestigeCommand.data.name, prestigeCommand);
  commands.set(levelUpCommand.data.name, levelUpCommand);
  commands.set(profileCommand.data.name, profileCommand);
  commands.set(badgesCommand.data.name, badgesCommand);
  commands.set(fanartCommand.data.name, { data: fanartCommand.data, execute: fanartCommand.execute });
  commands.set(verifyMessageCommand.data.name, verifyMessageCommand);
  commands.set(animeCommand.data.name, animeCommand)
  commands.set(pokedexCommand.data.name, pokedexCommand)
  commands.set(luazinhasCommand.data.name, luazinhasCommand);
  commands.set(lojaCommand.data.name, lojaCommand)
  commands.set(inventarioCommand.data.name, inventarioCommand)
  commands.set(bancoCommand.data.name, bancoCommand);
  commands.set(coinflipCommand.data.name, coinflipCommand);
  commands.set(waifuCommand.data.name, waifuCommand)
  commands.set(husbandoCommand.data.name, husbandoCommand)
  commands.set(casarCommand.data.name, casarCommand)
  commands.set(rerollCommand.data.name, rerollCommand)
  commands.set(meuharemCommand.data.name, meuharemCommand)
  commands.set(divorciarCommand.data.name, divorciarCommand)
  commands.set(infocasamentoCommand.data.name, infocasamentoCommand)
  commands.set(desejosCommand.data.name, desejosCommand)
  commands.set(waifupontosCommand.data.name, waifupontosCommand)
  commands.set(wishlistCommand.data.name, wishlistCommand)
  commands.set(haremCommand.data.name, haremCommand)
  commands.set(marryCommand.data.name, marryCommand)
  commands.set(divorceCommand.data.name, divorceCommand)
  commands.set(rankingCommand.data.name, rankingCommand)

  // Register music commands
  commands.set(playCommand.data.name, playCommand)
  commands.set(skipCommand.data.name, skipCommand)
  commands.set(stopCommand.data.name, stopCommand)
  commands.set(volumeCommand.data.name, volumeCommand)
  commands.set(queueCommand.data.name, queueCommand)
  commands.set(playlistCommand.data.name, playlistCommand)
  commands.set(nowplayingCommand.data.name, nowplayingCommand)
  commands.set(djCommand.data.name, djCommand)

  client.commands = commands;
}

export async function loadContextMenuCommands(client: Client): Promise<void> {
  const commands = new Collection<string, ContextMenuCommand>();

  const { saveMessageHereCommand } = await import('./authenticated/save_message_here');
  const { saveMessageDmCommand } = await import('./authenticated/save_message_dm');
  const { reportMessageCommand } = await import('./utility/report_message')

  commands.set(saveMessageHereCommand.data.name, saveMessageHereCommand);
  commands.set(saveMessageDmCommand.data.name, saveMessageDmCommand);
  commands.set(reportMessageCommand.data.name, reportMessageCommand)

  client.contextMenuCommands = commands;
}
