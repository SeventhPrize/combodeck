// The guides for AI agents (decision 0055): the module the CLI serves them from is current, the
// instructions name every topic, and every recipe applies to a new deck and passes `check`.
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_GUIDES, AI_INSTRUCTIONS } from './aiGuides.ts';
import { main, type Io } from './main.ts';

const DOCS = new URL('../../../docs/ai/', import.meta.url);
const read = async (name: string) => (await readFile(new URL(name, DOCS), 'utf8')).replace(/\r\n/g, '\n');

async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const io: Io = { out: (t) => (out += `${t}\n`), err: (t) => (err += `${t}\n`), stdin: async () => '' };
  return { code: await main(args, io), out, err };
}

describe('guides for AI agents', () => {
  it('are current in aiGuides.ts (regenerate: node scripts/aiGuides.mjs)', async () => {
    const files = (await readdir(DOCS)).filter((f) => f.endsWith('.md')).sort();
    expect(files).toEqual([...Object.keys(AI_GUIDES), 'instructions'].map((t) => `${t}.md`).sort());
    expect(AI_INSTRUCTIONS).toBe(await read('instructions.md'));
    for (const [topic, text] of Object.entries(AI_GUIDES)) expect(text, topic).toBe(await read(`${topic}.md`));
  });

  it('are listed by the instructions, which name read_guide', () => {
    expect(AI_INSTRUCTIONS).toContain('read_guide');
    for (const topic of Object.keys(AI_GUIDES)) expect(AI_INSTRUCTIONS, topic).toContain(`\`${topic}\``);
  });

  it('print with combodeck guide', async () => {
    expect((await run(['guide'])).out.trim()).toBe(AI_INSTRUCTIONS.trim());
    expect((await run(['guide', 'recipes'])).out).toContain(AI_GUIDES.recipes.slice(0, 200));
    const bad = await run(['guide', 'nope']);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/deck, text, equations/);
  });

  it('have recipes that each apply to a new deck and pass check', async () => {
    const blocks = [...AI_GUIDES.recipes.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]!);
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    const tmp = await mkdtemp(join(tmpdir(), 'combodeck-recipes-'));
    try {
      for (const [i, block] of blocks.entries()) {
        const deck = join(tmp, `r${i + 1}.combodeck`);
        expect((await run(['new', deck])).code).toBe(0);
        const script = JSON.stringify(JSON.parse(block));
        await writeFile(join(tmp, `r${i + 1}.json`), script);
        const applied = await run(['apply', deck, join(tmp, `r${i + 1}.json`)]);
        expect(applied.err, `recipe ${i + 1}`).toBe('');
        expect(applied.code, `recipe ${i + 1}`).toBe(0);
        const checked = await run(['check', deck]);
        expect(checked.code, `recipe ${i + 1}: ${checked.out}${checked.err}`).toBe(0);
      }
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }, 60_000);
});
