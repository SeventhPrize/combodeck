/**
 * Repeating transforms (decision 0019).
 *
 * - **Repeat transform** (F4, as in PowerPoint; Illustrator's "Transform Again"): applies the last
 *   move, rotation or resize to the current selection.
 * - **Duplicate** (Ctrl+D) steps, as in PowerPoint: duplicate, move or turn the copy, and the next
 *   Ctrl+D places a new copy the same distance and angle from the last one.
 *
 * Transforms are recorded from the commands the editor runs (`onDispatch`), so a drag, a nudge and
 * a value typed in the panel all count. Steps of one drag share a coalesce key and add up.
 */
import {
  boundsToBox,
  isBoxObject,
  objectBounds,
  objectFrame,
  unionBounds,
  walkObjects,
  type Box,
  type Deck,
  type SlideObject,
} from '@combodeck/core';
import { dispatch, onDispatch, select, useEditor } from './store.ts';

/** How far a plain duplicate moves from the original, in points (as a paste does). */
const DUPLICATE_OFFSET = 10;

/** A transform, relative to the selection it was applied to. */
export type Step =
  | { kind: 'move'; dx: number; dy: number }
  /** About the point at (`u`, `v`) of the selection's bounds (0.5, 0.5 is the centre). */
  | { kind: 'rotate'; angle: number; u: number; v: number }
  /** The bounds map to `x + tx·w`, `y + ty·h`, `sx·w` × `sy·h`. */
  | { kind: 'scale'; sx: number; sy: number; tx: number; ty: number }
  /** Each object's own frame changes by these amounts (resizing or turning one object). */
  | { kind: 'frame'; dx: number; dy: number; dw: number; dh: number; dr: number };

interface Recorded {
  key: string | undefined;
  ids: string;
  step: Step;
  /** For `scale` and `frame` steps: what the first command of the gesture started from. */
  base?: Box;
}

let last: Recorded | null = null;
/** The last duplicate: its sources and copies, on a slide. */
let chain: { slide: string; sources: string[]; copies: string[] } | null = null;
/** Set while this module dispatches, so its own commands are not recorded as new steps. */
let replaying = false;

const state = () => useEditor.getState();
const objectsOf = (deck: Deck, slide: string) => deck.slides.find((s) => s.id === slide)?.objects ?? [];
/** Objects by id, top-level or inside groups (an isolated group's children). */
const byIds = (deck: Deck, slide: string, ids: readonly string[]): SlideObject[] => {
  const all = [...walkObjects(objectsOf(deck, slide))];
  return ids.map((id) => all.find((o) => o.id === id)).filter((o): o is SlideObject => !!o);
};
const boundsBox = (objects: readonly SlideObject[]): Box => boundsToBox(unionBounds(objects.map(objectBounds)));

interface Args {
  slide?: string;
  ids?: string[];
  id?: string;
  dx?: number;
  dy?: number;
  angle?: number;
  about?: { x: number; y: number };
  from?: Box;
  to?: Box;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
}

function record(id: string, raw: unknown, key: string | undefined, before: Deck): void {
  if (replaying) return;
  const a = raw as Args;
  if (!a?.slide) return;
  const ids = (a.ids ?? (a.id ? [a.id] : [])).join(',');
  const same = last !== null && key !== undefined && last.key === key && last.ids === ids;
  switch (id) {
    case 'object.move': {
      const prev = same && last!.step.kind === 'move' ? last!.step : { dx: 0, dy: 0 };
      last = { key, ids, step: { kind: 'move', dx: prev.dx + (a.dx ?? 0), dy: prev.dy + (a.dy ?? 0) } };
      return;
    }
    case 'object.rotate': {
      if (same && last!.step.kind === 'rotate') {
        last = { ...last!, step: { ...last!.step, angle: last!.step.angle + (a.angle ?? 0) } };
        return;
      }
      const b = boundsBox(byIds(before, a.slide, a.ids ?? []));
      const about = a.about ?? { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      const u = b.width > 0 ? (about.x - b.x) / b.width : 0.5;
      const v = b.height > 0 ? (about.y - b.y) / b.height : 0.5;
      last = { key, ids, step: { kind: 'rotate', angle: a.angle ?? 0, u, v } };
      return;
    }
    case 'object.scale': {
      if (!a.from || !a.to) return;
      const from = same && last!.step.kind === 'scale' && last!.base ? last!.base : { ...a.from, rotation: 0 };
      const to = a.to;
      if (from.width <= 0 || from.height <= 0) return;
      last = {
        key,
        ids,
        base: from,
        step: { kind: 'scale', sx: to.width / from.width, sy: to.height / from.height, tx: (to.x - from.x) / from.width, ty: (to.y - from.y) / from.height },
      };
      return;
    }
    case 'object.setFrame': {
      const o = byIds(before, a.slide, [a.id ?? ''])[0];
      if (!o) return;
      const base = same && last!.step.kind === 'frame' && last!.base ? last!.base : objectFrame(o);
      const now = objectFrame(o);
      const next = { x: a.x ?? now.x, y: a.y ?? now.y, width: a.width ?? now.width, height: a.height ?? now.height, rotation: a.rotation ?? now.rotation ?? 0 };
      last = {
        key,
        ids,
        base,
        step: { kind: 'frame', dx: next.x - base.x, dy: next.y - base.y, dw: next.width - base.width, dh: next.height - base.height, dr: next.rotation - (base.rotation ?? 0) },
      };
      return;
    }
  }
}

onDispatch((id, args, options, before) => record(id, args, options?.coalesceKey, before));

/** Apply `step` to objects `ids` on `slide` as one undo step labelled `label`. */
function apply(step: Step, slide: string, ids: string[], key: string, label: string): void {
  const objects = byIds(state().deck, slide, ids);
  if (!objects.length) return;
  const b = boundsBox(objects);
  replaying = true;
  try {
    switch (step.kind) {
      case 'move':
        dispatch('object.move', { slide, ids, dx: step.dx, dy: step.dy }, { coalesceKey: key, label });
        return;
      case 'rotate':
        dispatch('object.rotate', { slide, ids, angle: step.angle, about: { x: b.x + step.u * b.width, y: b.y + step.v * b.height } }, { coalesceKey: key, label });
        return;
      case 'scale': {
        const to = { x: b.x + step.tx * b.width, y: b.y + step.ty * b.height, width: b.width * step.sx, height: b.height * step.sy };
        dispatch('object.scale', { slide, ids, from: { x: b.x, y: b.y, width: b.width, height: b.height }, to }, { coalesceKey: key, label });
        return;
      }
      case 'frame':
        for (const o of objects) {
          const f = objectFrame(o);
          dispatch(
            'object.setFrame',
            { slide, id: o.id, x: f.x + step.dx, y: f.y + step.dy, width: Math.max(f.width + step.dw, 0), height: Math.max(f.height + step.dh, 0), rotation: (f.rotation ?? 0) + step.dr },
            { coalesceKey: key, label },
          );
        }
        return;
    }
  } finally {
    replaying = false;
  }
}

let counter = 0;
const nextKey = () => `repeat-${++counter}`;

/** Whether there is a transform to repeat on the selection. */
export const canRepeatTransform = (): boolean => last !== null && state().selection.length > 0 && state().editingId === null;

/** F4: the last move, rotation or resize again, on the current selection. */
export function repeatTransform(): void {
  const s = state();
  if (!last || !s.currentSlideId || !s.selection.length) return;
  apply(last.step, s.currentSlideId, [...s.selection], nextKey(), 'Repeat transform');
}

/** The step from `sources` to `copies`: a single box's frame change, else the move of the bounds. */
function stepBetween(sources: readonly SlideObject[], copies: readonly SlideObject[]): Step {
  if (sources.length === 1 && copies.length === 1 && isBoxObject(sources[0]!) && isBoxObject(copies[0]!)) {
    const a = objectFrame(sources[0]!);
    const b = objectFrame(copies[0]!);
    return { kind: 'frame', dx: b.x - a.x, dy: b.y - a.y, dw: b.width - a.width, dh: b.height - a.height, dr: (b.rotation ?? 0) - (a.rotation ?? 0) };
  }
  const a = boundsBox(sources);
  const b = boundsBox(copies);
  return { kind: 'move', dx: b.x + b.width / 2 - (a.x + a.width / 2), dy: b.y + b.height / 2 - (a.y + a.height / 2) };
}

/**
 * Ctrl+D. A plain duplicate lands a little down and to the right. If the selection is the last
 * duplicate's copies (perhaps moved, turned or resized since), the new copy repeats that step.
 */
export function duplicateSelection(): void {
  const s = state();
  const slide = s.currentSlideId;
  if (!slide || !s.selection.length || s.editingId !== null) return;
  const ids = [...s.selection];
  const deck = s.deck;
  const sources = chain && chain.slide === slide && chain.copies.join() === ids.join() ? byIds(deck, slide, chain.sources) : [];
  const stepping = chain !== null && sources.length === chain.sources.length;
  const key = nextKey();
  replaying = true;
  let r: { ids: string[] } | undefined;
  try {
    r = dispatch<{ ids: string[] }>('object.duplicate', { slide, ids, ...(stepping ? {} : { dx: DUPLICATE_OFFSET, dy: DUPLICATE_OFFSET }) }, { coalesceKey: key, label: 'Duplicate' });
  } finally {
    replaying = false;
  }
  if (!r) return;
  if (stepping) apply(stepBetween(sources, byIds(deck, slide, ids)), slide, r.ids, key, 'Duplicate');
  chain = { slide, sources: ids, copies: r.ids };
  select(r.ids);
}

/** Repeat dialog: the selection in a grid of rows and columns with the given gaps (points). */
export function repeatSelection(rows: number, columns: number, gapX: number, gapY: number): void {
  const s = state();
  const slide = s.currentSlideId;
  if (!slide || !s.selection.length) return;
  const ids = [...s.selection];
  const r = dispatch<{ ids: string[] }>('object.repeat', { slide, ids, rows, columns, gapX, gapY }, { label: 'Repeat' });
  if (r) select([...ids, ...r.ids]);
}
