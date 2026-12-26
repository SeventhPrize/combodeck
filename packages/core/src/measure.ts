/**
 * Measuring a drawn object (M24): a closed shape's area and perimeter, an open line's or curve's
 * length. Curves are flattened finely (see `MEASURE_TOLERANCE`), so the numbers are exact to well
 * under a hundredth of a point for anything a slide holds. Pure: no DOM.
 */
import type { Point } from './geometry.ts';
import { flattenPoints, isFillShape, shapePolygons } from './pathfinder.ts';
import { isPlainEllipse, toPathObject } from './paths.ts';
import type { SlideObject } from './schema.ts';

/** Largest distance (points) between a curve and the polygon measured in its place. */
export const MEASURE_TOLERANCE = 0.002;

export type Measurement =
  | {
      kind: 'closed';
      /** Square points; holes are taken out. */
      area: number;
      /** Points: the length of every outline the shape draws (holes included). */
      perimeter: number;
    }
  | {
      kind: 'open';
      /** Points, along the line or curve. */
      length: number;
    };

/** Length of a polyline; `closed` adds the edge back to the first point. */
export function polylineLength(pts: readonly Point[], closed = false): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  if (closed && pts.length > 2) total += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y);
  return total;
}

/** Shoelace area of a ring given as [x, y] pairs (the first pair may repeat at the end). */
function ringArea(r: readonly (readonly number[])[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i]!;
    const [x2, y2] = r[(i + 1) % r.length]!;
    s += x1! * y2! - x2! * y1!;
  }
  return Math.abs(s) / 2;
}

/**
 * What the measure tool reports for `o`: area and perimeter for a closed shape (rectangle, oval,
 * preset shape, closed path), length for a line, connector or open path. Null for anything else
 * (text, pictures, tables, groups).
 */
export function measureObject(o: SlideObject): Measurement | null {
  if (o.type === 'line') return { kind: 'open', length: Math.hypot(o.x2 - o.x1, o.y2 - o.y1) };
  if (o.type === 'connector') return { kind: 'open', length: polylineLength(o.points) };
  if (o.type === 'path' && !o.closed) return { kind: 'open', length: polylineLength(flattenPoints(o.points, false, o.smooth, MEASURE_TOLERANCE)) };
  if (o.type === 'ellipse' && isPlainEllipse(o)) {
    // The true ellipse (exports draw it with four Bézier arcs, within 0.03% of it).
    const a = o.width / 2;
    const b = o.height / 2;
    const n = 4096;
    const pts = Array.from({ length: n }, (_, i) => ({ x: a * Math.cos((2 * Math.PI * i) / n), y: b * Math.sin((2 * Math.PI * i) / n) }));
    // A fine inscribed polygon falls short of the curve by a known factor; scale it back.
    const shortfall = 1 - (Math.PI / n) ** 2 / 6;
    return { kind: 'closed', area: Math.PI * a * b, perimeter: polylineLength(pts, true) / shortfall };
  }
  if (!isFillShape(o)) return null;
  const p = o.type === 'path' ? o : toPathObject(o);
  const rings = [flattenPoints(p.points, true, p.smooth, MEASURE_TOLERANCE), ...(p.contours ?? []).map((c) => flattenPoints(c, true, false, MEASURE_TOLERANCE))].filter(
    (r) => r.length >= 3,
  );
  const perimeter = rings.reduce((s, r) => s + polylineLength(r, true), 0);
  // The filled area, as the fill draws it (even-odd or nonzero), from the pathfinder's polygons.
  const area = shapePolygons(o, MEASURE_TOLERANCE).reduce((s, poly) => s + ringArea(poly[0] ?? []) - poly.slice(1).reduce((h, hole) => h + ringArea(hole), 0), 0);
  return { kind: 'closed', area, perimeter };
}
