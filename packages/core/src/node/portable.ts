/**
 * Single-file decks (`.cdh`, decision 0044): a deck bundle folder zipped, behind a `mimetype`
 * entry. It is the deck file the app saves by default. The app unpacks one into a working folder,
 * edits the folder as usual and packs it back shortly after each save.
 */
import { mkdir, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { unzipSync, zipSync, type Zippable } from 'fflate';
import { DECK_FILE, JSON_LIMIT } from '../bundle.ts';
import { writeFileAtomic } from './index.ts';

export const PORTABLE_EXTENSION = '.cdh';

export function isPortablePath(path: string): boolean {
  return path.toLowerCase().endsWith(PORTABLE_EXTENSION);
}

/** Bundle-relative paths of every file in `dir` (forward slashes), without half-written `.tmp` files. */
async function walk(dir: string, root: string, out: string[]): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, root, out);
    // Half-written files of an atomic write are left out.
    else if (entry.isFile() && !entry.name.endsWith('.tmp')) out.push(relative(root, path).split(sep).join('/'));
  }
}

/**
 * The first entry of every `.cdh`, stored uncompressed, as ODF and EPUB do: a program that reads
 * the first bytes of the file (`file`, a file manager, a mail filter) sees this text at byte 38.
 */
export const PORTABLE_MIMETYPE = 'application/vnd.combodeck+zip';
const MIMETYPE_ENTRY = 'mimetype';

/** Already-compressed media: stored as they are, so packing a deck with pictures and videos stays fast. */
const STORED = /\.(png|jpe?g|gif|webp|avif|mp4|m4v|webm|mov|ogv|mp3|m4a|ogg|oga|wav|flac|pdf|zip|gz|woff2?)$/i;

/** Operating-system litter that never belongs in a deck. */
const LITTER = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

/** One fixed date on every entry: packing the same deck twice gives the same bytes. */
const MTIME = new Date(1980, 0, 1);

/** Entry order: `deck.json`, then the slides, then everything else, each by name. */
function rank(name: string): number {
  return name === DECK_FILE ? 0 : name.startsWith('slides/') ? 1 : 2;
}

/**
 * Zip the bundle folder `dir` into `file` (decision 0044): a stored `mimetype` entry first, then
 * the bundle's files at the zip's root, so unzipping a `.cdh` gives a bundle folder. JSON is
 * compressed; media are stored. Returns the bytes written.
 */
export async function packBundle(dir: string, file: string): Promise<Uint8Array> {
  const names: string[] = [];
  await walk(dir, dir, names);
  if (!names.includes(DECK_FILE)) throw new Error(`${dir} has no ${DECK_FILE}: not a ComboDeck deck`);
  names.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  const files: Zippable = { [MIMETYPE_ENTRY]: [new TextEncoder().encode(PORTABLE_MIMETYPE), { level: 0, mtime: MTIME }] };
  for (const name of names) {
    if (name === MIMETYPE_ENTRY || LITTER.test(name)) continue;
    const bytes = new Uint8Array(await readFile(join(dir, name)));
    files[name] = [bytes, { level: STORED.test(name) ? 0 : 6, mtime: MTIME }];
  }
  const zip = zipSync(files);
  await writeFileAtomic(file, zip);
  return zip;
}

/**
 * Limits on what a `.cdh` may unpack to (v1 review): a small file must not be able to fill the disk or
 * the memory (a "zip bomb"). Far above any real deck: the demo deck is about 60 entries. A JSON file
 * has a lower limit (`JSON_LIMIT`): parsing one of hundreds of megabytes can exhaust the memory and
 * end the app, which no error handling can catch.
 */
export const PACK_LIMITS = { entries: 10_000, entryBytes: 1024 ** 3, totalBytes: 2 * 1024 ** 3, jsonBytes: JSON_LIMIT };

/** The entries of the `.cdh` at `file`, checked: a ComboDeck deck, and no entry that leaves the folder. */
export async function readPack(file: string): Promise<Map<string, Uint8Array>> {
  let entries: Record<string, Uint8Array>;
  let count = 0;
  let total = 0;
  let tooBig: string | null = null;
  try {
    entries = unzipSync(new Uint8Array(await readFile(file)), {
      // Sizes as the zip states them; fflate unpacks each entry into a buffer of that size.
      filter: (entry) => {
        count++;
        total += entry.originalSize;
        if (count > PACK_LIMITS.entries) tooBig = `more than ${PACK_LIMITS.entries} files`;
        else if (entry.originalSize > PACK_LIMITS.entryBytes) tooBig = `${entry.name} unpacks to more than 1 GB`;
        else if (/\.json$/i.test(entry.name) && entry.originalSize > PACK_LIMITS.jsonBytes) tooBig = `${entry.name} unpacks to more than 64 MB`;
        else if (total > PACK_LIMITS.totalBytes) tooBig = 'it unpacks to more than 2 GB';
        if (tooBig) throw new Error(tooBig);
        return true;
      },
    });
  } catch (e) {
    if (tooBig) throw new Error(`${file} is too large to open: ${tooBig}`);
    throw new Error(`${file} is not a ComboDeck deck (it is not a zip file: ${e instanceof Error ? e.message : String(e)})`);
  }
  const mimetype = entries[MIMETYPE_ENTRY] ? new TextDecoder().decode(entries[MIMETYPE_ENTRY]) : null;
  if (mimetype !== PORTABLE_MIMETYPE) {
    throw new Error(
      mimetype === null && DECK_FILE in entries
        ? `${file} was saved by an early test build of ComboDeck. Unzip it (it is a zip file) and open the deck.json inside.`
        : `${file} is not a ComboDeck deck`,
    );
  }
  if (!(DECK_FILE in entries)) throw new Error(`${file} has no ${DECK_FILE}: the deck is damaged`);
  const out = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(entries)) {
    if (name === MIMETYPE_ENTRY || name.endsWith('/')) continue;
    // Never write outside the folder (an entry named ../x or /x).
    const parts = name.split(/[\\/]/);
    // Nor a name Windows reads differently: a drive or stream (`:`), control characters.
    if (name.startsWith('/') || name.includes(':') || /[\u0000-\u001f\u007f]/.test(name) || parts.includes('..')) throw new Error(`${file}: unsafe entry ${name}`);
    out.set(parts.join('/'), bytes);
  }
  return out;
}

/** Unzip `file` into the folder `dir` (emptied first). */
export async function unpackBundle(file: string, dir: string): Promise<void> {
  const entries = await readPack(file);
  await rm(dir, { recursive: true, force: true });
  const root = resolve(dir);
  for (const [name, bytes] of entries) {
    const target = join(root, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
}

/**
 * Bring the folder `dir` in line with the `.cdh` at `file`, changing only what differs: files
 * whose bytes changed are rewritten, files the zip lacks are removed. Used when another program
 * changes an open single-file deck; the folder's watcher then sees ordinary edits. Returns the
 * bundle-relative paths that changed.
 */
export async function syncFromPack(file: string, dir: string): Promise<string[]> {
  const entries = await readPack(file);
  const root = resolve(dir);
  const changed: string[] = [];
  for (const [name, bytes] of entries) {
    const target = join(root, name);
    const old = await readFile(target).catch(() => null);
    if (old && Buffer.compare(old, Buffer.from(bytes)) === 0) continue;
    await mkdir(dirname(target), { recursive: true });
    await writeFileAtomic(target, bytes);
    changed.push(name);
  }
  const present: string[] = [];
  await walk(root, root, present);
  for (const name of present) {
    if (entries.has(name)) continue;
    await unlink(join(root, name)).catch(() => {});
    changed.push(name);
  }
  return changed;
}
