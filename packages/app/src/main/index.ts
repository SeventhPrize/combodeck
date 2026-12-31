import './hardening.ts';
import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, type WebContents } from 'electron';
import { spawn } from 'node:child_process';
import { BUNDLE_EXTENSION, DECK_FILE, parseBundle, type Deck } from '@combodeck/core';
import { deckHome, isPortablePath, packBundle, PORTABLE_EXTENSION, pruneSnapshots, readBundleFiles, resolveLiveSource } from '@combodeck/core/node';
import { existsSync, renameSync, rmdirSync, rmSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { OpenBundle, type FileList } from './deckFiles.ts';
import { exportJobFromEnv, runExportJob } from './batch.ts';
import { renderCut, renderPdf, renderPngs, type ImageOptions } from './exportPdf.ts';
import { LiveFileWatcher } from './liveFile.ts';
import { copyBundleMedia, getDeckDir, handleProtocol, liveUrls, registerClipboardIpc, writeClipboardPng, registerPictureIpc, registerScheme, setDeckDir } from './pictures.ts';
import { registerThemeIpc } from './theme.ts';
import { mayRead, registerTrust, resetTrustNotices } from './trust.ts';
import { closePortable, openElsewhere, openPortable, openPortableFile, portableWritten } from './portableDeck.ts';
import { currentCitations, registerProjectIpc } from './project.ts';

function citationsJson(): string | undefined {
  const c = currentCitations();
  return c ? JSON.stringify(c) : undefined;
}
import { fullMathKeys, latexUrls, registerLatexIpc } from './latex.ts';
import { startApi, type RunningApi } from './api.ts';
import { aiRunning, registerAiIpc, stopAi } from './ai.ts';
import { aiFolder, registerHistoryIpc } from './history.ts';
import { addRecent, listRecent } from './recent.ts';
import { limitDiskCache, scheduleHousekeeping } from './housekeeping.ts';
import { registerTableIpc } from './liveTables.ts';
import { claimPracticeDir, handleGuideProtocol, isPracticeFile, openGuidePage, openPractice, PRACTICE_DIR, practiceFile } from './guides.ts';

// A run with its own state folder (tests, probes, a second profile) also keeps Chromium's storage
// there, so window-layout and recent-color preferences (localStorage) never leak into the user's own.
if (process.env['COMBODECK_STATE_DIR']) app.setPath('userData', join(process.env['COMBODECK_STATE_DIR'], 'electron'));
else {
  // The data folder is named for the product, ComboDeck (decision 0052). Builds before 1.0 named it
  // for the package, `@combodeck/app`: move that folder over once, so settings, recent decks, AI
  // consents and Trusted Folders carry on.
  const old = join(app.getPath('appData'), '@combodeck', 'app');
  const data = app.getPath('userData');
  if (!existsSync(data) && existsSync(old)) {
    try {
      renameSync(old, data);
    } catch {
      // Another copy of the app holds files in it: use the old folder this time and move it later.
      app.setPath('userData', old);
    }
    try {
      rmdirSync(dirname(old));
    } catch {
      // Not empty: leave it.
    }
  }
}

// Windows groups windows, Start's recent list and opened files by this id. Without it they belong to
// "electron.exe" and show Electron's icon. The launcher stamps the same id on its shortcuts and on
// .cdh files (scripts/windows/set-app-id.cjs, install-launcher.ps1), which carry the ComboDeck icon.
if (process.platform === 'win32') app.setAppUserModelId('ComboDeck.App');

registerScheme();
limitDiskCache();
// Trusted Folders (decision 0051): what a deck may read outside itself.
registerTrust({
  deckDir: () => getDeckDir(),
  deckKey: () => openPortableFile()?.file ?? getDeckDir(),
  owner: () => editor?.webContents,
  reread: () => LiveFileWatcher.rereadAll(),
});
registerPictureIpc();
registerClipboardIpc();
registerThemeIpc();
registerProjectIpc();
registerLatexIpc();
registerTableIpc();

/** Live-object file watching (SCOPE §6.9): one watcher, updates routed to the requesting window. */
const liveOwners = new Map<string, WebContents>();
const liveFiles = new LiveFileWatcher(
  (u) => {
    const wc = liveOwners.get(u.id);
    if (wc && !wc.isDestroyed()) wc.send('live:update', u);
  },
  (s) => {
    const wc = liveOwners.get(s.id);
    if (wc && !wc.isDestroyed()) wc.send('live:status', s);
  },
);
ipcMain.handle('live:watch', (e, id: string, path: string) => {
  liveOwners.set(id, e.sender);
  liveFiles.watch(id, path);
});
ipcMain.handle('live:unwatch', (_e, id: string) => {
  liveOwners.delete(id);
  liveFiles.unwatch(id);
});
ipcMain.handle('live:refresh', (_e, id: string) => liveFiles.refresh(id));

/**
 * The open deck bundle (one window for now). The renderer holds the document; main reads,
 * writes and watches the files and reports external edits back.
 */
let bundle: OpenBundle | undefined;

/** A deck on the command line: a bundle folder or a single-file deck (decision 0036). */
const DECK_ARG = /(\.combodeck[\\/]?|\.cdh)$/i;

/** Marks a process started by New: it opens an untitled deck, whatever the environment names. */
const BLANK_ARG = '--combodeck-blank';

/**
 * New (decision 0034) opens a second window with an untitled deck; Open does too, with its deck,
 * unless this window holds only an untouched new deck. The main process holds one deck
 * (its files, watchers and local API), so the new window is a second copy of the app.
 */
function spawnWindow(deck?: string, extraEnv: Record<string, string> = {}): void {
  const args = process.argv
    .slice(1)
    .filter((a) => !DECK_ARG.test(a) && !a.startsWith('--inspect') && !a.startsWith('--remote-debugging') && a !== BLANK_ARG);
  const env = { ...process.env };
  delete env['COMBODECK_DECK'];
  // Open (decision 0034, third round) hands its deck over by the environment: any folder works there.
  if (typeof deck === 'string') env['COMBODECK_DECK'] = resolve(deck);
  Object.assign(env, extraEnv);
  // An AppImage's files are mounted only while its first process runs: start the AppImage itself.
  // Only when this process runs from it: a deb or source copy may inherit another AppImage's variable.
  const appDir = process.env['APPDIR'];
  const fromAppImage = app.isPackaged && process.env['APPIMAGE'] && appDir && process.execPath.startsWith(appDir);
  const exe = fromAppImage ? (process.env['APPIMAGE'] as string) : process.execPath;
  const child = spawn(exe, typeof deck === 'string' ? args : [...args, BLANK_ARG], { cwd: process.cwd(), env, detached: true, stdio: 'ignore' });
  child.on('error', (e) => dialog.showErrorBox('ComboDeck', `ComboDeck could not open a new window: ${e.message}`));
  child.unref();
}
ipcMain.handle('app:newWindow', (_e, deck?: string) => spawnWindow(typeof deck === 'string' ? deck : undefined));

/**
 * Help ▾ (decision 0054): a guide's example slides open as a practice copy in a new window; its page
 * opens in the guide window.
 */
const openExample = (id: string): Promise<void> =>
  openPractice(id, (deck, dir) => spawnWindow(deck, { COMBODECK_PRACTICE: dir })).catch((e: unknown) => {
    dialog.showErrorBox('ComboDeck', `ComboDeck could not open the example slides: ${e instanceof Error ? e.message : String(e)}`);
  });
ipcMain.handle('help:openExample', (_e, id: string) => openExample(id));
ipcMain.handle('help:openGuide', (_e, id: string) => openGuidePage(id, (example) => void openExample(example)));
ipcMain.handle('help:practiceFile', () => practiceFile());

/** Show a file of the deck (relative to the deck folder, or absolute) selected in the file manager. */
ipcMain.handle('deck:showFile', (_e, path: string) => {
  if (!bundle || typeof path !== 'string' || path === '') return false;
  const abs = resolveLiveSource(bundle.dir, path);
  // Not a path outside the deck's reach (a network path would be opened to show it).
  if (!mayRead(abs)) return false;
  shell.showItemInFolder(abs);
  return true;
});

/** Open the deck's folder in the file manager; a single-file deck is shown selected in its folder. */
ipcMain.handle('deck:showFolder', async () => {
  if (!bundle) return false;
  const portable = openPortableFile();
  if (portable) {
    shell.showItemInFolder(portable.file);
    return true;
  }
  return (await shell.openPath(bundle.dir)) === '';
});

/**
 * A deck to open at startup: `COMBODECK_DECK`, or the first `*.combodeck` argument. Relative paths
 * resolve against the folder the command was typed in (pnpm's INIT_CWD), not packages/app.
 */
function initialDeckPath(): string | null {
  if (process.argv.includes(BLANK_ARG)) return null;
  const base = process.env['INIT_CWD'] ?? process.cwd();
  const fromEnv = process.env['COMBODECK_DECK'];
  if (fromEnv) return resolve(base, fromEnv);
  const arg = process.argv.slice(1).find((a) => DECK_ARG.test(a));
  return arg ? resolve(base, arg) : null;
}

/**
 * Remove snapshots the deck on disk no longer uses (decision 0018). Only on opening and closing a
 * deck, where undo cannot bring a deleted object back. Closing also removes renders of full-LaTeX
 * equations that changed (their keys depend on the project, which is still loaded then).
 */
async function pruneDeck(dir: string, closing: boolean): Promise<void> {
  try {
    const parsed = parseBundle(await readBundleFiles(dir));
    if (!parsed.ok) return;
    await pruneSnapshots(dir, parsed.deck, closing ? fullMathKeys(parsed.deck) : undefined);
  } catch (e) {
    console.warn(`Snapshot cleanup skipped: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Open the deck at `path`: a bundle folder, or a single-file deck (`.cdh`, decision 0044), which
 * is edited in a working copy (see portableDeck.ts). Null when the user chose not to open it.
 */
async function openBundle(owner: WebContents, path: string, fresh = false): Promise<{ dir: string; files: FileList; file: string | null; home: string } | null> {
  if (bundle) await pruneDeck(bundle.dir, true);
  await bundle?.close();
  bundle = undefined;
  setDeckDir(null);
  resetTrustNotices();
  let dir = resolve(path);
  let file: string | null = null;
  if (isPortablePath(path)) {
    const opened = await openPortable(path, BrowserWindow.fromWebContents(owner), (message) => owner.isDestroyed() || owner.send('deck:watchError', message), !SMOKE, fresh);
    if (!opened) return null;
    ({ dir, file } = opened);
  } else await closePortable();
  bundle = new OpenBundle(
    dir,
    (change) => {
      // A hand edit of the working copy is saved into the .cdh too.
      portableWritten();
      if (!owner.isDestroyed()) owner.send('deck:external', change);
    },
    (message) => {
      if (!owner.isDestroyed()) owner.send('deck:watchError', message);
    },
  );
  const files = await bundle.open();
  // Tidying old snapshots can wait until the window has the deck (v1 review: it read and checked the
  // whole deck again before answering).
  void pruneDeck(dir, false);
  setDeckDir(dir);
  await api?.update();
  // File ▾ › Open Recent; smoke runs open throwaway copies, which are not worth listing.
  // Nor are practice copies of example slides (decision 0054), which are deleted on quitting.
  if (!SMOKE && !isPracticeFile(file)) void addRecent(file ?? dir);
  return { dir, files, file, home: deckHome(dir) };
}

async function isEmptyOrMissing(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length === 0;
  } catch {
    return true;
  }
}

ipcMain.handle('deck:initialPath', () => initialDeckPath());
ipcMain.handle('deck:recent', () => listRecent());

/**
 * Unsaved changes: closing the window asks first, as PowerPoint does (decision 0043). The renderer
 * reports why the document differs from the files: a deck never saved, changes waiting with
 * AutoSave off, or a save that failed. `window:close` closes without asking again (after a save).
 */
type DirtyReason = 'untitled' | 'modified' | 'failed';
let dirty: { reason: DirtyReason; title: string } | null = null;
let closeConfirmed = false;
ipcMain.handle('window:setDirty', (_e, value: boolean, info?: { reason?: unknown; title?: unknown }) => {
  const reason = info?.reason === 'untitled' || info?.reason === 'failed' ? info.reason : 'modified';
  dirty = value ? { reason, title: typeof info?.title === 'string' ? info.title : '' } : null;
});

const CLOSE_DETAIL: Record<DirtyReason, string> = {
  untitled: "This deck has never been saved. If you don't save it, your work will be lost.",
  modified: 'AutoSave is off, so your latest changes are not saved yet.',
  failed: 'The last save failed, so your latest changes may not be on disk.',
};

/** Ask whether to save before closing: Save, Save As (a deck that has a place), Don't Save or Cancel. */
function askToSave(win: BrowserWindow, info: { reason: DirtyReason; title: string }): 'save' | 'saveAs' | 'dontSave' | 'cancel' {
  const answers = info.reason === 'untitled' ? (['save', 'dontSave', 'cancel'] as const) : (['save', 'saveAs', 'dontSave', 'cancel'] as const);
  const labels = { save: 'Save', saveAs: 'Save As', dontSave: "Don't Save", cancel: 'Cancel' };
  const choice = dialog.showMessageBoxSync(win, {
    type: 'warning',
    title: 'ComboDeck',
    buttons: answers.map((a) => labels[a]),
    defaultId: 0,
    cancelId: answers.length - 1,
    noLink: true,
    message: info.title ? `Do you want to save changes to "${info.title}"?` : 'Do you want to save changes to this deck?',
    detail: CLOSE_DETAIL[info.reason],
  });
  return answers[choice] ?? 'cancel';
}
// Close Window and Quit: close as the title bar does, so unsaved work asks first (a close started
// in the page itself would skip the question).
ipcMain.handle('window:requestClose', (e) => {
  BrowserWindow.fromWebContents(e.sender)?.close();
});
ipcMain.handle('window:close', (e) => {
  closeConfirmed = true;
  BrowserWindow.fromWebContents(e.sender)?.close();
});

ipcMain.handle('window:setFullScreen', (e, on: boolean) => {
  BrowserWindow.fromWebContents(e.sender)?.setFullScreen(on);
});

/**
 * Presenter view (M26): the audience sees the slides on a screen other than the window's.
 * COMBODECK_AUDIENCE=window puts the audience window on the same screen, unmaximised (tests).
 */
const AUDIENCE_SAME_SCREEN = process.env['COMBODECK_AUDIENCE'] === 'window';

function audienceDisplay(win: BrowserWindow | null): Electron.Display | null {
  const here = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== here.id) ?? null;
}

ipcMain.handle('window:audienceScreen', (e) => AUDIENCE_SAME_SCREEN || audienceDisplay(BrowserWindow.fromWebContents(e.sender)) !== null);

/**
 * Open: a single-file deck, or a bundle folder by its `deck.json` (one dialog cannot pick both files
 * and folders on Windows and Linux).
 */
ipcMain.handle('deck:chooseOpen', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const options = {
    title: 'Open deck',
    properties: ['openFile' as const],
    filters: [{ name: `ComboDeck decks (*${PORTABLE_EXTENSION}, or deck.json in a ${BUNDLE_EXTENSION} folder)`, extensions: [PORTABLE_EXTENSION.slice(1), 'json'] }],
  };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const path = result.canceled ? null : (result.filePaths[0] ?? null);
  if (!path) return null;
  return basename(path).toLowerCase() === DECK_FILE ? dirname(path) : path;
});

/**
 * Save As: where to save. A deck is saved as one `.cdh` file by default (decision 0044); `folder`
 * saves it as a bundle folder instead (for Git and scripts).
 */
ipcMain.handle('deck:chooseSaveAs', async (e, suggestedName: string, kind: 'file' | 'folder' = 'file') => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (kind === 'file') {
    const fileOptions = {
      title: 'Save deck as',
      defaultPath: `${suggestedName}${PORTABLE_EXTENSION}`,
      buttonLabel: 'Save',
      filters: [{ name: 'ComboDeck deck', extensions: [PORTABLE_EXTENSION.slice(1)] }],
      properties: ['showOverwriteConfirmation' as const],
    };
    const picked = win ? await dialog.showSaveDialog(win, fileOptions) : await dialog.showSaveDialog(fileOptions);
    if (picked.canceled || !picked.filePath) return null;
    return isPortablePath(picked.filePath) ? picked.filePath : `${picked.filePath}${PORTABLE_EXTENSION}`;
  }
  const options = {
    title: 'Save deck as',
    defaultPath: `${suggestedName}${BUNDLE_EXTENSION}`,
    buttonLabel: 'Save',
    properties: ['createDirectory' as const, 'showOverwriteConfirmation' as const],
  };
  const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  let dir = result.filePath;
  if (!dir.endsWith(BUNDLE_EXTENSION)) dir += BUNDLE_EXTENSION;
  if (await isEmptyOrMissing(dir)) return dir;
  const isBundle = await stat(join(dir, DECK_FILE)).then(
    () => true,
    () => false,
  );
  const box = { type: 'warning' as const, buttons: ['Cancel'], title: 'Save deck as' };
  if (!isBundle) {
    await dialog.showMessageBox({ ...box, message: `${basename(dir)} already exists and is not a ComboDeck deck.` });
    return null;
  }
  const answer = await dialog.showMessageBox({
    ...box,
    buttons: ['Cancel', 'Replace'],
    defaultId: 0,
    cancelId: 0,
    message: `Replace the deck ${basename(dir)}?`,
  });
  return answer.response === 1 ? dir : null;
});

ipcMain.handle('deck:open', (e, dir: string) => openBundle(e.sender, dir));

/** Save As: write a whole bundle into `dir` (replacing any slides there), then open it. */
ipcMain.handle('deck:create', async (e, dir: string, files: FileList, fromDir?: string) => {
  if (isPortablePath(dir)) {
    // A .cdh: build the bundle in a scratch folder, pack it into the file, then open the file.
    const target = resolve(dir);
    const elsewhere = await openElsewhere(target);
    if (elsewhere && openPortableFile()?.file !== target) throw new Error(`${basename(target)} is open ${elsewhere}. Close it there first, or save under another name.`);
    const stage = await mkdtemp(join(tmpdir(), 'combodeck-save-'));
    try {
      const folder = join(stage, `deck${BUNDLE_EXTENSION}`);
      if (fromDir) await copyBundleMedia(fromDir, folder);
      await new OpenBundle(folder, () => {}, () => {}).write(files, []);
      // Close the deck open now first (it may be this very file), then write the new one.
      if (bundle) await pruneDeck(bundle.dir, true);
      await bundle?.close();
      bundle = undefined;
      setDeckDir(null);
      await closePortable();
      await packBundle(folder, target);
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
    return openBundle(e.sender, target, true);
  }
  await bundle?.close();
  bundle = undefined;
  if (fromDir && resolve(fromDir) !== resolve(dir)) await copyBundleMedia(fromDir, dir);
  const existing = await readBundleFiles(dir);
  const keep = new Set(files.map(([p]) => p));
  const target = new OpenBundle(dir, () => {}, () => {});
  await target.write(files, [...existing.keys()].filter((p) => !keep.has(p)));
  return openBundle(e.sender, dir);
});

ipcMain.handle('deck:write', async (_e, dir: string, write: FileList, remove: string[]) => {
  if (!bundle || bundle.dir !== dir) throw new Error(`deck ${dir} is not open`);
  await bundle.write(write, remove);
  portableWritten();
});

/** Save a single-file copy of the open deck (decision 0036). Returns the path, or null if cancelled. */
ipcMain.handle('deck:exportPortable', async (e, suggestedName: string) => {
  if (!bundle) return null;
  const win = BrowserWindow.fromWebContents(e.sender);
  const options = { title: 'Save a Copy', defaultPath: `${suggestedName}${PORTABLE_EXTENSION}`, filters: [{ name: 'ComboDeck single-file deck', extensions: [PORTABLE_EXTENSION.slice(1)] }] };
  const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  await packBundle(bundle.dir, result.filePath);
  return result.filePath;
});

/** Export the deck to PDF. Without `path`, asks where to save. Returns the path, or null if cancelled. */
ipcMain.handle('deck:exportPdf', async (e, deckJson: string, suggestedName: string, path?: string, liveIds: string[] = [], themeJson?: string, slides?: string[], notes?: boolean, sheet?: string) => {
  let target = path ?? null;
  if (!target) {
    const win = BrowserWindow.fromWebContents(e.sender);
    const options = {
      title: 'Export PDF',
      defaultPath: `${suggestedName}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    target = result.filePath;
  }
  const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(JSON.parse(deckJson) as Deck)) };
  await writeFile(target, await renderPdf({ deck: deckJson, live, theme: themeJson, slides, citations: citationsJson(), notes, sheet }));
  return target;
});

/**
 * Copy a picture of slide objects (decision 0041): the first slide of the job (a copy holding only
 * the objects), cropped as `image.crops` says, onto the clipboard as a PNG.
 */
ipcMain.handle('clipboard:copyPicture', async (_e, deckJson: string, dpi: number, liveIds: string[] = [], themeJson?: string, image: ImageOptions & { slides?: string[] } = {}) => {
  const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(JSON.parse(deckJson) as Deck)) };
  const [png] = await renderPngs({ deck: deckJson, live, theme: themeJson, citations: citationsJson(), slides: image.slides, transparent: image.transparent }, dpi, { ...image, format: 'png' });
  if (!png) throw new Error('the picture could not be drawn');
  await writeClipboardPng(png);
});

/** Copy the vector outlines of slide objects (decision 0041): the cut drawing of the job's first slide as SVG text. */
ipcMain.handle('clipboard:cutSvg', async (_e, deckJson: string, slides: string[], liveIds: string[] = [], themeJson?: string) => {
  const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(JSON.parse(deckJson) as Deck)) };
  const [cut] = await renderCut({ deck: deckJson, live, theme: themeJson, slides, citations: citationsJson() }, { format: 'svg', hairline: false, fills: true });
  return cut ?? null;
});

/**
 * Export slides or parts of them as images (decision 0034) at `dpi`. Without `image.names`, every
 * visible slide as `<name>-NN.png`. One image asks for a file, several for a folder, unless `dir`
 * (a folder) is given. Returns the files written, or null if cancelled.
 */
ipcMain.handle(
  'deck:exportPng',
  async (e, deckJson: string, name: string, dpi: number, dir?: string, liveIds: string[] = [], themeJson?: string, image: ImageOptions & { slides?: string[]; names?: string[] } = {}) => {
    const ext = image.format === 'jpeg' ? 'jpg' : 'png';
    const safe = (n: string) => n.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'slide';
    const single = image.names?.length === 1;
    let target = dir ?? null;
    let file: string | null = null;
    if (!target) {
      const win = BrowserWindow.fromWebContents(e.sender);
      if (single) {
        const o: Electron.SaveDialogOptions = { title: 'Export Image', defaultPath: `${safe(image.names![0]!)}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] };
        const r = win ? await dialog.showSaveDialog(win, o) : await dialog.showSaveDialog(o);
        if (r.canceled || !r.filePath) return null;
        file = r.filePath;
      } else {
        const o: Electron.OpenDialogOptions = { title: 'Export Images — choose a folder', properties: ['openDirectory', 'createDirectory'] };
        const r = win ? await dialog.showOpenDialog(win, o) : await dialog.showOpenDialog(o);
        if (r.canceled || !r.filePaths[0]) return null;
        target = r.filePaths[0];
      }
    }
    const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(JSON.parse(deckJson) as Deck)) };
    const images = await renderPngs({ deck: deckJson, live, theme: themeJson, citations: citationsJson(), slides: image.slides }, dpi, image);
    const digits = Math.max(2, String(images.length).length);
    const files: string[] = [];
    for (const [i, bytes] of images.entries()) {
      const out = file ?? join(target!, `${safe(image.names?.[i] ?? `${name}-${String(i + 1).padStart(digits, '0')}`)}.${ext}`);
      await writeFile(out, bytes);
      files.push(out);
    }
    return files;
  },
);

/**
 * Laser-cut files (decision 0028): one slide goes to a file the user picks, several into a folder
 * (`<name>-<slide id>.svg`). Returns the files and what each slide left out, or null if cancelled.
 */
ipcMain.handle(
  'deck:exportCut',
  async (e, deckJson: string, name: string, options: { format: 'svg' | 'dxf'; hairline: boolean; fills: boolean }, slides: string[], target?: string, liveIds: string[] = [], themeJson?: string) => {
    const ext = options.format;
    const safe = name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'slide';
    let path = target ?? null;
    if (!path) {
      const win = BrowserWindow.fromWebContents(e.sender);
      if (slides.length === 1) {
        const o: Electron.SaveDialogOptions = { title: 'Export Vector File', defaultPath: `${safe}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] };
        const r = win ? await dialog.showSaveDialog(win, o) : await dialog.showSaveDialog(o);
        if (r.canceled || !r.filePath) return null;
        path = r.filePath;
      } else {
        const o: Electron.OpenDialogOptions = { title: 'Export Vector Files — choose a folder', properties: ['openDirectory', 'createDirectory'] };
        const r = win ? await dialog.showOpenDialog(win, o) : await dialog.showOpenDialog(o);
        if (r.canceled || !r.filePaths[0]) return null;
        path = r.filePaths[0];
      }
    }
    const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(JSON.parse(deckJson) as Deck)) };
    const cuts = await renderCut({ deck: deckJson, live, theme: themeJson, slides, citations: citationsJson() }, options);
    const files: string[] = [];
    const skipped: string[] = [];
    for (const c of cuts) {
      const file = slides.length === 1 ? path : join(path, `${safe}-${c.slide}.${ext}`);
      await writeFile(file, c.text);
      files.push(file);
      skipped.push(...c.skipped.map((s) => (slides.length === 1 ? s : `${s} (slide ${c.slide})`)));
    }
    return { files, skipped };
  },
);

ipcMain.handle('deck:close', async () => {
  if (bundle) await pruneDeck(bundle.dir, true);
  await bundle?.close();
  bundle = undefined;
  await closePortable();
  setDeckDir(null);
  resetTrustNotices();
  await api?.update();
});

/** The local API (decision 0017), served for the editor window. */
let api: RunningApi | null = null;
let editor: BrowserWindow | null = null;

/**
 * Start the local API. It follows the deck's AI features (decision 0050 §4); `COMBODECK_API=1`
 * starts it at launch, with its discovery file, for tests and scripts.
 */
const API_AT_LAUNCH = process.env['COMBODECK_API'] === '1';

async function startLocalApi(discovery: boolean): Promise<void> {
  if (api) {
    await api.setDiscovery(discovery || API_AT_LAUNCH);
    return;
  }
  try {
    api = await startApi({
      owner: () => (editor && !editor.isDestroyed() ? editor.webContents : undefined),
      deckDir: () => bundle?.dir ?? null,
      deckFile: () => openPortableFile()?.file ?? null,
      png: async (job) => {
        const deck = JSON.parse(job.deck) as Deck;
        const live = { ...(await liveUrls(job.liveIds)), ...(await latexUrls(deck)) };
        const c = job.crop;
        const crops = c ? [{ minX: c.x, minY: c.y, maxX: c.x + c.width, maxY: c.y + c.height }] : undefined;
        const [png] = await renderPngs({ deck: job.deck, live, theme: job.theme, slides: [job.slide], citations: citationsJson() }, job.dpi, { crops });
        if (!png) throw new Error(`slide ${job.slide} did not render`);
        return png;
      },
    }, { discovery: discovery || API_AT_LAUNCH });
  } catch (e) {
    console.error(`ComboDeck: local API not started: ${String(e)}`);
  }
}

async function stopLocalApi(): Promise<void> {
  if (API_AT_LAUNCH) return;
  const running = api;
  api = null;
  await running?.close();
}

/** AI features on or off for the open deck (decision 0050 §4): the local API and the assistant follow. */
// While they are on, any AI assistant on this computer may connect: the discovery file is written.
ipcMain.handle('ai:setEnabled', async (_e, on: boolean) => {
  // A practice copy lives in a temporary folder that goes when the window closes (decision 0054).
  if (on && isPracticeFile(openPortableFile()?.file)) throw new Error('Save this practice copy with Save As before you turn on AI features.');
  if (on) await startLocalApi(true);
  else {
    stopAi();
    await stopLocalApi();
  }
});

const openDeckPaths = () => (bundle ? { dir: bundle.dir, file: openPortableFile()?.file ?? null } : null);
registerHistoryIpc(openDeckPaths);
registerAiIpc({
  owner: () => (editor && !editor.isDestroyed() ? editor.webContents : undefined),
  api: () => (api ? { port: api.port, token: api.token } : null),
  folder: () => {
    const p = openDeckPaths();
    return p ? aiFolder(p) : null;
  },
});
ipcMain.handle('ai:folder', () => {
  const p = openDeckPaths();
  return p ? aiFolder(p) : null;
});

/**
 * Smoke mode (used by `pnpm smoke` and CI): open the window, optionally save a
 * screenshot, print a marker line and quit.
 */
const SMOKE = process.env['COMBODECK_SMOKE'] === '1';
const SMOKE_SCREENSHOT = process.env['COMBODECK_SMOKE_SCREENSHOT'];

/** M0 spikes: COMBODECK_SPIKE=s1|s2 opens a spike page; COMBODECK_SPIKE_OUT=<dir> also runs it. */
const SPIKE = process.env['COMBODECK_SPIKE'];
const SPIKE_OUT = process.env['COMBODECK_SPIKE_OUT'];

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'ComboDeck',
    icon: join(app.getAppPath(), 'resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#e7e7e7',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.on('close', (e) => {
    // A running AI assistant stops with the window (decision 0050 §5): say so first.
    if (aiRunning() && !closeConfirmed && !SMOKE) {
      const stop = dialog.showMessageBoxSync(win, {
        type: 'warning',
        title: 'ComboDeck',
        buttons: ['Close', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        message: 'An AI assistant is running in the Terminal tab.',
        detail: 'Closing the window stops the AI assistant.',
      });
      if (stop === 1) {
        e.preventDefault();
        return;
      }
    }
    if (!dirty || closeConfirmed || SMOKE) return;
    const choice = askToSave(win, dirty);
    if (choice === 'dontSave') return;
    e.preventDefault();
    if (choice === 'save') win.webContents.send('app:saveAndClose');
    else if (choice === 'saveAs') win.webContents.send('app:saveAsAndClose');
  });

  win.on('closed', () => stopAi());

  // No menu bar (decision 0034): every command is on the ribbon, in the header or on a key.
  win.setMenuBarVisibility(false);
  // The spell checker knows the app's own name (adding a word that is already there does nothing).
  win.webContents.session.addWordToSpellCheckerDictionary('ComboDeck');
  // Right-clicking text being typed (a text box, a panel field) gives the usual text menu, with
  // spelling suggestions; the canvas draws its own menu for objects (decision 0041).
  win.webContents.on('context-menu', (_e, params) => {
    if (!params.isEditable) return;
    const items: Electron.MenuItemConstructorOptions[] = params.dictionarySuggestions.map((word) => ({ label: word, click: () => win.webContents.replaceMisspelling(word) }));
    if (params.misspelledWord) {
      if (!items.length) items.push({ label: 'No spelling suggestions', enabled: false });
      items.push({ label: 'Add to Dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) }, { type: 'separator' });
    }
    const f = params.editFlags;
    items.push(
      { label: 'Cut', role: 'cut', enabled: f.canCut },
      { label: 'Copy', role: 'copy', enabled: f.canCopy },
      { label: 'Paste', role: 'paste', enabled: f.canPaste },
      { label: 'Paste as Plain Text', role: 'pasteAndMatchStyle', enabled: f.canPaste },
      { type: 'separator' },
      { label: 'Select All', role: 'selectAll', enabled: f.canSelectAll },
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
    });
  }

  if (SMOKE) win.once('ready-to-show', () => win.showInactive());
  else {
    // Show the window at once, not at the page's first paint: its background is the loading page's
    // (decision 0047), so the user sees the app react as soon as it starts. Open maximized, as
    // PowerPoint does; COMBODECK_WINDOW=normal keeps the set size (end-to-end tests).
    if (process.env['COMBODECK_WINDOW'] !== 'normal') win.maximize();
    win.show();
  }

  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === 'combodeck-audience' && (url === '' || url === 'about:blank')) {
      // Presenter view's audience window (M26): drawn by this window's renderer, on the other screen.
      const d = audienceDisplay(win);
      const bounds = d && !AUDIENCE_SAME_SCREEN ? d.bounds : { x: 40, y: 40, width: 960, height: 540 };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { ...bounds, title: 'ComboDeck audience', backgroundColor: '#000000', autoHideMenuBar: true, frame: AUDIENCE_SAME_SCREEN, fullscreen: !AUDIENCE_SAME_SCREEN && d !== null },
      };
    }
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  const query: Record<string, string> = SPIKE ? { spike: SPIKE } : {};
  // The loading page names the deck being opened (decision 0047).
  const opening = initialDeckPath();
  if (opening) query['deck'] = basename(opening);
  if (!app.isPackaged && devUrl) void win.loadURL(`${devUrl}?${new URLSearchParams(query).toString()}`);
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { query });

  if (SPIKE && SPIKE_OUT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void import('./spikes.ts').then(({ runSpike }) => runSpike(win, SPIKE, SPIKE_OUT, liveFiles));
      }, 1000);
    });
  }

  if (SMOKE) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => void finishSmoke(win), 1500);
    });
    win.webContents.once('did-fail-load', (_event, code, description) => {
      console.error(`COMBODECK_SMOKE_FAIL load ${code} ${description}`);
      app.exit(1);
    });
  }

  return win;
}

/** Every equation on screen has rendered (none still shows its TeX source as a placeholder). */
const MATH_STATE = `(() => {
  const all = document.querySelectorAll('.cd-math, .math-node');
  const pending = [...all].filter((el) => el.classList.contains('pending') || el.getAttribute('data-rendered') === 'false');
  return { math: all.length, pending: pending.map((el) => el.getAttribute('data-latex')) };
})()`;

async function finishSmoke(win: BrowserWindow): Promise<void> {
  try {
    // The app's script loads after the page (decision 0047), and in `pnpm dev` as many separate
    // modules. The loading page goes away once startup has opened the deck: wait for that (up to
    // 30 s) rather than for a fixed time.
    for (let i = 0; i < 150 && (await win.webContents.executeJavaScript('document.getElementById("splash") !== null')); i++) {
      await new Promise((r) => setTimeout(r, 200));
    }
    const title = (await win.webContents.executeJavaScript('document.title')) as string;
    const slides = (await win.webContents.executeJavaScript('document.querySelectorAll("[data-testid=slide-canvas]").length')) as number;
    // Equations render asynchronously (font data loads on demand): give them a moment.
    let math = (await win.webContents.executeJavaScript(MATH_STATE)) as { math: number; pending: string[] };
    for (let i = 0; i < 50 && math.pending.length; i++) {
      await new Promise((r) => setTimeout(r, 200));
      math = (await win.webContents.executeJavaScript(MATH_STATE)) as typeof math;
    }
    if (SMOKE_SCREENSHOT) {
      const image = await win.webContents.capturePage();
      await writeFile(SMOKE_SCREENSHOT, image.toPNG());
    }
    if (math.pending.length) {
      console.error(`COMBODECK_SMOKE_FAIL math did not render: ${math.pending.join(' | ')}`);
      app.exit(1);
      return;
    }
    console.log(`COMBODECK_SMOKE_OK title=${String(title)} slides=${String(slides)} math=${math.math}`);
    app.exit(slides === 1 ? 0 : 1);
  } catch (error) {
    console.error('COMBODECK_SMOKE_FAIL', error);
    app.exit(1);
  }
}

/** CLI export (`combodeck export` / `render`): no editor window. */
const EXPORT_JOB = exportJobFromEnv();

void app.whenReady().then(async () => {
  handleProtocol();
  handleGuideProtocol();
  if (EXPORT_JOB) {
    app.exit(await runExportJob(EXPORT_JOB));
    return;
  }
  Menu.setApplicationMenu(null);
  await claimPracticeDir();
  editor = createWindow();
  scheduleHousekeeping();
  if (API_AT_LAUNCH) await startLocalApi(true);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) editor = createWindow();
  });
});

// Quitting closes the deck: tidy its snapshots first (at most 3 s).
let tidied = false;
app.on('before-quit', (e) => {
  if (tidied || !bundle || EXPORT_JOB) return;
  tidied = true;
  e.preventDefault();
  // A single-file deck is packed last, after the tidy (decision 0036).
  const done = pruneDeck(bundle.dir, true).then(closePortable);
  void Promise.race([done, new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
});

// A practice copy's folder goes with its window (decision 0054), after the deck was packed and
// closed above.
app.on('will-quit', () => {
  if (!PRACTICE_DIR) return;
  try {
    rmSync(PRACTICE_DIR, { recursive: true, force: true });
  } catch {
    // In use: housekeeping removes it later.
  }
});

app.on('window-all-closed', () => {
  // During a CLI export the render windows come and go; the job decides when to exit.
  if (process.platform !== 'darwin' && !EXPORT_JOB) app.quit();
});
