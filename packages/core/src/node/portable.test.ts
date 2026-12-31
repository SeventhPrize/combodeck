import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDeck } from '../schema.ts';
import {
  deckHome,
  deckRelativePath,
  findProjectFile,
  isInside,
  loadBundle,
  packBundle,
  PACK_LIMITS,
  PORTABLE_MIMETYPE,
  readPack,
  resolveLiveSource,
  saveBundle,
  setDeckHome,
  syncFromPack,
  unpackBundle,
} from './index.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'combodeck-cdh-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);

async function makeDeck(dir: string): Promise<void> {
  await saveBundle(dir, { ...createDeck('Packed'), slides: [{ id: 'b', objects: [] }, { id: 'a', objects: [] }] });
  await mkdir(join(dir, 'media'), { recursive: true });
  await writeFile(join(dir, 'media', 'photo.png'), PNG);
}

/** The zip's local file headers in order: name and compression method. */
function entries(zip: Uint8Array): { name: string; method: number }[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const out: { name: string; method: number }[] = [];
  let at = 0;
  while (at + 30 <= zip.length && view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    out.push({ name: new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength)), method });
    at += 30 + nameLength + extra + size;
  }
  return out;
}

describe('.cdh files (decision 0044)', () => {
  it('starts with a stored mimetype entry, then deck.json, the slides and the rest', async () => {
    const dir = join(root, 'talk.combodeck');
    await makeDeck(dir);
    const zip = await packBundle(dir, join(root, 'talk.cdh'));
    // ODF and EPUB style: the media type is readable at byte 38 of the file.
    expect(new TextDecoder().decode(zip.subarray(30, 38))).toBe('mimetype');
    expect(new TextDecoder().decode(zip.subarray(38, 38 + PORTABLE_MIMETYPE.length))).toBe(PORTABLE_MIMETYPE);
    const list = entries(zip);
    expect(list.map((e) => e.name)).toEqual(['mimetype', 'deck.json', 'slides/a.json', 'slides/b.json', 'media/photo.png']);
    const method = Object.fromEntries(list.map((e) => [e.name, e.method]));
    expect(method['mimetype']).toBe(0);
    expect(method['media/photo.png']).toBe(0); // media are stored
    expect(method['deck.json']).toBe(8); // JSON is compressed
  });

  it('packs the same deck to the same bytes, and leaves out half-written files and OS litter', async () => {
    const dir = join(root, 'talk.combodeck');
    await makeDeck(dir);
    await writeFile(join(dir, 'deck.json.tmp'), 'half');
    await writeFile(join(dir, 'Thumbs.db'), 'x');
    await writeFile(join(dir, 'media', '.DS_Store'), 'x');
    const first = await packBundle(dir, join(root, 'one.cdh'));
    const second = await packBundle(dir, join(root, 'two.cdh'));
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
    expect([...(await readPack(join(root, 'one.cdh'))).keys()].sort()).toEqual(['deck.json', 'media/photo.png', 'slides/a.json', 'slides/b.json']);
  });

  it('unpacks to the same bundle', async () => {
    const dir = join(root, 'talk.combodeck');
    await makeDeck(dir);
    await packBundle(dir, join(root, 'talk.cdh'));
    const out = join(root, 'out.combodeck');
    await unpackBundle(join(root, 'talk.cdh'), out);
    const [a, b] = [await loadBundle(dir), await loadBundle(out)];
    expect(a.ok && b.ok && b.deck).toEqual(a.ok && a.deck);
    expect(new Uint8Array(await readFile(join(out, 'media', 'photo.png')))).toEqual(PNG);
    expect(await readdir(out)).not.toContain('mimetype');
  });

  it('refuses files that are not decks, early test-build files and unsafe entries', async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    await writeFile(join(root, 'notzip.cdh'), 'hello');
    await expect(readPack(join(root, 'notzip.cdh'))).rejects.toThrow(/not a ComboDeck deck/);
    await writeFile(join(root, 'old.cdh'), zipSync({ 'deck.json': enc('{}') }));
    await expect(readPack(join(root, 'old.cdh'))).rejects.toThrow(/early test build/);
    await writeFile(join(root, 'other.cdh'), zipSync({ mimetype: enc('application/zip'), 'deck.json': enc('{}') }));
    await expect(readPack(join(root, 'other.cdh'))).rejects.toThrow(/not a ComboDeck deck/);
    await writeFile(join(root, 'evil.cdh'), zipSync({ mimetype: enc(PORTABLE_MIMETYPE), 'deck.json': enc('{}'), '../evil.txt': enc('x') }));
    await expect(unpackBundle(join(root, 'evil.cdh'), join(root, 'evil.combodeck'))).rejects.toThrow(/unsafe entry/);
    // Names Windows reads as a drive or a stream, and control characters (v1 review).
    for (const name of ['deck.json:hidden', 'c:/x.txt', 'media/a\u0007.png']) {
      await writeFile(join(root, 'odd.cdh'), zipSync({ mimetype: enc(PORTABLE_MIMETYPE), 'deck.json': enc('{}'), [name]: enc('x') }));
      await expect(readPack(join(root, 'odd.cdh'))).rejects.toThrow(/unsafe entry/);
    }
  });

  it('refuses a .cdh that unpacks to too many files or too many bytes (v1 review)', async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    const saved = { ...PACK_LIMITS };
    try {
      PACK_LIMITS.entries = 3;
      await writeFile(join(root, 'many.cdh'), zipSync({ mimetype: enc(PORTABLE_MIMETYPE), 'deck.json': enc('{}'), 'a.txt': enc('a'), 'b.txt': enc('b') }));
      await expect(readPack(join(root, 'many.cdh'))).rejects.toThrow(/too large to open: more than 3 files/);
      Object.assign(PACK_LIMITS, saved, { entryBytes: 1000 });
      // 100 kB of zeros compresses to almost nothing.
      await writeFile(join(root, 'bomb.cdh'), zipSync({ mimetype: enc(PORTABLE_MIMETYPE), 'deck.json': enc('{}'), 'z.bin': new Uint8Array(100_000) }));
      await expect(readPack(join(root, 'bomb.cdh'))).rejects.toThrow(/too large to open: z\.bin/);
      Object.assign(PACK_LIMITS, saved, { totalBytes: 50 });
      await expect(readPack(join(root, 'many.cdh'))).resolves.toBeDefined();
      await expect(readPack(join(root, 'bomb.cdh'))).rejects.toThrow(/more than 2 GB/);
      // A JSON file has its own, lower limit: parsing a huge one could exhaust the memory.
      Object.assign(PACK_LIMITS, saved, { jsonBytes: 1000 });
      await writeFile(join(root, 'json.cdh'), zipSync({ mimetype: enc(PORTABLE_MIMETYPE), 'deck.json': enc('{}'), 'slides/a.json': enc(`[${'{},'.repeat(2000)}{}]`) }));
      await expect(readPack(join(root, 'json.cdh'))).rejects.toThrow(/too large to open: slides\/a\.json unpacks to more than 64 MB/);
    } finally {
      Object.assign(PACK_LIMITS, saved);
    }
  });

  it('syncs an outside change into the working folder, touching only what differs', async () => {
    const dir = join(root, 'talk.combodeck');
    await makeDeck(dir);
    const work = join(root, 'work.combodeck');
    await packBundle(dir, join(root, 'talk.cdh'));
    await unpackBundle(join(root, 'talk.cdh'), work);
    // Another program edits the file: slide a changes, the photo goes, a note arrives.
    await writeFile(join(dir, 'slides', 'a.json'), '{"id":"a","objects":[],"notes":"new"}\n');
    await rm(join(dir, 'media', 'photo.png'));
    await writeFile(join(dir, 'notes.txt'), 'hi');
    await packBundle(dir, join(root, 'talk.cdh'));
    expect((await syncFromPack(join(root, 'talk.cdh'), work)).sort()).toEqual(['media/photo.png', 'notes.txt', 'slides/a.json']);
    expect(await readFile(join(work, 'slides', 'a.json'), 'utf8')).toContain('"new"');
    expect(await syncFromPack(join(root, 'talk.cdh'), work)).toEqual([]);
  });
});

describe('deck home (decision 0044)', () => {
  it('resolves paths that leave the deck from beside the .cdh, and paths inside from the working folder', async () => {
    const work = join(root, 'appdata', 'abc', 'talk.combodeck');
    const home = join(root, 'courses', 'talk.combodeck'); // where talk.cdh would unpack beside itself
    await mkdir(work, { recursive: true });
    setDeckHome(work, home);
    try {
      expect(deckHome(work)).toBe(home);
      expect(resolveLiveSource(work, '../theme.json')).toBe(join(root, 'courses', 'theme.json'));
      expect(resolveLiveSource(work, '../data/fig.svg')).toBe(join(root, 'courses', 'data', 'fig.svg'));
      expect(resolveLiveSource(work, 'media/photo.png')).toBe(join(work, 'media', 'photo.png'));
      expect(deckRelativePath(work, join(root, 'courses', 'theme.json'))).toBe('../theme.json');
      expect(deckRelativePath(work, join(work, 'media', 'photo.png'))).toBe('media/photo.png');
      expect(isInside(work, join(work, 'slides', 'a.json'))).toBe(true);
      expect(isInside(work, join(root, 'courses', 'theme.json'))).toBe(false);
      // A project.toml beside the .cdh (or above it) is the deck's project.
      await mkdir(join(root, 'courses'), { recursive: true });
      await writeFile(join(root, 'courses', 'project.toml'), '');
      expect(findProjectFile(work, {})).toBe(join(root, 'courses', 'project.toml'));
    } finally {
      setDeckHome(work, null);
    }
    expect(deckHome(work)).toBe(work);
    expect(resolveLiveSource(work, '../theme.json')).toBe(join(root, 'appdata', 'abc', 'theme.json'));
  });
});
