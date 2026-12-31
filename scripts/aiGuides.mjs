// Writes packages/cli/src/aiGuides.ts from the guides for AI agents in docs/ai/ (decision 0055):
// the MCP server and `combodeck guide` serve them from the module, because the CLI bundled into
// the installed app has no docs folder. Run after editing a guide: `node scripts/aiGuides.mjs`
// (a CLI test fails while the module is out of date).
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

/** The topic guides, in the order they are listed. `instructions.md` is sent on connect. */
export const AI_TOPICS = ['deck', 'text', 'equations', 'figures', 'design', 'recipes'];

const root = new URL('../', import.meta.url);
const read = async (name) => (await readFile(new URL(`docs/ai/${name}.md`, root), 'utf8')).replace(/\r\n/g, '\n');

/** The module's source. */
export async function aiGuidesModule() {
  const lines = [
    '// Generated from docs/ai/*.md by `node scripts/aiGuides.mjs`: edit the guides, then run it.',
    '',
    '/** Sent to every agent when it connects (MCP instructions). */',
    `export const AI_INSTRUCTIONS = ${JSON.stringify(await read('instructions'))};`,
    '',
    '/** The guides an agent reads on demand: `read_guide` (MCP) or `combodeck guide <topic>`. */',
    'export const AI_GUIDES = {',
  ];
  for (const topic of AI_TOPICS) lines.push(`  ${topic}: ${JSON.stringify(await read(topic))},`);
  lines.push('} as const;', '', 'export type AiTopic = keyof typeof AI_GUIDES;', '');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await writeFile(new URL('packages/cli/src/aiGuides.ts', root), await aiGuidesModule());
  console.log('wrote packages/cli/src/aiGuides.ts');
}
