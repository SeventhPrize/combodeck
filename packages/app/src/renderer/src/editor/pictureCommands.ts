/** Insert › Picture / Live Picture and the live-picture actions (refresh, freeze, make static). */
import { defaultPictureBox, walkObjects, webImageName, type ImageObject, type Point } from '@combodeck/core';
import { refreshPicture } from '../picture/pictures.ts';
import { dispatch, notify, select, session, useEditor, type EditorState } from './store.ts';

const bridge = () => window.combodeck.picture;
const state = () => useEditor.getState();

export function selectedPictures(s: EditorState = state()): ImageObject[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  if (!slide) return [];
  return [...walkObjects(slide.objects)].filter((o): o is ImageObject => o.type === 'image' && s.selection.includes(o.id));
}
export const hasLivePicture = (s: EditorState): boolean => selectedPictures(s).some((o) => o.live !== undefined);

function message(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

/**
 * Insert a picture: copied into the deck (static) or followed where it is (live). Centred on the
 * slide, or with its top-left corner at `at` (slide points; a dropped file).
 */
export async function insertPicture(live: boolean, absPath?: string, at?: Point, video = false): Promise<string | undefined> {
  const s = state();
  if (!s.currentSlideId) return undefined;
  if (!s.dir) {
    notify('Save the deck first (Save/Export ▾ › Save As, at the top left), so pictures can be stored with it.', 'error');
    return undefined;
  }
  try {
    const path = absPath ?? (await bridge().choose(video ? 'Insert video' : live ? 'Insert live picture' : 'Insert picture', video));
    if (!path) return undefined;
    const info = await bridge().inspect(path);
    const fitted = defaultPictureBox(info.size ?? undefined, s.deck.slideSize);
    const box = at ? { ...fitted, x: at.x, y: at.y } : fitted;
    const source = live ? { live: { path: info.path } } : { src: await bridge().import(path) };
    const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object: { type: 'image', ...box, ...source } });
    if (r) select([r.id]);
    return r?.id;
  } catch (e) {
    notify(message(e), 'error');
    return undefined;
  }
}

export function refreshSelected(): void {
  for (const o of selectedPictures()) if (o.live) refreshPicture(o.id);
}

export function freezeSelected(frozen: boolean): void {
  const { currentSlideId } = state();
  const ids = selectedPictures().filter((o) => o.live).map((o) => o.id);
  if (currentSlideId && ids.length) dispatch('image.freeze', { slide: currentSlideId, ids, frozen });
}

export async function makeStaticSelected(): Promise<void> {
  const { currentSlideId } = state();
  if (!currentSlideId) return;
  const key = `static-${Date.now()}`;
  for (const o of selectedPictures()) {
    if (!o.live) continue;
    try {
      const src = await bridge().snapshotToAsset(o.id);
      dispatch('image.makeStatic', { slide: currentSlideId, id: o.id, src }, { coalesceKey: key });
    } catch (e) {
      notify(message(e), 'error');
    }
  }
}

export async function changeSource(absPath?: string): Promise<void> {
  const { currentSlideId } = state();
  const o = selectedPictures()[0];
  if (!currentSlideId || !o) return;
  try {
    const path = absPath ?? (await bridge().choose('Change picture source'));
    if (!path) return;
    const info = await bridge().inspect(path);
    dispatch('image.setSource', { slide: currentSlideId, id: o.id, path: info.path });
  } catch (e) {
    notify(message(e), 'error');
  }
}

/** After Save As into another folder: re-express relative live sources against the new folder. */
export async function rebaseLiveSources(fromDir: string, toDir: string): Promise<void> {
  const key = `rebase-${Date.now()}`;
  for (const slide of session.deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'image' || !o.live) continue;
      const path = await bridge().rebase(fromDir, toDir, o.live.path);
      if (path !== o.live.path) dispatch('image.setSource', { slide: slide.id, id: o.id, path }, { coalesceKey: key, label: 'Save As' });
    }
  }
}

// --- web images (decision 0018) ------------------------------------------------------------------

/** Types stored as they are (a GIF stays animated); anything else a browser can decode (WebP, AVIF, BMP) becomes PNG. */
const STORED_TYPES = new Set(['image/png', 'image/jpeg', 'image/svg+xml', 'image/gif']);

/**
 * The image address in something dragged from a web page: the `<img>` in its HTML (an image inside
 * a link drags the link as its URL), else a URL that names an image file. Null for anything else,
 * such as a plain link or text.
 */
export function webImageUrl(data: DataTransfer): string | null {
  const html = data.getData('text/html');
  if (html) {
    // DOMParser builds an inert document: no scripts run and nothing loads.
    const src = new DOMParser().parseFromString(html, 'text/html').querySelector('img[src]')?.getAttribute('src')?.trim();
    if (src && /^(https?:\/\/|data:image\/)/i.test(src)) return src;
  }
  const uri = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'));
  if (uri && /^https?:\/\/[^\s]+\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?[^\s]*)?$/i.test(uri)) return uri;
  return null;
}

/** The bytes and type of a `data:image/…` URL. */
function decodeDataUrl(url: string): { bytes: Uint8Array; mime: string } {
  const m = /^data:([^;,]+)((?:;[^;,]*)*),(.*)$/s.exec(url);
  if (!m) throw new Error('the image data is not readable');
  const mime = m[1]!.toLowerCase();
  const payload = m[3]!;
  if (/;base64/i.test(m[2]!)) {
    const raw = atob(payload);
    return { bytes: Uint8Array.from(raw, (c) => c.charCodeAt(0)), mime };
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mime };
}

/** Re-encode an image the browser can decode as PNG (an animated WebP keeps its first frame). */
async function toPng(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

/**
 * Insert an image dragged from a web page: download it, store it in the deck's assets folder and
 * place it with its top-left corner at `at`. The picture keeps the address in `sourceUrl`. False
 * (after telling the user why) if the image could not be fetched or read.
 */
export async function insertWebImage(url: string, at: Point): Promise<boolean> {
  const s = state();
  if (!s.currentSlideId) return false;
  if (!s.dir) {
    notify('Save the deck first (Save/Export ▾ › Save As, at the top left), so pictures can be stored with it.', 'error');
    return true;
  }
  const slideId = s.currentSlideId;
  const fromData = url.startsWith('data:');
  try {
    let { bytes, mime } = fromData ? decodeDataUrl(url) : await bridge().fetch(url);
    if (!STORED_TYPES.has(mime)) {
      bytes = await toPng(bytes, mime);
      mime = 'image/png';
    }
    const { src, size } = await bridge().importBytes(webImageName(fromData ? 'data:,' : url, mime), bytes);
    const box = { ...defaultPictureBox(size ?? undefined, s.deck.slideSize), x: at.x, y: at.y };
    const r = dispatch<{ id: string }>('object.add', { slide: slideId, object: { type: 'image', ...box, src, ...(fromData ? {} : { sourceUrl: url }) } }, { label: 'Insert web picture' });
    if (r) select([r.id]);
    return true;
  } catch (e) {
    notify(`The image could not be inserted from the web: ${message(e)}. Its address was inserted as text instead.`, 'error');
    return false;
  }
}
