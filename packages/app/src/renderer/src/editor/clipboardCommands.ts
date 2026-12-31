/**
 * Cut, copy, paste and duplicate of slide objects, and pasting or dropping text and pictures.
 *
 * Copying writes the objects as JSON in ComboDeck's own clipboard type, which other apps cannot
 * paste, and for other apps only what has a clean meaning there: the visible text as plain text and
 * HTML, or a lone picture's image (decisions 0041 and 0046). Shapes without text give other apps a
 * one-sentence signpost to Copy as PNG instead (decision 0049). Copy as JSON writes the JSON as text,
 * so objects can go through a text editor or a chat with an LLM and come back. Pasting tries, in
 * order: copied objects, slide objects as JSON text, text (a new text box; `$…$` becomes math), a
 * picture (stored in the deck's assets folder).
 */
import {
  hasMarkdownStructures,
  clipboardHtml,
  clipboardPicture,
  clipboardPlainText,
  clipboardText,
  isClipboardSignpost,
  defaultPictureBox,
  objectsPlainText,
  objectBounds,
  parseClipboardObjects,
  walkObjects,
  type Point,
  type SlideObject,
} from '@combodeck/core';
import { insertPicture } from './pictureCommands.ts';
import { dispatch, notify, select, setCurrentSlide, useEditor } from './store.ts';

const state = () => useEditor.getState();
/** How far a paste onto an occupied spot (and a duplicate) moves from the original, in points. */
const PASTE_OFFSET = 10;
/** Width of a text box made by pasting text, in points. */
const PASTED_TEXT_WIDTH = 480;

function currentObjects(): SlideObject[] {
  const s = state();
  return s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects ?? [];
}

function selectedObjects(): SlideObject[] {
  const { selection } = state();
  return [...walkObjects(currentObjects())].filter((o) => selection.includes(o.id));
}

export const canCopy = (): boolean => state().editingId === null && state().selection.length > 0;

/**
 * Copy the selection: the objects themselves for ComboDeck, and for other apps their text, or a
 * lone picture's image. Shapes without text give other apps the signpost sentence instead.
 */
export async function copySelection(): Promise<void> {
  const objects = selectedObjects();
  if (!objects.length) return;
  const text = clipboardPlainText(objects);
  const html = objectsPlainText(objects) ? clipboardHtml(objects, state().theme) : '';
  const picture = clipboardPicture(objects);
  await window.combodeck.clipboard.write({
    objects: clipboardText(objects, state().dir),
    ...(text ? { text } : {}),
    ...(html ? { html } : {}),
    ...(picture ? { picture: { id: picture.id, ...(picture.src ? { src: picture.src } : {}), ...(picture.live ? { live: picture.live.path } : {}), ...(picture.crop ? { crop: picture.crop } : {}) } } : {}),
  });
}

/**
 * Keep the signpost out of ComboDeck's own fields: pasting it into a text box, a code block or a
 * panel field does nothing, as pasting copied shapes there did before it existed (decision 0049).
 * Listens in the capture phase, so the text editor's own paste handling never sees it.
 */
export function ignoreSignpostPastes(target: Window = window): void {
  target.addEventListener(
    'paste',
    (e) => {
      if (!isClipboardSignpost(e.clipboardData?.getData('text/plain') ?? '')) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
}

/** Whether the selection shows any text, so plain Copy puts text on the clipboard. */
export function selectionHasText(): boolean {
  return objectsPlainText(selectedObjects()) !== '';
}

/** Copy only the selection's text. */
export async function copySelectionText(): Promise<void> {
  const text = objectsPlainText(selectedObjects());
  if (!text) {
    notify('The selection has no text to copy.', 'error');
    return;
  }
  await window.combodeck.clipboard.writeText(text);
}

/** Copy the selection as JSON text (`slide.schema.json` objects), for a text editor or an LLM. */
export async function copySelectionJson(): Promise<void> {
  const objects = selectedObjects();
  if (objects.length) await window.combodeck.clipboard.writeText(clipboardText(objects, state().dir));
}

export async function cutSelection(): Promise<void> {
  const { currentSlideId, selection } = state();
  if (!currentSlideId || !selection.length) return;
  await copySelection();
  dispatch('object.delete', { slide: currentSlideId, ids: selection }, { label: 'Cut' });
  select([]);
}

let pasteCounter = 0;

const isAbsolute = (p: string) => /^([a-zA-Z]:)?[\\/]/.test(p);
const joinPath = (dir: string, rel: string) => `${dir.replace(/[\\/]+$/, '')}/${rel}`;

/**
 * Bring pictures along from another deck: a static picture's file is copied into this deck's
 * assets, and a live picture's relative path is made absolute (it follows the same file).
 */
async function rebase(raw: Record<string, unknown>, fromDir: string): Promise<Record<string, unknown>> {
  const out = { ...raw };
  if (out['type'] === 'image') {
    const src = out['src'];
    if (typeof src === 'string' && !isAbsolute(src)) out['src'] = await window.combodeck.picture.import(joinPath(fromDir, src));
    const live = out['live'] as Record<string, unknown> | undefined;
    if (live && typeof live['path'] === 'string' && !isAbsolute(live['path'])) {
      out['live'] = { ...live, path: joinPath(fromDir, live['path']) };
    }
  }
  if (Array.isArray(out['children'])) {
    out['children'] = await Promise.all((out['children'] as Record<string, unknown>[]).map((c) => rebase(c, fromDir)));
  }
  return out;
}

/** Where an object sits, to tell whether a pasted copy would land exactly on top of one. */
function spot(o: SlideObject): string {
  const b = objectBounds(o);
  return `${o.type}:${b.minX.toFixed(2)},${b.minY.toFixed(2)}`;
}

/**
 * Add objects (without ids) to the current slide as one undo step and select them. If they would
 * land exactly on top of what is there (pasting where the originals are), they move down and right
 * until they do not.
 */
function addObjects(raws: Record<string, unknown>[], label: string, offset?: number): string[] {
  const { currentSlideId } = state();
  if (!currentSlideId) return [];
  const key = `paste-${++pasteCounter}`;
  const ids: string[] = [];
  for (const object of raws) {
    const r = dispatch<{ id: string }>('object.add', { slide: currentSlideId, object }, { coalesceKey: key, label });
    if (r) ids.push(r.id);
  }
  if (!ids.length) return ids;
  const others = currentObjects().filter((o) => !ids.includes(o.id));
  const added = () => currentObjects().filter((o) => ids.includes(o.id));
  let shift = offset ?? 0;
  if (offset === undefined) {
    const taken = new Set(others.map(spot));
    const first = added()[0];
    if (first) {
      const b = objectBounds(first);
      while (shift < 50 * PASTE_OFFSET && taken.has(`${first.type}:${(b.minX + shift).toFixed(2)},${(b.minY + shift).toFixed(2)}`)) {
        shift += PASTE_OFFSET;
      }
    }
  }
  if (shift) dispatch('object.move', { slide: currentSlideId, ids, dx: shift, dy: shift }, { coalesceKey: key, label });
  select(ids);
  return ids;
}

/** Paste text as a new text box: centred, or at `at` (slide points). */
export function pasteTextBox(text: string, at?: Point): string | undefined {
  const s = state();
  if (!s.currentSlideId || !text.trim()) return undefined;
  // Tables, code and callouts become their own objects, stacked down a column (decision 0022).
  if (hasMarkdownStructures(text)) {
    const { width: W } = s.deck.slideSize;
    const column = at ? { x: at.x, y: at.y, width: Math.min(W * 0.84, W - at.x) } : {};
    const r = dispatch<{ ids: string[] }>('slide.addMarkdown', { slide: s.currentSlideId, markdown: text, ...column }, { label: 'Paste' });
    if (r) select(r.ids);
    return r?.ids[0];
  }
  const t = s.theme.defaults.text;
  const { width: W, height: H } = s.deck.slideSize;
  const width = Math.min(PASTED_TEXT_WIDTH, W * 0.8);
  const height = t.fontSize * 1.2 + 7.2;
  const x = at ? at.x : (W - width) / 2;
  const y = at ? at.y : (H - height) / 2;
  // The pasted text sets the box height (the text box schema's own default).
  const object = {
    type: 'text',
    x,
    y,
    width,
    height,
    autoHeight: true,
    style: { color: t.color, fontSize: t.fontSize, fontFamily: t.fontFamily },
    content: text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''),
  };
  return addObjects([object], 'Paste', 0)[0];
}

/** Paste the clipboard's picture, centred on the slide. */
async function pasteImage(): Promise<boolean> {
  const s = state();
  if (!s.currentSlideId) return false;
  if (!s.dir) {
    notify('Save the deck first (File › Save As, at the top left), so pasted pictures can be stored with it.', 'error');
    return true;
  }
  const image = await window.combodeck.picture.importClipboard();
  if (!image) return false;
  const box = defaultPictureBox(image.size ?? undefined, s.deck.slideSize);
  addObjects([{ type: 'image', ...box, src: image.src }], 'Paste picture', 0);
  return true;
}

export async function paste(): Promise<void> {
  const s = state();
  if (!s.currentSlideId) return;
  try {
    const payload = await window.combodeck.clipboard.readObjects();
    const text = await window.combodeck.clipboard.readText();
    const parsed = (payload ? parseClipboardObjects(payload) : null) ?? (text ? parseClipboardObjects(text) : null);
    if (parsed) {
      const from = parsed.deck;
      const raws = from && from !== s.dir ? await Promise.all(parsed.objects.map((o) => rebase(o, from))) : parsed.objects;
      addObjects(raws, 'Paste');
      return;
    }
    if (text.trim() && !isClipboardSignpost(text)) {
      pasteTextBox(text);
      return;
    }
    if (!(await pasteImage())) notify('Nothing to paste');
  } catch (e) {
    notify(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e), 'error');
  }
}

const PICTURE_EXT = /\.(png|jpe?g|svg|pdf)$/i;

/**
 * Files dropped on the canvas: pictures are inserted live (they follow the file, as figures from
 * an experiment should); with Shift held they are copied into the deck instead.
 */
export async function dropFiles(paths: string[], at: Point, copy: boolean): Promise<void> {
  const s = state();
  if (!s.currentSlideId) return;
  const slideId = s.currentSlideId;
  const ids: string[] = [];
  let skipped = 0;
  for (const [i, path] of paths.entries()) {
    if (!PICTURE_EXT.test(path)) {
      skipped++;
      continue;
    }
    const id = await insertPicture(!copy, path, { x: at.x + i * PASTE_OFFSET, y: at.y + i * PASTE_OFFSET });
    if (id) ids.push(id);
  }
  if (skipped) notify(`Only PNG, JPEG, SVG and PDF files can be dropped (${skipped} file${skipped > 1 ? 's' : ''} skipped)`, 'error');
  if (ids.length) {
    setCurrentSlide(slideId);
    select(ids);
  }
}
