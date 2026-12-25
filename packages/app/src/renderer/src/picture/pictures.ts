/**
 * Live pictures in the editor window (SCOPE §6.9, decision 0003): which files are followed, and
 * what each picture shows. A new version of a source is decoded off screen and swapped in only
 * once it decodes, so the last good image stays up meanwhile (never a blank or broken box).
 */
import { mediaKind, walkObjects, type Deck, type ImageObject } from '@combodeck/core';
import { frameUrl, pictureMediaKind, type useFrames } from './media.ts';
import type { PictureSource } from '@combodeck/render';
import { create } from 'zustand';
import type { LiveFileStatusMessage, PictureUpdateMessage } from '../../../preload/index.ts';

export type PictureStatus = 'loading' | 'ok' | 'frozen' | 'missing' | 'unreadable' | 'unsupported';

export interface PictureState {
  url?: string;
  status: PictureStatus;
  hash?: string;
  mtimeMs?: number;
  /** Absolute source path. */
  path?: string;
  size?: { width: number; height: number } | null;
  /** Why the source could not be shown (e.g. a PDF page that did not convert). */
  message?: string | undefined;
}

export const usePictures = create<Record<string, PictureState>>(() => ({}));

const bridge = () => window.combodeck.picture;
const patch = (id: string, p: Partial<PictureState>) =>
  usePictures.setState((s) => ({ [id]: { status: 'loading', ...s[id], ...p } }));

/** A bundle file as a URL the page can load. */
export function bundleUrl(rel: string): string {
  return `combodeck://bundle/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

/** Per picture: the (dir, path, follow) it was opened with, so changes reopen it. */
const opened = new Map<string, string>();
/** Latest swap per picture, so a slow decode never replaces a newer image. */
const swaps = new Map<string, number>();

async function swapIn(id: string, url: string, p: Partial<PictureState>, video = false): Promise<void> {
  const n = (swaps.get(id) ?? 0) + 1;
  swaps.set(id, n);
  // A video is checked when its frame is taken (media.ts); images decode first.
  if (!video) {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      if (swaps.get(id) === n) patch(id, { status: 'unreadable' });
      return;
    }
  }
  if (swaps.get(id) === n && opened.has(id)) patch(id, { ...p, url });
}

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  bridge().onUpdate((u: PictureUpdateMessage) => {
    void swapIn(u.id, u.url, { status: 'ok', hash: u.hash, mtimeMs: u.mtimeMs, path: u.path, size: u.size, message: undefined }, mediaKind(u.path) === 'video');
  });
  bridge().onStatus((s: LiveFileStatusMessage) => patch(s.id, { status: s.state, path: s.path, message: s.message }));
}

/** Follow the live pictures of `deck` (and stop following ones that are gone or frozen). */
export function syncPictures(deck: Deck, dir: string | null): void {
  listen();
  const wanted = new Map<string, { path: string; follow: boolean; page?: number | undefined }>();
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type === 'image' && o.live) wanted.set(o.id, { path: o.live.path, follow: !o.live.frozen, page: o.live.page });
    }
  }
  for (const id of [...opened.keys()]) {
    if (wanted.has(id)) continue;
    opened.delete(id);
    void bridge().close(id);
  }
  for (const [id, w] of wanted) {
    const key = JSON.stringify([dir, w.path, w.follow, w.page ?? 1]);
    if (opened.get(id) === key) continue;
    opened.set(id, key);
    patch(id, { status: w.follow ? 'loading' : 'frozen' });
    void bridge()
      .open(id, w.path, w.follow, w.page)
      .then((r) => {
        const current = usePictures.getState()[id];
        const first = r.liveUrl ?? r.snapshotUrl;
        if (first && !current?.url) void swapIn(id, first, {}, mediaKind(w.path) === 'video');
        if (r.absPath) patch(id, { path: r.absPath });
      });
  }
}

export function refreshPicture(id: string): void {
  void bridge().refresh(id);
}

const STATUS_BADGE: Partial<Record<PictureStatus, string>> = {
  missing: 'Missing',
  unreadable: 'Stale',
  unsupported: 'Unsupported',
};

/** What the canvas shows for a picture (with badges and provenance); a video or GIF shows its chosen frame. */
export function canvasSource(o: ImageObject, all: Record<string, PictureState>, frames: ReturnType<typeof useFrames.getState>): PictureSource {
  const source = stillSource(o, all);
  const kind = pictureMediaKind(o);
  if (!kind) return source;
  const frame = frameUrl(o, source.url, kind, frames);
  return {
    ...source,
    url: frame.url,
    media: source.url ? { url: source.url, kind } : undefined,
    badge: source.badge ?? (frame.error ? 'Unreadable' : undefined),
    ...(frame.error ? { title: `${source.title ?? ''}\n${frame.error}`.trim() } : {}),
  };
}

/** The URL of a picture's file as loaded now (for a video or GIF: the file itself, not its frame). */
export const pictureFileUrl = (o: ImageObject, all: Record<string, PictureState>): string | undefined => stillSource(o, all).url;

function stillSource(o: ImageObject, all: Record<string, PictureState>): PictureSource {
  if (o.src) return { url: bundleUrl(o.src), title: o.src };
  const st = all[o.id];
  const lines = [o.live?.path ?? ''];
  if (st?.mtimeMs) lines.push(`Modified ${new Date(st.mtimeMs).toLocaleString()}`);
  if (st?.hash) lines.push(`SHA-256 ${st.hash.slice(0, 12)}…`);
  if (o.live?.frozen) lines.push('Frozen');
  return { url: st?.url, badge: st ? STATUS_BADGE[st.status] : undefined, title: lines.join('\n') };
}
