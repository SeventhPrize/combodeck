import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeck } from '../schema.ts';
import { loadBundle, saveBundle } from './index.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'combodeck-test-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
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
