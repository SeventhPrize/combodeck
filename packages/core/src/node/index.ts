/// <reference types="node" />
/**
 * Node-only helpers (`@combodeck/core/node`): read and write deck bundles on disk.
 * Used by the app's main process and the CLI. Keep everything else in the DOM-free core.
 */
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  DECK_FILE,
  SLIDES_DIR,
  diffBundle,
  parseBundle,
  serializeDeck,
  type BundleFiles,
  type BundleParseResult,
} from '../bundle.ts';
import type { Deck } from '../schema.ts';

function isErrno(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
}

/** Read `deck.json` and every `slides/*.json` of a bundle. Missing files are simply absent. */
export async function readBundleFiles(dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  try {
    files.set(DECK_FILE, await readFile(join(dir, DECK_FILE), 'utf8'));
  } catch (e) {
    if (!isErrno(e, 'ENOENT')) throw e;
  }
  let names: string[] = [];
  try {
    names = await readdir(join(dir, SLIDES_DIR));
  } catch (e) {
    if (!isErrno(e, 'ENOENT')) throw e;
  }
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      files.set(`${SLIDES_DIR}/${name}`, await readFile(join(dir, SLIDES_DIR, name), 'utf8'));
    } catch (e) {
      if (!isErrno(e, 'ENOENT')) throw e; // deleted between readdir and read
    }
  }
  return files;
}

/** Write a file via a temporary sibling and rename, so readers never see half a file. */
export async function writeFileAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, text, 'utf8');
  try {
    await rename(tmp, path);
  } catch (e) {
    // Windows refuses to replace a file another program holds open; fall back to a plain write.
    await rm(tmp, { force: true });
    if (!isErrno(e, 'EPERM') && !isErrno(e, 'EACCES') && !isErrno(e, 'EBUSY')) throw e;
    await writeFile(path, text, 'utf8');
  }
}

/** Apply a bundle diff: write files (slides before `deck.json`), then remove files. */
export async function applyBundleChanges(
  dir: string,
  write: readonly (readonly [string, string])[],
  remove: readonly string[],
): Promise<void> {
  for (const [path, text] of write) await writeFileAtomic(join(dir, path), text);
  for (const path of remove) await rm(join(dir, path), { force: true });
}

export async function loadBundle(dir: string): Promise<BundleParseResult & { files: Map<string, string> }> {
  const files = await readBundleFiles(dir);
  return { ...parseBundle(files), files };
}

/**
 * Save `deck` into `dir`. With `previous` (the canonical files last written or read), only changed
 * files are written and slides deleted since then are removed; without it every file is written.
 * Returns the canonical files now on disk.
 */
export async function saveBundle(dir: string, deck: Deck, previous?: BundleFiles): Promise<Map<string, string>> {
  const next = serializeDeck(deck);
  const { write, remove } = diffBundle(previous ?? new Map(), next);
  await applyBundleChanges(dir, write, remove);
  return next;
}
