/**
 * The fill and outline an object had before it was set to "No fill" or "No outline", so turning
 * the fill or outline back on restores them. Kept for the session only, keyed by slide and object.
 */
import type { Stroke } from '@combodeck/core';

const fills = new Map<string, string>();
const strokes = new Map<string, Stroke>();
const key = (slide: string, id: string) => `${slide}/${id}`;

/** Remember `fill` unless it is already "none". */
export function rememberFill(slide: string, id: string, fill: string): void {
  if (fill !== 'none') fills.set(key(slide, id), fill);
}

/** The fill to restore: the remembered one, else `fallback`. */
export function restoredFill(slide: string, id: string, fallback: string): string {
  return fills.get(key(slide, id)) ?? fallback;
}

/** Remember `stroke` unless there is none. */
export function rememberStroke(slide: string, id: string, stroke: Stroke | null): void {
  if (stroke) strokes.set(key(slide, id), stroke);
}

/** The outline to restore: the remembered one, else `fallback`. */
export function restoredStroke(slide: string, id: string, fallback: Stroke): Stroke {
  return strokes.get(key(slide, id)) ?? fallback;
}

/**
 * Outline opacity set while an object has no outline: kept with the remembered outline, so it
 * applies when the outline is turned back on.
 */
export function rememberStrokeOpacity(slide: string, id: string, opacity: number, fallback: Stroke): void {
  const { opacity: _old, ...rest } = restoredStroke(slide, id, fallback);
  strokes.set(key(slide, id), opacity >= 1 ? rest : { ...rest, opacity });
}
