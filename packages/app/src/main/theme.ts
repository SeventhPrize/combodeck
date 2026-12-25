/**
 * The deck's theme file (decision 0011): read it, keep the bundle's copy current, and follow the
 * file so edits made elsewhere (another deck, a text editor, a script) show at once.
 */
import { DEFAULT_THEME, parseTheme } from '@combodeck/core';
import { loadTheme, resolveLiveSource, writeFileAtomic, type LoadedTheme } from '@combodeck/core/node';
import { BrowserWindow, dialog, ipcMain, type WebContents } from 'electron';
import { watch, type FSWatcher } from 'chokidar';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

let watcher: FSWatcher | undefined;
let watchedKey = '';

async function load(dir: string | null, path: string | null): Promise<LoadedTheme> {
  if (!path) return { theme: DEFAULT_THEME, status: 'default' };
  if (dir) return loadTheme(dir, { theme: path });
  // A deck never saved has no folder (and no bundle copy): only absolute paths work.
  const abs = resolve(path);
  const text = await readFile(abs, 'utf8').catch(() => undefined);
  if (text === undefined) return { theme: DEFAULT_THEME, status: 'missing', path: abs };
  const parsed = parseTheme(text);
  return parsed.ok ? { theme: parsed.theme, status: 'ok', path: abs } : { theme: DEFAULT_THEME, status: 'invalid', path: abs, error: parsed.error };
}

function follow(owner: WebContents, dir: string | null, path: string | null): void {
  const key = `${dir ?? ''}\n${path ?? ''}`;
  if (key === watchedKey) return;
  watchedKey = key;
  void watcher?.close();
  watcher = undefined;
  if (!path) return;
  const abs = dir ? resolveLiveSource(dir, path) : resolve(path);
  watcher = watch(abs, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 } });
  const reload = () => {
    void load(dir, path).then((loaded) => {
      if (!owner.isDestroyed()) owner.send('theme:update', loaded);
    });
  };
  watcher.on('add', reload).on('change', reload).on('unlink', reload);
}

function toPosix(p: string): string {
  return p.split('\\').join('/');
}

export function registerThemeIpc(): void {
  /** Load the deck's theme and follow its file. */
  ipcMain.handle('theme:load', async (e, dir: string | null, path: string | null) => {
    const loaded = await load(dir, path);
    follow(e.sender, dir, path);
    return loaded;
  });

  /** Write a theme file (or a style sheet made from it). */
  ipcMain.handle('theme:write', (_e, absPath: string, text: string) => writeFileAtomic(absPath, text));

  /** Choose an existing theme file. */
  ipcMain.handle('theme:chooseOpen', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Use a theme file',
      properties: ['openFile'],
      filters: [{ name: 'Theme (JSON)', extensions: ['json'] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  /** Choose where to save a file (a new theme, or a matplotlib style). */
  ipcMain.handle('theme:chooseSave', async (e, title: string, defaultPath: string, extension: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const options: Electron.SaveDialogOptions = {
      title,
      defaultPath,
      filters: [{ name: extension === 'json' ? 'Theme (JSON)' : 'Matplotlib style', extensions: [extension] }],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? null : result.filePath;
  });

  /** How the deck should name a file: relative to the deck folder (forward slashes) when possible. */
  ipcMain.handle('theme:deckPath', (_e, dir: string | null, absPath: string) => {
    if (!dir) return absPath;
    const rel = relative(dir, absPath);
    return isAbsolute(rel) ? absPath : toPosix(rel);
  });

  /** Absolute path of a deck-relative file name. */
  ipcMain.handle('theme:absPath', (_e, dir: string | null, path: string) => (dir ? resolveLiveSource(dir, path) : resolve(path)));
}
