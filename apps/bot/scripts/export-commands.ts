// Build the public command reference from the same builders registered by the bot.
// This client never logs in and does not contact Discord or an AI provider.
import { Client, Collection } from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const output = resolve(here, '../../web/src/data/commands.generated.json');

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--check')) throw new Error('Usage: export-commands.ts [--check]');
  // The public catalog includes optional commands such as /ask, independently
  // of the machine running the export. Only builder definitions are inspected.
  process.env.CUSTOM_PROVIDER_BASE_URL = 'https://catalog.invalid';
  const { loadCommands, loadContextMenuCommands } = await import('../src/commands');
  const client = new Client({ intents: [] });
  try {
    client.commands = new Collection();
    client.contextMenuCommands = new Collection();
    await loadCommands(client);
    await loadContextMenuCommands(client);
    // Builders may include undefined fields that do not exist in JSON on disk.
    const current = JSON.parse(JSON.stringify({
      commands: [...client.commands.values()].map(command => command.data.toJSON()),
      contextMenu: [...client.contextMenuCommands.values()].map(command => command.data.toJSON()),
    }));
    const published = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : null;
    if (published && typeof published.generatedAt === 'string') {
      const { generatedAt: _generatedAt, ...data } = published;
      if (isDeepStrictEqual(data, current)) {
        console.log('Published command catalog matches the registered builders.');
        return;
      }
    }
    if (args.includes('--check')) {
      throw new Error('Published command catalog is stale. Run pnpm --filter @yuebot/bot docs:sync and review the diff.');
    }
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify({ generatedAt: new Date().toISOString(), ...current }, null, 2) + '\n');
    console.log(`Exported ${current.commands.length} slash and ${current.contextMenu.length} context commands.`);
  } finally {
    await client.destroy();
  }
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
