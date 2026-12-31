/**
 * Trusted Folders (v1 security review, decision 0051). A deck may always read its own files; a file
 * outside it (a live picture, table or value, its theme, its project file and what that names) is
 * read only when it lies in a folder the user trusted, on this computer. So a deck from someone else
 * cannot copy the user's files into itself, to leave with the deck when it is sent back.
 *
 * The list lives in the app's data folder (`trusted-folders.json`), never in a deck. It starts empty.
 * A file the user picks in ComboDeck (an Insert dialog, a theme file, a file dropped on a slide) is
 * trusted by itself, for the deck it was picked for, so the user's own choices never need a folder
 * and another deck cannot read it by guessing its path.
 * When a deck asks for a file outside, the file is not read (its last copy in the deck shows) and the
 * window is told, so it can offer to trust the folder that holds what the deck needs.
 */
import { deckHome, mayRead, setReadGate } from '@combodeck/core/node';
import { app, BrowserWindow, dialog, ipcMain, type WebContents } from 'electron';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, parse, resolve, sep } from 'node:path';

const file = () => join(app.getPath('userData'), 'trusted-folders.json');
const norm = (p: string) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));

let folders: string[] = [];
/** Single files the user chose in ComboDeck, each for the deck it was chosen in (see `Host.deckKey`). */
let files: { path: string; deck: string }[] = [];
/** Files picked while no deck was open (not saved). */
const deckless: string[] = [];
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
    // Files trusted for every deck, as builds before the second review saved them, are dropped:
    // a file belongs to one deck now, and is trusted again when the user picks it there.
    files = Array.isArray(data.files)
      ? data.files.flatMap((f: unknown) => {
          const o = f as { path?: unknown; deck?: unknown } | null;
          return o && typeof o.path === 'string' && typeof o.deck === 'string' ? [{ path: resolve(o.path), deck: resolve(o.deck) }] : [];
        })
      : [];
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
  /** What identifies the open deck: its `.cdh` file, or its folder. */
  deckKey(): string | null;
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

/** System and program folders, never offered (the user may still choose them). */
function systemFolders(): string[] {
  if (process.platform === 'win32') {
    const env = process.env;
    return [env['SystemRoot'], env['ProgramFiles'], env['ProgramFiles(x86)'], env['ProgramData'], env['APPDATA'], env['LOCALAPPDATA']].filter((f): f is string => Boolean(f));
  }
  return ['/etc', '/proc', '/sys', '/dev', '/usr', '/var', '/boot', '/root', '/bin', '/sbin', '/lib', '/lib64', '/opt', '/snap', '/srv'];
}

/**
 * The folder to offer for the files refused: the smallest folder holding all of them. None (the
 * user chooses a folder) when that is too broad or too private to trust with one click (v1 review,
 * second round): a drive or filesystem root, the home folder, above it or directly in it (Documents,
 * Downloads), a hidden folder (`.ssh`, `.aws`) or one inside one, or any refused file that is hidden
 * or inside a hidden folder, a network folder, or a system or program folder.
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
  const { root } = parse(common);
  if (root === common || within(home, common) || norm(dirname(common)) === norm(home)) return null;
  if (/^[\\/][\\/]/.test(common)) return null; // \\server\share
  // Hidden: the folder, or any refused file or folder on the way to it (trusting their parent
  // would let in `.ssh` or `.env` too).
  const hidden = (p: string) => resolve(p).slice(parse(resolve(p)).root.length).split(/[\\/]/).some((part) => part.startsWith('.'));
  if (hidden(common) || paths.some(hidden)) return null;
  // The temporary folder (inside AppData on Windows) holds decks opened from mail and archives.
  const temp = resolve(tmpdir());
  if (norm(common) === norm(temp)) return null;
  if (!within(common, temp) && systemFolders().some((f) => within(common, f))) return null;
  return common;
}

export interface TrustState {
  folders: string[];
  /** Single files the user chose. */
  files: string[];
  blocked: string[];
  suggestion: string | null;
}

/** The open deck's key, normalised, or null without a deck. */
function deckKey(): string | null {
  const k = host?.deckKey();
  return k ? norm(k) : null;
}

/** The files trusted for the open deck. */
function deckFiles(): string[] {
  const k = deckKey();
  return k ? files.filter((f) => norm(f.deck) === k).map((f) => f.path) : [];
}

function state(): TrustState {
  load();
  return { folders: [...folders], files: deckFiles(), blocked: [...blocked], suggestion: suggestion() };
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
  const deck = host?.deckKey();
  if (allowedQuietly(f)) return;
  // Without a deck (one not yet saved) the file is trusted until the app closes, not saved.
  if (!deck) {
    deckless.push(f);
    return;
  }
  files.push({ path: f, deck: resolve(deck) });
  void save();
}

/**
 * Whether the open deck's own folder (a `.cdh`'s folder, not its working copy) is inside a trusted
 * folder: the user vouched for the decks there, so they may use what can read any file (LuaLaTeX).
 */
export function deckFolderTrusted(): boolean {
  load();
  const dir = host?.deckDir();
  if (!dir) return false;
  const home = deckHome(dir);
  return folders.some((f) => within(home, f)) || extra.some((f) => within(home, f));
}

/** `allowed` without recording a refusal. */
function allowedQuietly(abs: string): boolean {
  const dir = host?.deckDir();
  if (dir && within(abs, dir)) return true;
  if (folders.some((f) => within(abs, f)) || extra.some((f) => within(abs, f))) return true;
  const k = deckKey();
  if (k === null) return deckless.some((f) => norm(f) === norm(abs));
  return files.some((f) => norm(f.deck) === k && norm(f.path) === norm(abs));
}

/** Whether the read gate allows `abs` (for main's own readers). */
export { mayRead };

/** Install the read gate and the IPC (called once at startup). */
export function registerTrust(h: Host): void {
  host = h;
  setReadGate(allowed);
  ipcMain.handle('trust:state', () => state());
  /**
   * Trust the folder main suggested for what was refused. The page names the folder it showed, and
   * main trusts it only if that is still its own suggestion: never a path the page made up, and
   * never a folder that grew after the user read the bar.
   */
  ipcMain.handle('trust:trustSuggested', (e, shown: unknown) => {
    const s = suggestion();
    if (!s || typeof shown !== 'string' || norm(shown) !== norm(s)) return state();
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
    const k = deckKey();
    folders = folders.filter((f) => norm(f) !== norm(path));
    files = files.filter((f) => !(norm(f.path) === norm(path) && norm(f.deck) === k));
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
