/**
 * Trusted Folders (v1 security review, decision 0051). A deck may always read its own files; a file
 * outside it (a live picture, table or value, its theme, its project file and what that names) is
 * read only when it lies in a folder the user trusted, on this computer. So a deck from someone else
 * cannot copy the user's files into itself, to leave with the deck when it is sent back.
 *
 * The list lives in the app's data folder (`trusted-folders.json`), never in a deck. It starts empty.
 * A file the user picks in ComboDeck (an Insert dialog, a theme file, a file dropped on a slide) is
 * trusted by itself, so the user's own choices never need a folder.
 * When a deck asks for a file outside, the file is not read (its last copy in the deck shows) and the
 * window is told, so it can offer to trust the folder that holds what the deck needs.
 */
import { mayRead, setReadGate } from '@combodeck/core/node';
import { app, BrowserWindow, dialog, ipcMain, type WebContents } from 'electron';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, parse, resolve, sep } from 'node:path';

const file = () => join(app.getPath('userData'), 'trusted-folders.json');
const norm = (p: string) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));

let folders: string[] = [];
/** Single files the user chose in ComboDeck. */
let files: string[] = [];
/** Folders trusted for this run only (`COMBODECK_TRUSTED_FOLDERS`). */
const extra: string[] = [];
let loaded = false;

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const data = JSON.parse(readFileSync(file(), 'utf8')) as { folders?: unknown; files?: unknown };
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((f): f is string => typeof f === 'string').map((f) => resolve(f)) : []);
    folders = list(data.folders);
    files = list(data.files);
  } catch {
    folders = [];
    files = [];
  }
  // Tests and the perf script trust their temporary folders this way (never saved).
  for (const f of (process.env['COMBODECK_TRUSTED_FOLDERS'] ?? '').split(delimiter)) if (f) extra.push(resolve(f));
}

let writing: Promise<void> = Promise.resolve();
function save(): Promise<void> {
  const text = `${JSON.stringify({ folders, files }, null, 2)}\n`;
  writing = writing.then(async () => {
    await mkdir(dirname(file()), { recursive: true });
    await writeFile(file(), text);
  });
  return writing;
}

/** Whether `abs` is `folder` or inside it. */
function within(abs: string, folder: string): boolean {
  const a = norm(abs);
  const f = norm(folder);
  return a === f || a.startsWith(f.endsWith(sep) ? f : f + sep);
}

/** The open deck's own folder (a `.cdh`'s working copy), and the window to tell. */
interface Host {
  deckDir(): string | null;
  owner(): WebContents | undefined;
  /** Read the files main follows again (the list changed). */
  reread(): void;
}
let host: Host | null = null;

/** Files refused since the deck opened (or since the last change of the list). */
const blocked = new Set<string>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

function allowed(abs: string): boolean {
  load();
  if (allowedQuietly(abs)) return true;
  if (!blocked.has(abs)) {
    blocked.add(abs);
    if (notifyTimer) clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      notifyTimer = null;
      const wc = host?.owner();
      if (wc && !wc.isDestroyed()) wc.send('trust:blocked', state());
    }, 300);
  }
  return false;
}

/**
 * The folder to offer for the files refused: the smallest folder holding all of them, unless that
 * is a drive or filesystem root, the home folder, or above it (then the user chooses a folder).
 */
export function suggestion(paths: readonly string[] = [...blocked]): string | null {
  if (!paths.length) return null;
  let common = dirname(resolve(paths[0]!));
  for (const p of paths.slice(1)) while (!within(p, common)) {
    const up = dirname(common);
    if (up === common) break;
    common = up;
  }
  const home = resolve(homedir());
  if (parse(common).root === common || within(home, common)) return null;
  return common;
}

export interface TrustState {
  folders: string[];
  /** Single files the user chose. */
  files: string[];
  blocked: string[];
  suggestion: string | null;
}

function state(): TrustState {
  load();
  return { folders: [...folders], files: [...files], blocked: [...blocked], suggestion: suggestion() };
}

/** The list changed: forget what was refused, and tell the window to read its sources again. */
function changed(owner: WebContents | undefined): TrustState {
  blocked.clear();
  void save();
  host?.reread();
  if (owner && !owner.isDestroyed()) owner.send('trust:changed');
  return state();
}

function add(folder: string): void {
  const f = resolve(folder);
  if (!folders.some((x) => norm(x) === norm(f))) folders.push(f);
}

/**
 * The user chose this file in ComboDeck (a dialog, or a file dropped on the window): trust it from
 * now on. Never called with a path that came from a deck.
 */
export function grantFile(path: string): void {
  load();
  const f = resolve(path);
  if (allowedQuietly(f)) return;
  files.push(f);
  void save();
}

/** `allowed` without recording a refusal. */
function allowedQuietly(abs: string): boolean {
  const dir = host?.deckDir();
  if (dir && within(abs, dir)) return true;
  return folders.some((f) => within(abs, f)) || extra.some((f) => within(abs, f)) || files.some((f) => norm(f) === norm(abs));
}

/** Whether the read gate allows `abs` (for main's own readers). */
export { mayRead };

/** Install the read gate and the IPC (called once at startup). */
export function registerTrust(h: Host): void {
  host = h;
  setReadGate(allowed);
  ipcMain.handle('trust:state', () => state());
  /** Trust the folder main suggested for what was refused (never a path from the page). */
  ipcMain.handle('trust:trustSuggested', (e) => {
    const s = suggestion();
    if (!s) return state();
    add(s);
    return changed(e.sender);
  });
  /** Choose a folder to trust. */
  ipcMain.handle('trust:choose', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const s = suggestion();
    const options: Electron.OpenDialogOptions = {
      title: 'Trust a folder',
      buttonLabel: 'Trust Folder',
      properties: ['openDirectory'],
      ...(s ? { defaultPath: s } : {}),
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const chosen = result.canceled ? undefined : result.filePaths[0];
    if (!chosen) return state();
    add(chosen);
    return changed(e.sender);
  });
  /** Stop trusting a folder or a single file. */
  ipcMain.handle('trust:remove', (e, path: unknown) => {
    if (typeof path !== 'string') return state();
    const before = folders.length + files.length;
    folders = folders.filter((f) => norm(f) !== norm(path));
    files = files.filter((f) => norm(f) !== norm(path));
    return folders.length + files.length === before ? state() : changed(e.sender);
  });
  /**
   * A file dropped on the window (the preload passes the path of a real dropped file, which a deck
   * cannot make). Synchronous, so the file is trusted before the page uses it.
   */
  ipcMain.on('trust:dropped', (e, path: unknown) => {
    if (typeof path === 'string' && path) grantFile(path);
    e.returnValue = true;
  });
}

/** A deck opened or closed: what was refused belonged to the last one. */
export function resetTrustNotices(): void {
  blocked.clear();
}
