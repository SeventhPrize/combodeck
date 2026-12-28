/**
 * Live scripts in the main process (decision 0025): run a live picture's command when the editor
 * asks, remember which decks the user lets run their scripts by themselves, and watch scripts'
 * input files. A deck's scripts are commands from its files: nothing runs unless the user clicked
 * Run script, or allowed the deck.
 */
import type { ImageObject, LiveScript } from '@combodeck/core';
import { deckHome, runLiveScript, stateDir, type ScriptResult } from '@combodeck/core/node';
import { watch, type FSWatcher } from 'chokidar';
import { ipcMain, type WebContents } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { absoluteSource, getDeckDir } from './pictures.ts';

const trustFile = () => join(stateDir(), 'trusted-decks.json');

async function trustedDecks(): Promise<string[]> {
  try {
    const list = JSON.parse(await readFile(trustFile(), 'utf8')) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** A deck is trusted by where it lives: its folder, or for a `.cdh` the file as a folder beside itself (decision 0044). */
const key = (dir: string) => {
  const home = deckHome(dir);
  return process.platform === 'win32' ? home.toLowerCase() : home;
};

/** Input watchers by picture id. */
const inputs = new Map<string, { watcher: FSWatcher; timer: NodeJS.Timeout | null }>();

function unwatch(id: string): void {
  const w = inputs.get(id);
  if (!w) return;
  if (w.timer) clearTimeout(w.timer);
  void w.watcher.close();
  inputs.delete(id);
}

export function registerScriptIpc(): void {
  ipcMain.handle('script:run', (_e, slide: string, object: ImageObject & { live: { script: LiveScript } }): Promise<ScriptResult> => {
    const dir = getDeckDir();
    if (!dir) return Promise.resolve({ ok: false, code: null, output: 'The deck has not been saved yet.', ms: 0 });
    return runLiveScript(dir, slide, object);
  });
  ipcMain.handle('script:trusted', async (_e, dir: string) => (await trustedDecks()).includes(key(dir)));
  ipcMain.handle('script:trust', async (_e, dir: string, on: boolean) => {
    const list = (await trustedDecks()).filter((d) => d !== key(dir));
    if (on) list.push(key(dir));
    await mkdir(stateDir(), { recursive: true });
    await writeFile(trustFile(), `${JSON.stringify(list, null, 2)}\n`);
  });
  /** Watch a script's input files: `script:changed` (the picture id) after they change. */
  ipcMain.handle('script:watch', (e, id: string, paths: string[]) => {
    unwatch(id);
    const abs = paths.map((p) => absoluteSource(p)).filter((p): p is string => p !== null);
    if (!abs.length) return;
    const sender: WebContents = e.sender;
    const entry = { watcher: watch(abs, { ignoreInitial: true }), timer: null as NodeJS.Timeout | null };
    const changed = () => {
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        if (!sender.isDestroyed()) sender.send('script:changed', id);
      }, 500);
    };
    entry.watcher.on('add', changed).on('change', changed);
    inputs.set(id, entry);
  });
  ipcMain.handle('script:unwatch', (_e, id: string) => unwatch(id));
}
