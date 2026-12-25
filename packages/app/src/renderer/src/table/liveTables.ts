/**
 * Live tables in the editor window (SCOPE §6.9, decision 0013): follow each live table's file and
 * rebuild its rows (`table.refresh`) when the text changes. The rows in the deck are the last good
 * render, so a missing or broken file leaves the table as it was, with a badge.
 *
 * Data-merge templates (decision 0024) follow their source the same way, under the id
 * `merge:<slide id>`: a change re-runs `slide.merge` with the file's text.
 */
import { walkObjects, type Deck, type TableObject } from '@combodeck/core';
import { create } from 'zustand';
import type { LiveFileStatusMessage, TableTextMessage } from '../../../preload/index.ts';
import { session } from '../editor/store.ts';

export type LiveTableStatus = 'loading' | 'ok' | 'frozen' | 'missing' | 'unreadable' | 'unsupported' | 'error';

export interface LiveTableState {
  status: LiveTableStatus;
  /** What went wrong (a column the settings name is not in the file, …). */
  message?: string | undefined;
  path?: string;
  mtimeMs?: number;
  hash?: string;
}

export const useLiveTables = create<Record<string, LiveTableState>>(() => ({}));

const bridge = () => window.combodeck.table;
const patch = (id: string, p: Partial<LiveTableState>) => useLiveTables.setState((s) => ({ [id]: { status: 'loading', ...s[id], ...p } }));

/** Per table: the (dir, path, follow, settings) it was opened with, so changes reopen it. */
const opened = new Map<string, string>();
/** Latest text per table, so a settings change re-applies it without waiting for the file. */
const texts = new Map<string, string>();

function find(id: string): { slide: string; table: TableObject } | null {
  for (const slide of session.deck.slides) {
    for (const o of walkObjects(slide.objects)) if (o.id === id && o.type === 'table') return { slide: slide.id, table: o };
  }
  return null;
}

/** The watcher id of a merge template's data file. */
export const mergeWatchId = (slideId: string) => `${MERGE}${slideId}`;
const MERGE = 'merge:';

/** Re-make the merged slides of template `slideId` from `text` (one undo step; none if nothing changed). */
export function applyMergeText(slideId: string, text: string): void {
  const id = mergeWatchId(slideId);
  if (!session.deck.slides.some((s) => s.id === slideId && s.merge)) return;
  try {
    session.execute('slide.merge', { id: slideId, text }, { label: 'Refresh merge' });
    patch(id, { status: 'ok', message: undefined });
  } catch (e) {
    patch(id, { status: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

/** Rebuild table `id` from `text` (one undo step; none if nothing changed). */
export function applyTableText(id: string, text: string): void {
  if (id.startsWith(MERGE)) return applyMergeText(id.slice(MERGE.length), text);
  const found = find(id);
  if (!found?.table.live || found.table.live.frozen) return;
  try {
    session.execute('table.refresh', { slide: found.slide, id, text }, { label: 'Refresh table' });
    patch(id, { status: 'ok', message: undefined });
  } catch (e) {
    patch(id, { status: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  bridge().onUpdate((u: TableTextMessage) => {
    texts.set(u.id, u.text);
    patch(u.id, { path: u.path, mtimeMs: u.mtimeMs, hash: u.hash });
    applyTableText(u.id, u.text);
  });
  bridge().onStatus((s: LiveFileStatusMessage) => patch(s.id, { status: s.state, path: s.path }));
}

/** Follow the live tables of `deck` (and stop following ones that are gone or frozen). */
export function syncLiveTables(deck: Deck, dir: string | null): void {
  listen();
  const wanted = new Map<string, { path: string; frozen?: boolean | undefined; [setting: string]: unknown }>();
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) if (o.type === 'table' && o.live) wanted.set(o.id, o.live);
    if (slide.merge && !slide.mergeRow) {
      const { source, ...settings } = slide.merge;
      wanted.set(mergeWatchId(slide.id), { path: source, ...settings });
    }
  }
  for (const id of [...opened.keys()]) {
    if (wanted.has(id)) continue;
    opened.delete(id);
    texts.delete(id);
    void bridge().close(id);
  }
  for (const [id, live] of wanted) {
    const { path, frozen, ...settings } = live;
    const where = JSON.stringify([dir, path, !frozen]);
    const key = `${where}|${JSON.stringify(settings)}`;
    const before = opened.get(id);
    if (before === key) continue;
    opened.set(id, key);
    if (before?.startsWith(`${where}|`) && texts.has(id)) {
      // Only the settings changed (columns, sort, …): re-apply the text we have, once this change settles.
      queueMicrotask(() => applyTableText(id, texts.get(id)!));
      continue;
    }
    patch(id, { status: frozen ? 'frozen' : 'loading', message: undefined });
    void bridge()
      .open(id, path, !frozen)
      .then((r) => {
        if (r.absPath) patch(id, { path: r.absPath });
      });
  }
}

export function refreshLiveTable(id: string): void {
  void bridge().refresh(id);
}

/** Badge text for a live table that is not up to date. */
export function liveTableBadge(st: LiveTableState | undefined): string | undefined {
  if (!st) return undefined;
  if (st.status === 'missing') return 'Missing';
  if (st.status === 'error' || st.status === 'unreadable') return 'Stale';
  if (st.status === 'unsupported') return 'Unsupported';
  return undefined;
}
