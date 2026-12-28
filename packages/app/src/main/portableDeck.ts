/**
 * The open single-file deck (`.cdh`, decisions 0036 and 0044). The app edits a working copy of it
 * under its data folder, like any bundle, and packs the copy back into the file. Around that:
 *
 * - **Home.** The working copy is registered with core (`setDeckHome`), so paths that leave the
 *   deck (`../theme.json`, `project.toml`, live sources) resolve from where the `.cdh` is.
 * - **Lock.** A small `.~lock.<name>.cdh#` file beside the deck says it is open, so a second window
 *   (or a second computer, through a synced folder) asks before opening it too.
 * - **Recovery.** An `unsaved` marker beside the working copy exists from a write until the next
 *   successful pack; if it is still there when the deck opens, the last session ended before saving
 *   and the user may recover the copy.
 * - **Outside changes.** The file is watched; a change that is not the app's own pack is copied into
 *   the working copy, where the bundle watcher passes it on like a hand edit of a folder deck.
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { app, dialog, type BrowserWindow } from 'electron';
import { watch, type FSWatcher } from 'chokidar';
import { BUNDLE_EXTENSION, DECK_FILE } from '@combodeck/core';
import { packBundle, PORTABLE_EXTENSION, setDeckHome, syncFromPack, unpackBundle } from '@combodeck/core/node';
import { OWNER_FILE, processAlive, UNSAVED_FILE } from './housekeeping.ts';

interface Session {
  file: string;
  /** This window wrote the lock (it was not open elsewhere). */
  locked: boolean;
  dir: string;
  home: string;
  lock: string;
  marker: string;
  watcher: FSWatcher;
  /** Hash of the bytes this app last wrote to (or read from) the file. */
  packed: string;
  unsaved: boolean;
  /** Tell the window (a failed pack, an outside change that could not be read). */
  onError: (message: string) => void;
  /** The last pack failed (the window was told once; the next success clears it). */
  failing: boolean;
}

let current: Session | null = null;
let packTimer: ReturnType<typeof setTimeout> | null = null;
let packing: Promise<void> = Promise.resolve();

/** How long after the last write the file is packed. */
const PACK_DELAY_MS = 1200;

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The bundle folder a `.cdh` would be, unpacked beside itself: its home (decision 0044). */
export function portableHome(file: string): string {
  const name = basename(file).slice(0, -PORTABLE_EXTENSION.length) || 'deck';
  return join(dirname(resolve(file)), `${name}${BUNDLE_EXTENSION}`);
}

/** The lock file beside a `.cdh` (the `.~lock.<name>#` form LibreOffice uses). */
export function lockPath(file: string): string {
  return join(dirname(resolve(file)), `.~lock.${basename(file)}#`);
}

/** Where the working copy of `file` lives; `own` gives this process a slot of its own (Open Anyway). */
function slot(file: string, own = false): { dir: string; marker: string } {
  // Lowercased only where paths ignore case: on Linux, `Talk.cdh` and `talk.cdh` are two decks.
  const full = resolve(file);
  const hash = createHash('sha256').update(process.platform === 'linux' ? full : full.toLowerCase()).digest('hex').slice(0, 12);
  const key = own ? `${hash}-${process.pid}` : hash;
  const name = basename(file).slice(0, -PORTABLE_EXTENSION.length) || 'deck';
  const root = join(app.getPath('userData'), 'portable', key);
  return { dir: join(root, `${name}${BUNDLE_EXTENSION}`), marker: join(root, UNSAVED_FILE) };
}


/**
 * Where else the deck is open, from its lock file: 'in another ComboDeck window', 'on another
 * computer (name)', or null when it is not (no lock, or a stale one).
 */
export async function openElsewhere(file: string): Promise<string | null> {
  const text = await readFile(lockPath(file), 'utf8').catch(() => null);
  if (text === null) return null;
  let lock: { pid?: unknown; host?: unknown; opened?: unknown };
  try {
    lock = JSON.parse(text) as typeof lock;
  } catch {
    return null;
  }
  const sameHost = lock.host === hostname();
  if (sameHost && (typeof lock.pid !== 'number' || lock.pid === process.pid || !processAlive(lock.pid))) return null; // stale
  return sameHost ? 'in another ComboDeck window' : `on another computer (${String(lock.host)})`;
}

/** Whether to open a deck: 'free', 'shared' (open elsewhere, and the user chose Open Anyway) or 'cancel'. */
async function lockAllows(file: string, win: BrowserWindow | null, ask: boolean): Promise<'free' | 'shared' | 'cancel'> {
  const where = await openElsewhere(file);
  if (where === null) return 'free';
  if (!ask) return 'shared';
  const options = {
    type: 'warning' as const,
    title: 'ComboDeck',
    buttons: ['Cancel', 'Open Anyway'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: `${basename(file)} is already open ${where}.`,
    detail: 'If both copies are edited, the one saved last replaces the other.',
  };
  const answer = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
  return answer.response === 1 ? 'shared' : 'cancel';
}

async function writeLock(file: string): Promise<void> {
  const path = lockPath(file);
  try {
    await writeFile(path, `${JSON.stringify({ app: 'ComboDeck', host: hostname(), pid: process.pid, opened: new Date().toISOString() })}\n`);
    // Hidden on Windows, as Office's ~$ files are (best effort).
    if (process.platform === 'win32') execFile('attrib', ['+h', path], { windowsHide: true }, () => {});
  } catch {
    // A read-only folder: the deck still opens; it just is not locked.
  }
}

/** A working copy left by a session that ended before packing: offer to recover it. */
async function recover(file: string, dir: string, marker: string, win: BrowserWindow | null, ask: boolean): Promise<boolean> {
  if (!existsSync(marker) || !existsSync(join(dir, DECK_FILE))) return false;
  if (!ask) return false;
  const when = await stat(marker).then((s) => s.mtime.toLocaleString(), () => 'an earlier session');
  const options = {
    type: 'question' as const,
    title: 'ComboDeck',
    buttons: ['Recover', 'Discard'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
    message: `Recover unsaved changes to ${basename(file)}?`,
    detail: `ComboDeck closed before saving changes made at ${when}. Recover keeps those changes and saves them to the file; Discard opens the file as it is.`,
  };
  const answer = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
  return answer.response === 0;
}

/**
 * Open the `.cdh` at `path`: returns its working folder, or null when the user chose not to open it
 * (another window has it). `ask` false (smoke runs, tests) skips the questions; `fresh` (a file just
 * saved) skips recovery, since the file is newer than any copy left behind.
 */
export async function openPortable(path: string, win: BrowserWindow | null, onError: (message: string) => void, ask = true, fresh = false): Promise<{ dir: string; file: string; home: string } | null> {
  await closePortable();
  const file = resolve(path);
  const access = await lockAllows(file, win, ask);
  if (access === 'cancel') return null;
  // Open Anyway: a working copy of its own, so the two windows do not edit the same folder.
  const { dir, marker } = slot(file, access === 'shared');
  // Marks the working copy as in use, so housekeeping in another window leaves it alone, also while
  // the Recover question below waits for an answer.
  await mkdir(dirname(dir), { recursive: true });
  await writeFile(join(dirname(dir), OWNER_FILE), `${process.pid}\n`).catch(() => {});
  const recovered = access === 'free' && !fresh && (await recover(file, dir, marker, win, ask));
  let packed = '';
  if (!recovered) {
    await unpackBundle(file, dir);
    await rm(marker, { force: true });
    packed = sha256(new Uint8Array(await readFile(file)));
  }
  const home = portableHome(file);
  setDeckHome(dir, home);
  if (access === 'free') await writeLock(file);
  const watcher = watch(file, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 } });
  const session: Session = { file, locked: access === 'free', dir, home, lock: lockPath(file), marker, watcher, packed, unsaved: recovered, onError, failing: false };
  watcher.on('change', () => void outsideChange(session, onError)).on('add', () => void outsideChange(session, onError));
  current = session;
  if (recovered) await packNow();
  return { dir, file, home };
}

/** Another program wrote the file: bring its contents into the working copy. */
async function outsideChange(session: Session, onError: (message: string) => void): Promise<void> {
  if (current !== session) return;
  const bytes = await readFile(session.file).catch(() => null);
  if (!bytes) return;
  const hash = sha256(new Uint8Array(bytes));
  if (hash === session.packed) return; // our own pack
  try {
    await syncFromPack(session.file, session.dir);
    session.packed = hash;
  } catch (e) {
    onError(`${basename(session.file)} was changed by another program but could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The open `.cdh`, if the deck open is one. */
export function openPortableFile(): { file: string; dir: string; home: string } | null {
  return current ? { file: current.file, dir: current.dir, home: current.home } : null;
}

/** The working copy changed (a save, or a hand edit of it): note it and pack soon. */
export function portableWritten(): void {
  const session = current;
  if (!session) return;
  if (!session.unsaved) {
    session.unsaved = true;
    void writeFile(session.marker, new Date().toISOString()).catch(() => {});
  }
  if (packTimer) clearTimeout(packTimer);
  packTimer = setTimeout(() => void packNow(), PACK_DELAY_MS);
}

/** Pack the working copy into the file now (one pack at a time). Resolves once it is written. */
export function packNow(): Promise<void> {
  if (packTimer) clearTimeout(packTimer);
  packTimer = null;
  const session = current;
  if (!session) return packing;
  packing = packing.then(async () => {
    if (!session.unsaved) return;
    try {
      // Cleared first: a write during the pack marks the copy unsaved again.
      session.unsaved = false;
      const bytes = await packBundle(session.dir, session.file);
      session.packed = sha256(bytes);
      if (!session.unsaved) await rm(session.marker, { force: true });
      session.failing = false;
    } catch (e) {
      session.unsaved = true;
      console.error(`ComboDeck: could not save ${session.file}: ${String(e)}`);
      // v1 review: never fail silently. The working copy keeps every change (and is offered back on
      // the next open if ComboDeck quits first); say so once, and try again shortly.
      if (!session.failing) {
        session.failing = true;
        session.onError(
          `ComboDeck could not save ${basename(session.file)}: ${e instanceof Error ? e.message : String(e)}. Your changes are kept, and ComboDeck will try again. If this keeps happening, use File › Save As to save the deck somewhere else.`,
        );
      }
      if (current === session && !packTimer) packTimer = setTimeout(() => void packNow(), 5000);
    }
  });
  return packing;
}

/** Close the open `.cdh`: pack it, unlock it, and remove the working copy once it is safely packed. */
export async function closePortable(): Promise<void> {
  const session = current;
  if (!session) return;
  await packNow();
  current = null;
  await session.watcher.close();
  if (session.locked) await rm(session.lock, { force: true }).catch(() => {});
  if (!session.unsaved) await rm(dirname(session.dir), { recursive: true, force: true }).catch(() => {});
}
