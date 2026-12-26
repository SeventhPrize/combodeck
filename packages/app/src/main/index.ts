import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, type WebContents } from 'electron';
import { spawn } from 'node:child_process';
import { BUNDLE_EXTENSION, DECK_FILE, parseBundle, type Deck } from '@combodeck/core';
import { isPortablePath, packBundle, PORTABLE_EXTENSION, pruneSnapshots, readBundleFiles, unpackBundle } from '@combodeck/core/node';
import { createHash } from 'node:crypto';
import { readdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { OpenBundle, type FileList } from './deckFiles.ts';
import { exportJobFromEnv, runExportJob } from './batch.ts';
import { renderCut, renderPdf, renderPngs, type ImageOptions } from './exportPdf.ts';
import { LiveFileWatcher } from './liveFile.ts';
import { copyBundleMedia, handleProtocol, liveUrls, registerClipboardIpc, registerPictureIpc, registerScheme, setDeckDir } from './pictures.ts';
import { registerThemeIpc } from './theme.ts';
import { currentCitations, registerProjectIpc } from './project.ts';

function citationsJson(): string | undefined {
  const c = currentCitations();
  return c ? JSON.stringify(c) : undefined;
}
import { fullMathKeys, latexUrls, registerLatexIpc } from './latex.ts';
import { startApi, type RunningApi } from './api.ts';
import { registerTableIpc } from './liveTables.ts';
import { registerScriptIpc } from './liveScripts.ts';

// A run with its own state folder (tests, probes, a second profile) also keeps Chromium's storage
// there, so window-layout and recent-color preferences (localStorage) never leak into the user's own.
if (process.env['COMBODECK_STATE_DIR']) app.setPath('userData', join(process.env['COMBODECK_STATE_DIR'], 'electron'));

registerScheme();
registerPictureIpc();
registerClipboardIpc();
registerThemeIpc();
registerProjectIpc();
registerLatexIpc();
registerTableIpc();
registerScriptIpc();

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
ipcMain.handle('app:newWindow', (_e, deck?: string) => {
  const args = process.argv
    .slice(1)
    .filter((a) => !DECK_ARG.test(a) && !a.startsWith('--inspect') && !a.startsWith('--remote-debugging') && a !== BLANK_ARG);
  const env = { ...process.env };
  delete env['COMBODECK_DECK'];
  // Open (decision 0034, third round) hands its deck over by the environment: any folder works there.
  if (typeof deck === 'string') env['COMBODECK_DECK'] = resolve(deck);
  spawn(process.execPath, typeof deck === 'string' ? args : [...args, BLANK_ARG], { cwd: process.cwd(), env, detached: true, stdio: 'ignore' }).unref();
});

/** Show a file of the deck (relative to the deck folder, or absolute) selected in the file manager. */
ipcMain.handle('deck:showFile', (_e, path: string) => {
  if (!bundle || typeof path !== 'string' || path === '') return false;
  shell.showItemInFolder(resolve(bundle.dir, path));
  return true;
});

/** Open the deck's folder in the file manager. */
ipcMain.handle('deck:showFolder', async () => {
  if (!bundle) return false;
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
 * A single-file deck (decision 0036) being edited: it is unpacked into a working folder under the
 * app's data folder, edited there like any bundle, and packed back after every write and on close.
 */
let portable: { file: string; dir: string } | null = null;
let packTimer: ReturnType<typeof setTimeout> | null = null;

async function packNow(): Promise<void> {
  if (packTimer) clearTimeout(packTimer);
  packTimer = null;
  if (!portable) return;
  try {
    await packBundle(portable.dir, portable.file);
  } catch (e) {
    console.error(`ComboDeck: could not save ${portable.file}: ${String(e)}`);
  }
}

function packSoon(): void {
  if (!portable) return;
  if (packTimer) clearTimeout(packTimer);
  packTimer = setTimeout(() => void packNow(), 800);
}

/** The folder to edit for `path`: the bundle itself, or a single-file deck's working folder. */
async function workingDir(path: string): Promise<string> {
  await packNow();
  portable = null;
  if (!isPortablePath(path)) return path;
  const file = resolve(path);
  const key = createHash('sha256').update(file.toLowerCase()).digest('hex').slice(0, 12);
  const name = basename(file).slice(0, -PORTABLE_EXTENSION.length) || 'deck';
  const dir = join(app.getPath('userData'), 'portable', key, `${name}${BUNDLE_EXTENSION}`);
  await unpackBundle(file, dir);
  portable = { file, dir };
  return dir;
}

async function openBundle(owner: WebContents, path: string): Promise<{ dir: string; files: FileList }> {
  if (bundle) await pruneDeck(bundle.dir, true);
  await bundle?.close();
  const dir = await workingDir(path);
  bundle = new OpenBundle(
    dir,
    (change) => {
      if (!owner.isDestroyed()) owner.send('deck:external', change);
    },
    (message) => {
      if (!owner.isDestroyed()) owner.send('deck:watchError', message);
    },
  );
  const files = await bundle.open();
  await pruneDeck(dir, false);
  setDeckDir(dir);
  await api?.update();
  return { dir, files };
}

async function isEmptyOrMissing(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length === 0;
  } catch {
    return true;
  }
}

ipcMain.handle('deck:initialPath', () => initialDeckPath());

/**
 * Unsaved changes (AutoSave off): closing the window asks first. The renderer reports whether the
 * document differs from the files; `window:close` closes without asking again (after a save).
 */
let dirty = false;
let closeConfirmed = false;
ipcMain.handle('window:setDirty', (_e, value: boolean) => {
  dirty = value;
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

ipcMain.handle('deck:chooseSaveAs', async (e, suggestedName: string) => {
  const win = BrowserWindow.fromWebContents(e.sender);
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
  packSoon();
});

/** Save a single-file copy of the open deck (decision 0036). Returns the path, or null if cancelled. */
ipcMain.handle('deck:exportPortable', async (e, suggestedName: string) => {
  if (!bundle) return null;
  const win = BrowserWindow.fromWebContents(e.sender);
  const options = { title: 'Save a Portable Copy', defaultPath: `${suggestedName}${PORTABLE_EXTENSION}`, filters: [{ name: 'ComboDeck single-file deck', extensions: [PORTABLE_EXTENSION.slice(1)] }] };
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
  await packNow();
  portable = null;
  setDeckDir(null);
  await api?.update();
});

/** The local API (decision 0017), served for the editor window. */
let api: RunningApi | null = null;
let editor: BrowserWindow | null = null;

async function startLocalApi(): Promise<void> {
  try {
    api = await startApi({
      owner: () => (editor && !editor.isDestroyed() ? editor.webContents : undefined),
      deckDir: () => bundle?.dir ?? null,
      png: async (job) => {
        const deck = JSON.parse(job.deck) as Deck;
        const live = { ...(await liveUrls(job.liveIds)), ...(await latexUrls(deck)) };
        const [png] = await renderPngs({ deck: job.deck, live, theme: job.theme, slides: [job.slide], citations: citationsJson() }, job.dpi);
        if (!png) throw new Error(`slide ${job.slide} did not render`);
        return png;
      },
    });
  } catch (e) {
    console.error(`ComboDeck: local API not started: ${String(e)}`);
  }
}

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
    backgroundColor: '#e6e7ea',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.on('close', (e) => {
    if (!dirty || closeConfirmed || SMOKE) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Save', "Don't Save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      message: 'Save changes to this deck?',
      detail: 'AutoSave is off, so your latest changes are not saved yet.',
    });
    if (choice === 1) return;
    e.preventDefault();
    if (choice === 0) win.webContents.send('app:saveAndClose');
  });

  // No menu bar (decision 0034): every command is on the ribbon, in the header or on a key.
  win.setMenuBarVisibility(false);
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
    });
  }

  win.once('ready-to-show', () => {
    if (SMOKE) win.showInactive();
    else win.show();
  });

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
  if (!app.isPackaged && devUrl) void win.loadURL(SPIKE ? `${devUrl}?spike=${SPIKE}` : devUrl);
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
    const title = await win.webContents.executeJavaScript('document.title');
    const slides = await win.webContents.executeJavaScript(
      'document.querySelectorAll("[data-testid=slide-canvas]").length',
    );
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
  if (EXPORT_JOB) {
    app.exit(await runExportJob(EXPORT_JOB));
    return;
  }
  Menu.setApplicationMenu(null);
  editor = createWindow();
  await startLocalApi();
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
  const done = pruneDeck(bundle.dir, true).then(packNow);
  void Promise.race([done, new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
});

app.on('window-all-closed', () => {
  // During a CLI export the render windows come and go; the job decides when to exit.
  if (process.platform !== 'darwin' && !EXPORT_JOB) app.quit();
});
