import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

  it('checks the laser-cut flags before exporting', async () => {
    const fail = async (args: string[], message: RegExp) => {
      const r = await run(['export', deck, ...args]);
      expect(r.code).toBe(2);
      expect(r.err).toMatch(message);
    };
    await fail(['--cut', 'pdf'], /--cut must be svg or dxf/);
    await fail(['--hairline'], /--hairline needs --cut/);
    await fail(['--cut', 'svg', '--notes'], /--cut cannot be combined with --notes/);
    await fail(['--cut', 'dxf', '--no-fills'], /--no-fills is for SVG/);
    expect((await run(['help'])).out).toContain('--cut svg|dxf');
  });

  it('removes snapshots of deleted objects with check --fix', async () => {
    await mkdir(join(deck, 'snapshots'), { recursive: true });
    await writeFile(join(deck, 'snapshots', 'deleted-picture.png'), 'x');
    await writeFile(join(deck, 'snapshots', 'theme.json'), '{}');
    expect((await run(['check', deck])).out).not.toContain('removed');
    const r = await run(['check', deck, '--fix']);
    expect(r.out).toContain('removed snapshots/deleted-picture.png');
    expect(existsSync(join(deck, 'snapshots', 'deleted-picture.png'))).toBe(false);
    expect(existsSync(join(deck, 'snapshots', 'theme.json'))).toBe(true);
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

  it('refreshes live tables from their CSV file', async () => {
    await writeFile(join(tmp, 'r.csv'), 'method,acc\nours,0.91\nbase,0.85\n');
    const add = { command: 'object.add', args: { slide: 'title', object: { type: 'table', id: 't', x: 10, y: 10, live: { path: '../r.csv', columns: [{ name: 'acc', best: 'max' }] } } } };
    expect((await run(['apply', deck, '-'], JSON.stringify([add]))).code).toBe(0);
    const slide = async () => JSON.parse(await readFile(join(deck, 'slides', 'title.json'), 'utf8')) as { objects: { id: string; rows: unknown[] }[] };
    const table = async () => (await slide()).objects.find((o) => o.id === 't')!;
    expect((await table()).rows).toHaveLength(3);
    expect((await run(['refresh', deck])).out).toContain('table unchanged');
    await writeFile(join(tmp, 'r.csv'), 'method,acc\nours,0.91\nbase,0.85\nnew,0.95\n');
    expect((await run(['refresh', deck])).out).toContain('table updated');
    expect(JSON.stringify((await table()).rows)).toContain('0.95');
    await rm(join(tmp, 'r.csv'));
    expect((await run(['refresh', deck])).out).toContain('keeping the table');
    expect((await table()).rows).toHaveLength(4);
    expect((await run(['check', deck])).err).toContain('table "t"');
  });

  it("refreshes live values, and ignores an older deck's live script", async () => {
    await writeFile(join(tmp, 'r.json'), JSON.stringify({ test: { acc: 0.9134 } }));
    const add = { command: 'object.add', args: { slide: 'title', object: { type: 'text', id: 'v', x: 40, y: 40, width: 300, height: 40, content: 'Accuracy {{../r.json#/test/acc | .1%}}' } } };
    expect((await run(['apply', deck, '-'], JSON.stringify([add]))).code).toBe(0);
    const values = async () => (JSON.parse(await readFile(join(deck, 'deck.json'), 'utf8')) as { values?: Record<string, Record<string, unknown>> }).values;
    expect(await values()).toEqual({ '../r.json': { '/test/acc': 0.9134 } }); // apply reads them
    // A picture saved by an older ComboDeck with a live script (removed in the v1 review).
    const slideFile = join(deck, 'slides', 'title.json');
    const slide = JSON.parse(await readFile(slideFile, 'utf8')) as { objects: unknown[] };
    slide.objects.push({ type: 'image', id: 'p', x: 0, y: 0, width: 144, height: 72, live: { path: '../p.svg', script: { command: 'node mk.js' } } });
    await writeFile(slideFile, JSON.stringify(slide, null, 2));
    await writeFile(join(tmp, 'mk.js'), "require('fs').writeFileSync('ran.txt', 'ran');\n");
    await writeFile(join(tmp, 'r.json'), JSON.stringify({ test: { acc: 0.95 } }));
    const r1 = await run(['refresh', deck]);
    expect(r1.code).toBe(0);
    expect(r1.out).toContain('values ../r.json: live values updated');
    expect(r1.out).not.toContain('script');
    expect(await values()).toEqual({ '../r.json': { '/test/acc': 0.95 } });
    expect(existsSync(join(tmp, 'ran.txt'))).toBe(false);
    // The picture just follows its file, made by the user's own pipeline.
    await writeFile(join(tmp, 'p.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="72"></svg>');
    expect((await run(['refresh', deck])).code).toBe(0);
    expect(existsSync(join(deck, 'snapshots', 'p.svg'))).toBe(true);
    expect(existsSync(join(tmp, 'ran.txt'))).toBe(false);
    expect((await run(['refresh', deck, '--run-scripts'])).code).not.toBe(0);
    // An edit saves the slide again, without the script.
    expect((await run(['apply', deck, '-'], JSON.stringify([{ command: 'object.move', args: { slide: 'title', ids: ['p'], dx: 1, dy: 0 } }]))).code).toBe(0);
    expect(await readFile(slideFile, 'utf8')).not.toContain('node mk.js');
  }, 60_000);

  it.skipIf(spawnSync('pdflatex', ['--version'], { timeout: 30_000 }).status !== 0)('compiles LaTeX boxes with the project preamble', async () => {
    await writeFile(join(tmp, 'project.toml'), 'preamble = "macros.tex"\n');
    await writeFile(join(tmp, 'macros.tex'), '\\newcommand{\\R}{\\mathbb{R}}\n');
    const add = { command: 'object.add', args: { slide: 'title', object: { type: 'latex', id: 'tex', x: 10, y: 10, width: 10, height: 10, source: '$\\R^n$' } } };
    expect((await run(['apply', deck, '-'], JSON.stringify([add]))).code).toBe(0);
    expect(existsSync(join(deck, 'snapshots', 'tex.svg'))).toBe(true);
    const box = (JSON.parse(await readFile(join(deck, 'slides', 'title.json'), 'utf8')) as { objects: { id: string; width: number }[] }).objects.find((o) => o.id === 'tex')!;
    expect(box.width).toBeGreaterThan(20); // fitted to the render × 2
    expect((await run(['refresh', deck])).out).toContain('tex LaTeX: unchanged');
    const bad = { command: 'latex.setSource', args: { slide: 'title', id: 'tex', source: '\\nosuch' } };
    expect((await run(['apply', deck, '-'], JSON.stringify([bad]))).code).toBe(0);
    expect((await run(['refresh', deck])).out).toContain('Undefined control sequence');
  }, 120_000);

  it('lists commands and schemas as JSON', async () => {
    const commands = JSON.parse((await run(['commands', '--json'])).out) as { id: string }[];
    expect(commands.map((c) => c.id)).toContain('object.add');
    const tables = JSON.parse((await run(['commands', 'table.', '--json'])).out) as { id: string }[];
    expect(tables.length).toBeGreaterThan(3);
    expect(tables.every((c) => c.id.startsWith('table.'))).toBe(true);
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

  it('applies slide inheritance commands and warns about stale inheritance', async () => {
    const script = JSON.stringify([
      { command: 'slide.add', args: { id: 'master', hidden: true } },
      { command: 'object.add', args: { slide: 'master', object: { type: 'text', id: 'ph', x: 40, y: 30, width: 400, height: 40, content: '', placeholder: 'Title' } } },
      { command: 'slide.add', args: { id: 'step1', parent: 'master' } },
      { command: 'slide.fillPlaceholder', args: { slide: 'step1', id: 'ph', content: 'Results' } },
      { command: 'slide.add', args: { id: 'step2', parent: 'step1' } },
    ]);
    expect((await run(['apply', deck, '-'], script)).code).toBe(0);
    const step1 = JSON.parse(await readFile(join(deck, 'slides', 'step1.json'), 'utf8'));
    expect(step1).toMatchObject({ parent: 'master', hide: ['ph'] });
    expect(step1.objects[0]).toMatchObject({ type: 'text' });
    expect(step1.objects[0].placeholder).toBeUndefined();
    expect(await run(['check', deck])).toMatchObject({ code: 0, err: '' });
    // A hand edit: a hide id the parent does not show is a warning.
    await writeFile(join(deck, 'slides', 'step2.json'), JSON.stringify({ id: 'step2', parent: 'step1', hide: ['nope'], objects: [] }));
    const checked = await run(['check', deck]);
    expect(checked.code).toBe(0);
    expect(checked.err).toContain('"nope"');
    // A loop or a missing parent is an error.
    await writeFile(join(deck, 'slides', 'step1.json'), JSON.stringify({ ...step1, parent: 'step2' }));
    expect((await run(['check', deck])).err).toContain('loops back');
    await writeFile(join(deck, 'slides', 'step1.json'), JSON.stringify({ ...step1, parent: 'gone' }));
    expect(await run(['check', deck])).toMatchObject({ code: 1, err: expect.stringContaining('parent "gone"') });
  });

  it('creates a new deck', async () => {
    const r = await run(['new', join(tmp, 'fresh.combodeck'), '--title', 'Fresh']);
    expect(r.code).toBe(0);
    expect((await run(['check', join(tmp, 'fresh.combodeck')])).out).toMatch(/^ok: 1 slide, 0 objects/);
    expect((await run(['new', join(tmp, 'fresh.combodeck')])).code).toBe(2);
  });

  it('works on .cdh files: new, apply, check, theme beside the file; read-only commands leave it alone (decision 0044)', async () => {
    const file = join(tmp, 'course', 'lecture.cdh');
    await mkdir(join(tmp, 'course'));
    expect((await run(['new', file, '--title', 'Lecture'])).code).toBe(0);
    expect((await run(['check', file])).out).toMatch(/^ok: 1 slide/);
    // A theme beside the .cdh is found as ../theme.json, just as for a folder deck.
    expect((await run(['theme', '--init', join(tmp, 'course', 'theme.json')])).code).toBe(0);
    const before = await readFile(file);
    const script = [
      { command: 'deck.setTheme', args: { path: '../theme.json' } },
      { command: 'object.add', args: { slide: (JSON.parse((await run(['outline', file])).out) as { id: string }[])[0]!.id, object: { type: 'rect', id: 'box', x: 0, y: 0, width: 10, height: 10, fill: 'accent1' } } },
    ];
    expect((await readFile(file)).equals(before)).toBe(true); // outline wrote nothing
    expect((await run(['apply', file, '-'], JSON.stringify(script))).code).toBe(0);
    const after = await readFile(file);
    expect(after.equals(before)).toBe(false);
    expect(after.subarray(30, 38).toString()).toBe('mimetype');
    const checked = await run(['check', file]);
    expect(checked).toMatchObject({ code: 0 });
    expect(checked.err).not.toContain('not found');
    // The first check keeps a copy of the theme in the deck (decision 0011); a second one writes nothing.
    const cached = await readFile(file);
    expect((await run(['check', file])).code).toBe(0);
    expect((await readFile(file)).equals(cached)).toBe(true);
    // Round trip through a folder.
    const folder = join(tmp, 'course', 'lecture.combodeck');
    expect((await run(['unpack', file])).code).toBe(0);
    expect(JSON.parse(await readFile(join(folder, 'deck.json'), 'utf8'))).toMatchObject({ theme: '../theme.json' });
    expect(existsSync(join(folder, 'mimetype'))).toBe(false);
    expect((await run(['pack', file])).code).toBe(2);
    await writeFile(join(tmp, 'junk.cdh'), 'not a zip');
    expect(await run(['check', join(tmp, 'junk.cdh')])).toMatchObject({ code: 2, err: expect.stringContaining('not a ComboDeck deck') });
  });
});

describe('outline', () => {
  it('prints the outline and one slide', async () => {
    const r = await run(['outline', deck]);
    expect(r.code).toBe(0);
    const outline = JSON.parse(r.out);
    expect(outline[0].index).toBe(1);
    const one = await run(['outline', deck, '--slide', outline[0].id]);
    expect(JSON.parse(one.out).id).toBe(outline[0].id);
    expect((await run(['outline', deck, '--slide', 'nope'])).code).toBe(1);
  });
});
