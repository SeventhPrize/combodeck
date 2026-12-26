/**
 * Single-file decks (`.cdk`, decision 0036): a deck bundle folder zipped, for sending and
 * carrying a deck as one file. The app unpacks one into a working folder, edits the folder as usual
 * and packs it back after every save.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { unzipSync, zipSync, type Zippable } from 'fflate';
import { DECK_FILE } from '../bundle.ts';
import { writeFileAtomic } from './index.ts';

export const PORTABLE_EXTENSION = '.cdk';

export function isPortablePath(path: string): boolean {
  return path.toLowerCase().endsWith(PORTABLE_EXTENSION);
}

async function walk(dir: string, root: string, out: Zippable): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, root, out);
    // Half-written files of an atomic write are left out.
    else if (entry.isFile() && !entry.name.endsWith('.tmp')) out[relative(root, path).split(sep).join('/')] = new Uint8Array(await readFile(path));
  }
}

/** Zip the bundle folder `dir` into `file`. */
export async function packBundle(dir: string, file: string): Promise<void> {
  const files: Zippable = {};
  await walk(dir, dir, files);
  if (!(DECK_FILE in files)) throw new Error(`${dir} has no ${DECK_FILE}: not a ComboDeck deck`);
  await writeFileAtomic(file, zipSync(files, { level: 6 }));
}

/** Unzip `file` into the folder `dir` (emptied first). */
export async function unpackBundle(file: string, dir: string): Promise<void> {
  const entries = unzipSync(new Uint8Array(await readFile(file)));
  if (!(DECK_FILE in entries)) throw new Error(`${file} has no ${DECK_FILE}: not a ComboDeck deck`);
  await rm(dir, { recursive: true, force: true });
  const root = resolve(dir);
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.endsWith('/')) continue;
    const target = resolve(root, name);
    // Never write outside the folder (an entry named ../x).
    if (target !== root && !target.startsWith(root + sep)) throw new Error(`${file}: unsafe entry ${name}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
}
