import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { main, type Io } from './main.ts';

const DEMO = new URL('../../../examples/demo.combodeck', import.meta.url);

let tmp: string;
let deck: string;
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-cli-'));
  deck = join(tmp, 'talk.combodeck');
  await cp(DEMO, deck, { recursive: true });
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** Run the CLI in-process, capturing output. */
async function run(args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const io: Io = { out: (t) => (out += `${t}\n`), err: (t) => (err += `${t}\n`), stdin: async () => stdin };
  const code = await main(args, io);
  return { code, out, err };
}

/** A minimal valid PNG of the given size (grey, one IDAT). */
function png(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const raw = Buffer.alloc((width + 1) * height, 0x80);
  for (let y = 0; y < height; y++) raw[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const slideJson = async (id: string) => JSON.parse(await readFile(join(deck, 'slides', `${id}.json`), 'utf8')) as { objects: Record<string, unknown>[] };

describe('combodeck CLI', () => {
  it('prints usage and rejects unknown commands', async () => {
    expect((await run(['help'])).out).toContain('combodeck apply');
    expect((await run([])).code).toBe(2);
    expect((await run(['frobnicate'])).code).toBe(2);
  });

  it('checks a valid deck and reports a broken one by file', async () => {
    expect(await run(['check', deck])).toMatchObject({ code: 0, out: expect.stringMatching(/^ok: 4 slides/) });
    await writeFile(join(deck, 'slides', 'math.json'), '{ "id": "math", "objects": [{ "type": "rect" }] }');
    const r = await run(['check', deck]);
    expect(r.code).toBe(1);
    expect(r.err).toContain('slides/math.json: objects.0');
  });

  it('applies a script: a slide with a live figure (sized from the file) and an equation', async () => {
    await writeFile(join(tmp, 'loss.png'), png(400, 200));
    const script = [
      { command: 'slide.add', args: { id: 'results' } },
      { command: 'object.add', args: { slide: 'results', object: { type: 'image', id: 'fig', live: { path: '../loss.png' } } } },
      {
        command: 'object.add',
        args: { slide: 'results', object: { type: 'text', id: 'eq', x: 40, y: 40, width: 300, height: 40, content: '$$\\hat\\beta = (X^\\top X)^{-1} X^\\top y$$' } },
      },
    ];
    const r = await run(['apply', deck, '-'], JSON.stringify(script));
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ results: [{ result: { id: 'results' } }, { result: { id: 'fig' } }, { result: { id: 'eq' } }], snapshots: ['snapshots/fig.png'] });
    const deckJson = JSON.parse(await readFile(join(deck, 'deck.json'), 'utf8')) as { slides: string[] };
    expect(deckJson.slides.at(-1)).toBe('results');
    const [fig, eq] = (await slideJson('results')).objects;
    // 400 × 200 px → 300 × 150 pt, centred on the 960 × 540 slide.
    expect(fig).toMatchObject({ width: 300, height: 150, x: 330, y: 195, live: { path: '../loss.png', frozen: false } });
    expect(eq).toMatchObject({ content: { type: 'doc', content: [{ type: 'displayMath' }] } });
    expect(existsSync(join(deck, 'snapshots', 'fig.png'))).toBe(true);
    expect((await run(['check', deck])).code).toBe(0);
  });

  it('writes nothing when a step fails, or on --dry-run', async () => {
    const before = await readFile(join(deck, 'deck.json'), 'utf8');
    const bad = [{ command: 'slide.add', args: { id: 'x' } }, { command: 'slide.delete', args: { id: 'missing' } }];
    const r = await run(['apply', deck, '-'], JSON.stringify(bad));
    expect(r.code).toBe(1);
    expect(r.err).toContain('step 2 (slide.delete)');
    const dry = await run(['apply', deck, '-', '--dry-run'], JSON.stringify(bad.slice(0, 1)));
    expect(dry.code).toBe(0);
    expect(await readFile(join(deck, 'deck.json'), 'utf8')).toBe(before);
    expect(existsSync(join(deck, 'slides', 'x.json'))).toBe(false);
  });

  it('refreshes snapshots and reports missing sources', async () => {
    await writeFile(join(tmp, 'a.png'), png(10, 10));
    const add = { command: 'object.add', args: { slide: 'title', object: { type: 'image', id: 'a', x: 0, y: 0, width: 10, height: 10, live: { path: '../a.png' } } } };
    expect((await run(['apply', deck, '-'], JSON.stringify([add]))).code).toBe(0);
    expect((await run(['refresh', deck])).out).toContain('unchanged');
    await writeFile(join(tmp, 'a.png'), png(20, 10));
    expect((await run(['refresh', deck])).out).toContain('updated snapshots/a.png');
    await rm(join(tmp, 'a.png'));
    expect((await run(['refresh', deck])).out).toContain('source not found; keeping snapshots/a.png');
    expect((await run(['check', deck])).err).toContain('warning');
  });

  it('lists commands and schemas as JSON', async () => {
    const commands = JSON.parse((await run(['commands', '--json'])).out) as { id: string }[];
    expect(commands.map((c) => c.id)).toContain('object.add');
    const schemas = JSON.parse((await run(['schema'])).out) as Record<string, unknown>;
    expect(Object.keys(schemas)).toEqual(['deck.schema.json', 'slide.schema.json', 'theme.schema.json']);
  });

  it('shares a theme file: init, link, check, mplstyle, snapshot fallback', async () => {
    const themePath = join(tmp, 'theme.json');
    expect((await run(['theme', '--init', themePath])).code).toBe(0);
    const file = JSON.parse(await readFile(themePath, 'utf8')) as { colors: Record<string, string> };
    file.colors['accent1'] = '#123456';
    file.colors['brand'] = '#abcdef';
    await writeFile(themePath, JSON.stringify(file));
    const link = { command: 'deck.setTheme', args: { path: '../theme.json' } };
    expect((await run(['apply', deck, '-'], JSON.stringify([link]))).code).toBe(0);
    expect(JSON.parse(await readFile(join(deck, 'deck.json'), 'utf8'))).toMatchObject({ theme: '../theme.json' });

    const shown = await run(['theme', deck, '--json']);
    expect(JSON.parse(shown.out)).toMatchObject({ colors: { accent1: '#123456', brand: '#abcdef' } });
    const mpl = join(tmp, 'theme.mplstyle');
    expect((await run(['theme', deck, '--mplstyle', mpl])).code).toBe(0);
    expect(await readFile(mpl, 'utf8')).toContain("axes.prop_cycle: cycler('color', ['123456'");

    // A colour name the theme lacks is a warning; a theme name it has is fine.
    const add = (fill: string, id: string) => ({ command: 'object.add', args: { slide: 'title', object: { type: 'rect', id, x: 0, y: 0, width: 10, height: 10, fill } } });
    expect((await run(['apply', deck, '-'], JSON.stringify([add('brand', 'r1'), add('nosuch', 'r2')]))).code).toBe(0);
    const checked = await run(['check', deck]);
    expect(checked.code).toBe(0);
    expect(checked.err).toContain('"nosuch"');
    expect(checked.err).not.toContain('"brand"');

    // The bundle keeps a copy: a missing theme file falls back to it, with a warning.
    expect(existsSync(join(deck, 'snapshots', 'theme.json'))).toBe(true);
    await rm(themePath);
    const fallback = await run(['theme', deck, '--json']);
    expect(fallback.err).toContain('not found');
    expect(JSON.parse(fallback.out)).toMatchObject({ colors: { brand: '#abcdef' } });
    expect((await run(['check', deck])).err).toContain('not found');

    await writeFile(themePath, '{ "colors": { "Bad Name": "#000000" } }');
    expect((await run(['check', deck])).code).toBe(1);
  });

  it('creates a new deck', async () => {
    const r = await run(['new', join(tmp, 'fresh.combodeck'), '--title', 'Fresh']);
    expect(r.code).toBe(0);
    expect((await run(['check', join(tmp, 'fresh.combodeck')])).out).toMatch(/^ok: 1 slide, 0 objects/);
    expect((await run(['new', join(tmp, 'fresh.combodeck')])).code).toBe(2);
  });
});
