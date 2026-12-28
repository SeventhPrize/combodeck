/**
 * File ▾ › Open Recent: the last decks opened or saved, newest first, in ComboDeck's own settings
 * folder (`recent.json` in the user-data folder), never beside a deck. A `.cdh` deck is listed by its
 * file, not by its working copy. Decks no longer on disk are left out of the list.
 */
import { app } from 'electron';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const MAX = 10;

const listFile = (): string => join(app.getPath('userData'), 'recent.json');

/** Same path, ignoring trailing separators and (outside Linux) case. */
const key = (p: string): string => {
  const r = resolve(p).replace(/[\\/]+$/, '');
  return process.platform === 'linux' ? r : r.toLowerCase();
};

async function read(): Promise<string[]> {
  try {
    const saved: unknown = JSON.parse(await readFile(listFile(), 'utf8'));
    return Array.isArray(saved) ? saved.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

/** Writes one at a time, so two quick opens do not lose one. */
let queue: Promise<void> = Promise.resolve();

/** Put a deck (its folder, or its `.cdh` file) at the top of the list. */
export function addRecent(path: string): Promise<void> {
  queue = queue.then(async () => {
    const full = resolve(path);
    const list = [full, ...(await read()).filter((p) => key(p) !== key(full))].slice(0, MAX);
    try {
      await writeFile(listFile(), `${JSON.stringify(list, null, 2)}\n`);
    } catch {
      // Not remembered; nothing else depends on it.
    }
  });
  return queue;
}

/** The recent decks still on disk, newest first. */
export async function listRecent(): Promise<string[]> {
  await queue;
  const all = await read();
  const there = await Promise.all(all.map((p) => stat(p).then(() => true, () => false)));
  return all.filter((_, i) => there[i]);
}
