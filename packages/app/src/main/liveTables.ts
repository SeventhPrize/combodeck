/**
 * Live tables in the main process (SCOPE §6.9, decision 0013): follow CSV/TSV files and send their
 * text to the window that shows the table. The renderer turns text into rows with the core
 * `table.refresh` command; the rows in the deck are the snapshot (the last good render).
 */
import { BrowserWindow, dialog, ipcMain, type WebContents } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { LiveFileWatcher, OUTSIDE_MESSAGE } from './liveFile.ts';
import { mayRead } from '@combodeck/core/node';
import { grantFile } from './trust.ts';
import { absoluteSource, deckRelative } from './pictures.ts';

export interface TableTextMessage {
  id: string;
  path: string;
  text: string;
  hash: string;
  mtimeMs: number;
}

const owners = new Map<string, WebContents>();
const send = (id: string, channel: string, payload: unknown) => {
  const wc = owners.get(id);
  if (wc && !wc.isDestroyed()) wc.send(channel, payload);
};
const watcher = new LiveFileWatcher(
  (u) => send(u.id, 'table:update', { id: u.id, path: u.path, text: new TextDecoder().decode(u.bytes), hash: u.hash, mtimeMs: u.mtimeMs } satisfies TableTextMessage),
  (s) => send(s.id, 'table:status', s),
);

export function registerTableIpc(): void {
  /** Follow a live table's file (unless frozen): its text arrives as `table:update`, now and on every change. */
  ipcMain.handle('table:open', (e, id: string, path: string, follow: boolean) => {
    watcher.unwatch(id);
    const abs = absoluteSource(path);
    if (follow && abs) {
      owners.set(id, e.sender);
      watcher.watch(id, abs);
    }
    return { absPath: abs };
  });
  ipcMain.handle('table:close', (_e, id: string) => {
    owners.delete(id);
    watcher.unwatch(id);
  });
  ipcMain.handle('table:refresh', (_e, id: string) => watcher.refresh(id));
  ipcMain.handle('table:choose', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const options = {
      title: 'Insert live table',
      properties: ['openFile' as const],
      filters: [{ name: 'Data (CSV, TSV, JSON)', extensions: ['csv', 'tsv', 'json'] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const chosen = result.canceled ? null : (result.filePaths[0] ?? null);
    if (chosen) grantFile(chosen);
    return chosen;
  });
  /** A data file's text and deck-relative path (to insert a live table from it). */
  ipcMain.handle('table:read', async (_e, absPath: string) => {
    if (!mayRead(absPath)) throw new Error(OUTSIDE_MESSAGE);
    const [bytes, st] = await Promise.all([readFile(absPath), stat(absPath)]);
    return { text: new TextDecoder().decode(bytes), path: deckRelative(absPath), mtimeMs: st.mtimeMs };
  });
}
