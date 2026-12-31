/**
 * Storage housekeeping (decision 0052), run once a few seconds after the app starts, so what the app
 * leaves on disk does not grow without bound:
 *
 * - `.cdh` working copies (`<user data>/portable/`) that no running window owns and that were not
 *   touched for a week. A window removes its own copy when it closes the deck; these are left by
 *   windows that crashed. A copy holding unsaved changes (its `unsaved` marker) is never removed:
 *   opening its deck again offers to recover them.
 * - Chromium's web and code caches, cleared once they pass about 50 MB (`--disk-cache-size` caps
 *   the web cache as it fills; the code cache has no such switch).
 * - `combodeck-*` folders in the temporary folder with nothing changed in them for a day (LaTeX
 *   and PDF work folders, saves, command-line runs and tests leave them when stopped halfway). The
 *   AI features' MCP configuration folders are kept a week, since an assistant may still be
 *   running from one. Where the temporary folder is shared by every user (Linux `/tmp`), only
 *   folders this user owns and no one else may open are removed, as `mkdtemp` makes them: another
 *   user could otherwise plant a folder and swap a link into it while it is being deleted.
 *
 * Every step is best effort: a file another program holds, or a folder of another user's in a
 * shared temporary folder, is skipped.
 */
import { existsSync, type Stats } from 'node:fs';
import { lstat, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, session } from 'electron';

const DAY = 24 * 60 * 60 * 1000;
export const CACHE_LIMIT = 50 * 1024 * 1024;

/** The file in a working copy's slot that names the process using it (portableDeck.ts writes it). */
export const OWNER_FILE = 'owner';

/** The marker of unsaved changes in a working copy's slot (portableDeck.ts). */
export const UNSAVED_FILE = 'unsaved';

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as { code?: string }).code === 'EPERM';
  }
}

/** The newest modification time in a folder, at most `budget` entries deep (decks are small). */
async function newestChange(dir: string, budget = { left: 5000 }): Promise<number> {
  let newest = (await lstat(dir)).mtimeMs;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (--budget.left < 0) return Date.now(); // too large to judge: count it as in use
    const path = join(dir, entry.name);
    const time = entry.isDirectory() ? await newestChange(path, budget) : (await lstat(path)).mtimeMs;
    if (time > newest) newest = time;
  }
  return newest;
}

/** Total bytes in a folder (not following links). */
async function folderSize(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += await folderSize(path);
    else if (entry.isFile()) total += await stat(path).then((s) => s.size, () => 0);
  }
  return total;
}

export async function pruneWorkingCopies(root: string, now = Date.now()): Promise<string[]> {
  const removed: string[] = [];
  const slots = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const slot of slots) {
    if (!slot.isDirectory()) continue;
    const dir = join(root, slot.name);
    try {
      const owner = Number((await readFile(join(dir, OWNER_FILE), 'utf8').catch(() => '')).trim());
      if (Number.isInteger(owner) && owner > 0 && (owner === process.pid || processAlive(owner))) continue;
      if (existsSync(join(dir, UNSAVED_FILE))) continue;
      if (now - (await newestChange(dir)) < 7 * DAY) continue;
      await rm(dir, { recursive: true, force: true });
      removed.push(dir);
    } catch {
      // In use or unreadable: left for another day.
    }
  }
  return removed;
}

/** On POSIX: this user's folder, closed to everyone else (mode 0700, as mkdtemp makes it). */
function ownedPrivately(info: Stats): boolean {
  if (process.platform === 'win32' || typeof process.getuid !== 'function') return true; // %TEMP% is the user's own
  return info.uid === process.getuid() && (info.mode & 0o077) === 0;
}

export async function pruneTempFolders(dir: string, now = Date.now()): Promise<string[]> {
  const removed: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    // Only real folders (not links) that ComboDeck names.
    if (!entry.isDirectory() || !entry.name.startsWith('combodeck-')) continue;
    const path = join(dir, entry.name);
    try {
      if (!ownedPrivately(await lstat(path))) continue;
      // A practice copy of example slides (decision 0054) whose window still runs.
      if (entry.name.startsWith('combodeck-practice-')) {
        const owner = Number((await readFile(join(path, OWNER_FILE), 'utf8').catch(() => '')).trim());
        if (Number.isInteger(owner) && owner > 0 && (owner === process.pid || processAlive(owner))) continue;
      }
      // The newest file inside, not the folder's own time: a folder in use keeps changing inside.
      const age = now - (await newestChange(path));
      if (age < (entry.name.startsWith('combodeck-mcp-') ? 7 * DAY : DAY)) continue;
      await rm(path, { recursive: true, force: true });
      removed.push(path);
    } catch {
      // Another user's folder, or still in use.
    }
  }
  return removed;
}

async function trimCaches(): Promise<void> {
  const data = app.getPath('userData');
  const web = await folderSize(join(data, 'Cache'));
  const code = await folderSize(join(data, 'Code Cache'));
  if (web > CACHE_LIMIT) await session.defaultSession.clearCache();
  if (code > CACHE_LIMIT) await session.defaultSession.clearCodeCaches({});
}

/** Cap Chromium's web cache: call before the app is ready. */
export function limitDiskCache(): void {
  app.commandLine.appendSwitch('disk-cache-size', String(CACHE_LIMIT));
}

/** Start housekeeping a few seconds after launch, off the path of opening the deck. */
export function scheduleHousekeeping(delayMs = 5000): void {
  setTimeout(() => {
    void (async () => {
      await pruneWorkingCopies(join(app.getPath('userData'), 'portable')).catch(() => []);
      await trimCaches().catch(() => {});
      await pruneTempFolders(tmpdir()).catch(() => []);
    })();
  }, delayMs).unref();
}
