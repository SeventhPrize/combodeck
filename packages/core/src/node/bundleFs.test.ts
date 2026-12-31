import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeck } from '../schema.ts';
import { loadBundle, pruneSnapshots, refreshSnapshots, saveBundle, writeFileAtomic } from './index.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'combodeck-test-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('writeFileAtomic (v1 review)', () => {
  it('replaces a file whole and leaves no temporary file', async () => {
    const file = join(dir, 'deck.json');
    await writeFile(file, 'old');
    await writeFileAtomic(file, 'new text');
    expect(await readFile(file, 'utf8')).toBe('new text');
    await writeFileAtomic(join(dir, 'sub', 'x.json'), new Uint8Array([1, 2, 3]));
    expect([...(await readFile(join(dir, 'sub', 'x.json')))]).toEqual([1, 2, 3]);
    expect((await readdir(dir)).sort()).toEqual(['deck.json', 'sub']);
  });
});

describe('bundle on disk', () => {
  it('saves and loads a deck', async () => {
    const deck = { ...createDeck('Disk'), slides: [{ id: 'a', objects: [] }, { id: 'b', objects: [] }] };
    await saveBundle(dir, deck);
    expect((await readdir(join(dir, 'slides'))).sort()).toEqual(['a.json', 'b.json']);
    const loaded = await loadBundle(dir);
    expect(loaded.ok && loaded.deck).toEqual(deck);
  });

  it('writes only changed files and removes deleted slides', async () => {
    const deck = { ...createDeck('Disk'), slides: [{ id: 'a', objects: [] }, { id: 'b', objects: [] }] };
    const saved = await saveBundle(dir, deck);
    // A hand edit to slide a that the app does not know about must survive an unrelated save.
    await writeFile(join(dir, 'slides', 'a.json'), '{"id":"a","objects":[]}');
    await saveBundle(dir, { ...deck, slides: [deck.slides[0]!] }, saved);
    expect(await readdir(join(dir, 'slides'))).toEqual(['a.json']);
    expect(await readFile(join(dir, 'slides', 'a.json'), 'utf8')).toBe('{"id":"a","objects":[]}');
    const loaded = await loadBundle(dir);
    expect(loaded.ok && loaded.deck.slides.map((s) => s.id)).toEqual(['a']);
  });

  it('reports a missing deck.json', async () => {
    const loaded = await loadBundle(dir);
    expect(loaded.ok).toBe(false);
  });
});

describe('live-picture snapshots', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(8).fill(0), 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  const deckWith = (live: { path: string; frozen: boolean }) => ({
    ...createDeck('Pics'),
    slides: [{ id: 's', objects: [{ type: 'image' as const, id: 'fig', opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0, fit: 'contain' as const, live }] }],
  });

  it('copies the source, then reports unchanged, missing and frozen', async () => {
    await writeFile(join(dir, 'plot.png'), png);
    const deck = deckWith({ path: 'plot.png', frozen: false });
    expect((await refreshSnapshots(dir, deck))[0]).toMatchObject({ status: 'updated', snapshot: 'snapshots/fig.png' });
    expect(await readFile(join(dir, 'snapshots', 'fig.png'))).toEqual(Buffer.from(png));
    expect((await refreshSnapshots(dir, deck))[0]!.status).toBe('unchanged');
    await rm(join(dir, 'plot.png'));
    expect((await refreshSnapshots(dir, deck))[0]).toMatchObject({ status: 'missing', snapshot: 'snapshots/fig.png' });
    expect((await refreshSnapshots(dir, deckWith({ path: 'plot.png', frozen: true })))[0]!.status).toBe('frozen');
  });

  it('refuses half-written files and replaces a snapshot of another type', async () => {
    await writeFile(join(dir, 'plot.png'), png.subarray(0, 12));
    expect((await refreshSnapshots(dir, deckWith({ path: 'plot.png', frozen: false })))[0]!.status).toBe('incomplete');
    await writeFile(join(dir, 'plot.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/></svg>');
    await writeFile(join(dir, 'plot.png'), png);
    await refreshSnapshots(dir, deckWith({ path: 'plot.png', frozen: false }));
    await refreshSnapshots(dir, deckWith({ path: 'plot.svg', frozen: false }));
    expect(await readdir(join(dir, 'snapshots'))).toEqual(['fig.svg']);
  });
});

describe('pruning snapshots', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'combodeck-prune-'));
    await mkdir(join(dir, 'snapshots'));
    for (const name of ['kept.png', 'gone.svg', 'math-used.svg', 'math-old.svg', 'math-pic.png', 'theme.json', 'project.json']) {
      await writeFile(join(dir, 'snapshots', name), 'x');
    }
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const deck = {
    slides: [
      { id: 's', objects: [{ type: 'group', id: 'g', children: [{ type: 'image', id: 'kept' }, { type: 'image', id: 'math-pic' }] }] },
    ],
  } as unknown as Parameters<typeof pruneSnapshots>[1]; // only ids matter here

  it('removes snapshots of deleted objects, keeping math and settings snapshots without keys', async () => {
    expect(await pruneSnapshots(dir, deck)).toEqual(['snapshots/gone.svg']);
    expect((await readdir(join(dir, 'snapshots'))).sort()).toEqual(['kept.png', 'math-old.svg', 'math-pic.png', 'math-used.svg', 'project.json', 'theme.json']);
  });

  it('removes math snapshots whose key was not used', async () => {
    expect((await pruneSnapshots(dir, deck, new Set(['used']))).sort()).toEqual(['snapshots/gone.svg', 'snapshots/math-old.svg']);
  });
});
