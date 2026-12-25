/** Insert › Picture / Live Picture and the live-picture actions (refresh, freeze, make static). */
import { defaultPictureBox, walkObjects, type ImageObject, type Point } from '@combodeck/core';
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
export async function insertPicture(live: boolean, absPath?: string, at?: Point): Promise<string | undefined> {
  const s = state();
  if (!s.currentSlideId) return undefined;
  if (!s.dir) {
    notify('Save the deck first (File › Save As…), so pictures can be stored with it.', 'error');
    return undefined;
  }
  try {
    const path = absPath ?? (await bridge().choose(live ? 'Insert live picture' : 'Insert picture'));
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
