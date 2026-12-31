/**
 * Illustrator-style vector operations (decision 0027): outlines flattened to polygons, pathfinder
 * (unite, intersect, subtract, exclude), outline stroke, and SVG path data read into path points.
 * Pure: no DOM. Curves become polygons finer than `TOLERANCE` points, so the results are exact to
 * well under a printer's dot.
 */
import polygonClipping, { type Geom, type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { CommandError } from './commands.ts';
import { rotatePoint, type Point } from './geometry.ts';
import { pathCorners, smoothSegments, simplifyPoints, toPathObject } from './paths.ts';
import { dashArray, type Arrowhead, type Ellipse, type PathObject, type PathPoint, type Rect, type ShapeObject, type SlideObject, type Stroke } from './schema.ts';

/** Largest distance (points) between a curve and the polygon standing for it. */
export const TOLERANCE = 0.05;

// --- flattening ----------------------------------------------------------------------------------

/** Points along a cubic Bézier (after `a`, `d` included), subdivided until flat. */
function flattenCubic(a: Point, b: Point, c: Point, d: Point, out: Point[], tol = TOLERANCE, depth = 0): void {
  // Flat when both control points are within `tol` of the chord.
  const dx = d.x - a.x;
  const dy = d.y - a.y;
  const len = Math.hypot(dx, dy);
  const dist = (p: Point) => (len < 1e-9 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len);
  if (depth > 16 || Math.max(dist(b), dist(c)) <= tol) {
    out.push(d);
    return;
  }
  const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const ab = mid(a, b);
  const bc = mid(b, c);
  const cd = mid(c, d);
  const abc = mid(ab, bc);
  const bcd = mid(bc, cd);
  const m = mid(abc, bcd);
  flattenCubic(a, ab, abc, m, out, tol, depth + 1);
  flattenCubic(m, bcd, cd, d, out, tol, depth + 1);
}

/** Points along a circular arc around `c` from `from` to `to` (the shorter way, `to` included). */
function flattenArc(c: Point, r: number, from: Point, to: Point, out: Point[], tol = TOLERANCE): void {
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  let sweep = Math.atan2(to.y - c.y, to.x - c.x) - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const step = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tol / Math.max(r, tol))));
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-3)));
  for (let i = 1; i <= n; i++) {
    const t = a0 + (sweep * i) / n;
    out.push(i === n ? to : { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) });
  }
}

/** A path's outline as a polyline (closed ones without the repeated first point), drawn as `pathData` draws it. */
export function flattenPoints(points: readonly PathPoint[], closed: boolean, smooth: boolean, tol = TOLERANCE): Point[] {
  if (points.length < 2) return points.map((p) => ({ x: p.x, y: p.y }));
  const out: Point[] = [];
  if (smooth) {
    const segments = smoothSegments(points, closed);
    out.push(segments[0]![0]);
    for (const [a, b, c, d] of segments) flattenCubic(a, b, c, d, out, tol);
  } else {
    const n = points.length;
    const corners = pathCorners(points, closed);
    out.push(corners[0]!.out);
    const visit = (from: number, i: number) => {
      const k = corners[i]!;
      const a = points[from]!;
      const b = points[i]!;
      const start = out[out.length - 1]!;
      if (a.out || b.in) flattenCubic(start, a.out ?? a, b.in ?? b, k.in, out, tol);
      else out.push(k.in);
      if (k.arc) flattenArc(k.arc.center, k.arc.r, k.in, k.out, out, tol);
    };
    for (let i = 1; i < n; i++) visit(i - 1, i);
    if (closed) visit(n - 1, 0);
  }
  // Drop repeats (and the closing copy of the first point).
  const clean: Point[] = [];
  for (const p of out) {
    const q = clean[clean.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9) clean.push({ x: p.x, y: p.y });
  }
  if (closed && clean.length > 1 && Math.hypot(clean[0]!.x - clean.at(-1)!.x, clean[0]!.y - clean.at(-1)!.y) < 1e-9) clean.pop();
  return clean;
}

/** Objects pathfinder can combine: closed shapes. */
export type FillShape = Rect | Ellipse | ShapeObject | PathObject;
export const isFillShape = (o: SlideObject): o is FillShape => o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path';

const ring = (pts: readonly Point[]): Ring => {
  const r: Ring = pts.map((p) => [p.x, p.y]);
  if (r.length) r.push([r[0]![0], r[0]![1]]);
  return r;
};

/** Grids (pt) that coordinates are snapped to when a Boolean operation fails on the exact ones. */
const SNAP_GRIDS = [1 / 1024, 1 / 128, 1 / 16];

/** A ring on a grid, without repeated points; null when fewer than three distinct points are left. */
function snapRing(r: Ring, grid: number): Ring | null {
  const out: Ring = [];
  for (const [x, y] of r) {
    const p: [number, number] = [Math.round(x / grid) * grid, Math.round(y / grid) * grid];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (first && last && out.length > 1 && first[0] === last[0] && first[1] === last[1]) out.pop();
  if (out.length < 3) return null;
  out.push([out[0]![0], out[0]![1]]);
  return out;
}

function snapPolygon(p: Polygon, grid: number): Polygon | null {
  const outer = p[0] ? snapRing(p[0], grid) : null;
  if (!outer) return null;
  const holes: Ring[] = [];
  for (const h of p.slice(1)) {
    const s = snapRing(h, grid);
    if (s) holes.push(s);
  }
  return [outer, ...holes];
}

function snapGeom(g: Geom, grid: number): MultiPolygon {
  const polygons = (typeof g[0]?.[0]?.[0] === 'number' ? [g] : g) as MultiPolygon;
  const out: MultiPolygon = [];
  for (const p of polygons) {
    const s = snapPolygon(p, grid);
    if (s) out.push(s);
  }
  return out;
}

/**
 * A Boolean operation on areas. polygon-clipping can fail on floating-point near misses (tiny
 * edges that almost overlap, as round corners a fraction of a point wide make); the operation is
 * then retried with every coordinate snapped to a finer-than-visible grid, then coarser ones. If
 * all fail, the command stops with a message rather than an unexplained error.
 */
function clip(op: 'union' | 'intersection' | 'difference' | 'xor', first: Geom, ...rest: Geom[]): MultiPolygon {
  try {
    return polygonClipping[op](first, ...rest);
  } catch {
    for (const grid of SNAP_GRIDS) {
      try {
        return polygonClipping[op](snapGeom(first, grid), ...rest.map((g) => snapGeom(g, grid)));
      } catch {
        // try the next, coarser grid
      }
    }
  }
  throw new CommandError('This outline is too intricate to work out. Simplify the shape and try again.');
}

/** A closed shape's area as polygons (an open path is closed, as its fill is). */
export function shapePolygons(o: FillShape, tol = TOLERANCE): MultiPolygon {
  const p = o.type === 'path' ? o : toPathObject(o);
  const rings = [flattenPoints(p.points, true, p.smooth, tol), ...(p.contours ?? []).map((c) => flattenPoints(c, true, false, tol))].filter((r) => r.length >= 3);
  if (!rings.length) return [];
  if (p.type === 'path' && p.fillRule === 'nonzero') return nonzeroArea(rings);
  // Even-odd: XOR of the outlines (a ring inside another is a hole).
  return rings.slice(1).reduce<MultiPolygon>((acc, r) => clip('xor', acc, [ring(r)]), [[ring(rings[0]!)]]);
}

/**
 * Nonzero filling, as fonts outline letters: the outlines turning the way the largest one does are
 * filled, and those turning the other way cut holes (exact unless a hole overlaps another letter).
 */
function nonzeroArea(rings: readonly Point[][]): MultiPolygon {
  const signed = (r: readonly Point[]) => r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0);
  const areas = rings.map(signed);
  const main = areas.reduce((best, a) => (Math.abs(a) > Math.abs(best) ? a : best), 0);
  const filled = rings.filter((_, i) => Math.sign(areas[i]!) === Math.sign(main)).map((r) => [ring(r)] as Polygon);
  const holes = rings.filter((_, i) => Math.sign(areas[i]!) !== Math.sign(main)).map((r) => [ring(r)] as Polygon);
  const body = clip('union', filled[0]!, ...filled.slice(1));
  return holes.length ? clip('difference', body, ...holes) : body;
}

// --- pathfinder ----------------------------------------------------------------------------------

export const PATHFINDER_OPS = ['unite', 'intersect', 'subtract', 'exclude'] as const;
export type PathfinderOp = (typeof PATHFINDER_OPS)[number];

/**
 * Combine areas, back to front: `unite` (all of them), `intersect` (where all overlap), `subtract`
 * (the back one minus every one in front, Illustrator's Minus Front), `exclude` (where an odd
 * number overlap).
 */
export function combineAreas(op: PathfinderOp, areas: readonly MultiPolygon[]): MultiPolygon {
  const [first, ...rest] = areas;
  if (!first) return [];
  if (!rest.length) return first;
  switch (op) {
    case 'unite':
      return clip('union', first, ...rest);
    case 'intersect':
      return clip('intersection', first, ...rest);
    case 'subtract':
      return clip('difference', first, ...rest);
    case 'exclude':
      return clip('xor', first, ...rest);
  }
}

/** Polygons as path outlines: the largest outline first, then the rest as contours. Null when empty. */
export function areaToPath(area: MultiPolygon): Pick<PathObject, 'points' | 'contours'> | null {
  const outlines = area
    .flatMap((poly) => poly)
    .map((r) => simplifyPoints(r.slice(0, -1).map(([x, y]) => ({ x, y })), TOLERANCE / 2))
    .filter((r) => r.length >= 3);
  if (!outlines.length) return null;
  const size = (r: readonly Point[]) => Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0));
  const order = outlines.map((r, i) => [size(r), i] as const).sort((a, b) => b[0] - a[0]);
  const [main, ...others] = order.map(([, i]) => outlines[i]!);
  return { points: main!, ...(others.length ? { contours: others } : {}) };
}

// --- outline stroke -----------------------------------------------------------------------------

/** Arrowhead length and half-width in points for a stroke of width `w` (as drawn), times `scale` (the object's `arrowSize`). */
export function arrowSize(w: number, scale = 1): { length: number; halfWidth: number } {
  const length = (3 * w + 4) * scale;
  return { length, halfWidth: length * 0.45 };
}

/** How far the stroke stops short of an end with this arrowhead, so it does not poke through. */
export function arrowInset(kind: Arrowhead, w: number, scale = 1): number {
  const { length } = arrowSize(w, scale);
  if (kind === 'triangle') return length * 0.8;
  if (kind === 'circle') return length / 3;
  return 0;
}

function circle(c: Point, r: number, tol = TOLERANCE): Polygon {
  const step = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tol / Math.max(r, tol))));
  const n = Math.max(8, Math.ceil((2 * Math.PI) / Math.max(step, 1e-3)));
  return [ring(Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) })))];
}

/** Cut a polyline into its dashes (open pieces). */
export function dashPieces(pts: readonly Point[], closed: boolean, pattern: readonly number[]): Point[][] {
  const path = closed ? [...pts, pts[0]!] : [...pts];
  const total = pattern.reduce((a, b) => a + b, 0);
  if (total <= 0) return [path];
  const pieces: Point[][] = [];
  let k = 0;
  let left = pattern[0]!;
  let on = true;
  let current: Point[] = [path[0]!];
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1]!;
    const b = path[i]!;
    let seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (seg > left) {
      const t = left / seg;
      const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (on) {
        current.push(m);
        pieces.push(current);
      }
      current = [m];
      seg -= left;
      a = m;
      on = !on;
      k = (k + 1) % pattern.length;
      left = pattern[k]!;
    }
    left -= seg;
    if (on) current.push(b);
  }
  if (on && current.length > 1) pieces.push(current);
  return pieces.filter((p) => p.length > 1);
}

/**
 * The area a stroke covers along a polyline: a quad per segment, the joins and the caps (dashes
 * cut first). SVG's default miter limit (4) applies.
 */
export function strokeArea(pts: readonly Point[], closed: boolean, stroke: Pick<Stroke, 'width' | 'cap' | 'join' | 'dash'>, tol = TOLERANCE): MultiPolygon {
  const hw = stroke.width / 2;
  if (hw <= 0 || pts.length < 2) return [];
  const dash = dashArray(stroke as Stroke);
  const pieces: { pts: Point[]; closed: boolean }[] = dash ? dashPieces(pts, closed, dash).map((p) => ({ pts: p, closed: false })) : [{ pts: [...pts], closed }];
  const polys: Polygon[] = [];
  for (const piece of pieces) {
    const p = piece.pts;
    const n = p.length;
    const dir = (a: Point, b: Point) => {
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    };
    const segs = piece.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      let a = p[i]!;
      let b = p[(i + 1) % n]!;
      const d = dir(a, b);
      if (!piece.closed && stroke.cap === 'square') {
        if (i === 0) a = { x: a.x - d.x * hw, y: a.y - d.y * hw };
        if (i === segs - 1) b = { x: b.x + d.x * hw, y: b.y + d.y * hw };
      }
      const nx = -d.y * hw;
      const ny = d.x * hw;
      polys.push([ring([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }])]);
    }
    // Joins at inner vertices (every vertex of a closed piece).
    const first = piece.closed ? 0 : 1;
    const last = piece.closed ? n : n - 1;
    for (let i = first; i < last; i++) {
      const v = p[i]!;
      const d1 = dir(p[(i - 1 + n) % n]!, v);
      const d2 = dir(v, p[(i + 1) % n]!);
      const cross = d1.x * d2.y - d1.y * d2.x;
      const cos = d1.x * d2.x + d1.y * d2.y;
      if (Math.abs(cross) < 1e-9 && cos > 0) continue; // straight on
      if (stroke.join === 'round' && Math.acos(Math.max(-1, Math.min(1, cos))) > 0.2) {
        polys.push(circle(v, hw, tol));
        continue;
      }
      // The outer side is away from the turn.
      const s = cross > 0 ? -1 : 1;
      const o1 = { x: v.x - d1.y * hw * s, y: v.y + d1.x * hw * s };
      const o2 = { x: v.x - d2.y * hw * s, y: v.y + d2.x * hw * s };
      const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2; // half the turning angle
      const miter = 1 / Math.cos(half);
      if (stroke.join === 'miter' && miter <= 4) {
        const bx = (o1.x + o2.x) / 2 - v.x;
        const by = (o1.y + o2.y) / 2 - v.y;
        const bl = Math.hypot(bx, by) || 1;
        const tip = { x: v.x + (bx / bl) * hw * miter, y: v.y + (by / bl) * hw * miter };
        polys.push([ring([v, o1, tip, o2])]);
      } else polys.push([ring([v, o1, o2])]);
    }
    if (!piece.closed && stroke.cap === 'round') {
      polys.push(circle(p[0]!, hw, tol));
      polys.push(circle(p[n - 1]!, hw, tol));
    }
  }
  if (!polys.length) return [];
  return clip('union', polys[0]!, ...polys.slice(1));
}

/** The area of an arrowhead at `tip` pointing along unit vector `u`. */
function arrowArea(kind: Arrowhead, tip: Point, u: Point, w: number, scale = 1): MultiPolygon {
  const { length, halfWidth } = arrowSize(w, scale);
  const base = { x: tip.x - u.x * length, y: tip.y - u.y * length };
  const left = { x: base.x - u.y * halfWidth, y: base.y + u.x * halfWidth };
  const right = { x: base.x + u.y * halfWidth, y: base.y - u.x * halfWidth };
  switch (kind) {
    case 'triangle':
      return [[ring([tip, left, right])]];
    case 'circle':
      return [circle({ x: tip.x - (u.x * length) / 3, y: tip.y - (u.y * length) / 3 }, length / 3)];
    case 'open':
      return strokeArea([left, tip, right], false, { width: w, cap: 'round', join: 'round', dash: 'solid' });
    case 'none':
      return [];
  }
}

/** Points with their Bézier handles, for pulling an end in. */
type Handled = PathPoint;

/** The area an object's stroke covers, arrowheads included; null when it has no stroke. */
export function outlineStrokeArea(o: SlideObject): MultiPolygon | null {
  let points: Handled[];
  let closed: boolean;
  let smooth = false;
  let stroke: Stroke | null;
  let arrows: [Arrowhead, Arrowhead] = ['none', 'none'];
  const scale = 'arrowSize' in o ? (o.arrowSize ?? 1) : 1;
  let extra: MultiPolygon[] = [];
  if (o.type === 'line') {
    points = [
      { x: o.x1, y: o.y1 },
      { x: o.x2, y: o.y2 },
    ];
    closed = false;
    stroke = o.stroke;
    arrows = [o.startArrow, o.endArrow];
  } else if (o.type === 'connector') {
    points = o.points;
    closed = false;
    stroke = o.stroke;
    arrows = [o.startArrow, o.endArrow];
  } else if (o.type === 'path') {
    points = o.points;
    closed = o.closed;
    smooth = o.smooth;
    stroke = o.stroke;
    if (!o.closed) arrows = [o.startArrow, o.endArrow];
    if (o.stroke && o.contours) extra = o.contours.map((c) => strokeArea(flattenPoints(c, true, false), true, o.stroke!));
  } else if (o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape') {
    const p = toPathObject(o);
    points = p.points;
    closed = p.closed; // an open arc (decision 0037) is not
    stroke = o.stroke;
    if (o.stroke && p.contours) extra = p.contours.map((c) => strokeArea(flattenPoints(c, true, false), true, o.stroke!));
  } else return null;
  if (!stroke || stroke.width <= 0) return null;
  const w = stroke.width;
  // Pull the ends in under the arrowheads, as the drawing does.
  const body = points.map((p) => ({ ...p }));
  const ends: { tip: Point; u: Point; kind: Arrowhead }[] = [];
  if (!closed && body.length >= 2) {
    const n = body.length;
    const toward = (i: number, j: number) => (i === 0 ? (body[i]!.out ?? body[j]!.in ?? body[j]!) : (body[i]!.in ?? body[j]!.out ?? body[j]!));
    const unit = (a: Point, b: Point) => {
      const l = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      return { x: (a.x - b.x) / l, y: (a.y - b.y) / l };
    };
    ends.push({ tip: { ...points[0]! }, u: unit(points[0]!, toward(0, 1)), kind: arrows[0] });
    ends.push({ tip: { ...points[n - 1]! }, u: unit(points[n - 1]!, toward(n - 1, n - 2)), kind: arrows[1] });
    const pull = (i: number, j: number, d: number) => {
      const a = body[i]!;
      const b = toward(i, j);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-9 || d <= 0) return;
      const k = Math.min(d, len / 2) / len;
      a.x += (b.x - a.x) * k;
      a.y += (b.y - a.y) * k;
    };
    pull(0, 1, arrowInset(arrows[0], w, scale));
    pull(n - 1, n - 2, arrowInset(arrows[1], w, scale));
  }
  const parts = [strokeArea(flattenPoints(body, closed, smooth), closed, stroke), ...extra, ...ends.map((e) => arrowArea(e.kind, e.tip, e.u, w, scale))].filter((a) => a.length);
  if (!parts.length) return [];
  return parts.length === 1 ? parts[0]! : clip('union', parts[0]!, ...parts.slice(1));
}

// --- SVG path data --------------------------------------------------------------------------------

/**
 * SVG path data (`M L H V C S Q T Z`, absolute or relative; arcs become lines) as closed outlines
 * of path points with Bézier handles. Used for letters converted to outlines.
 */
export function svgPathToContours(d: string, transform: (p: Point) => Point = (p) => p): PathPoint[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const contours: PathPoint[][] = [];
  let current: PathPoint[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrl: Point | null = null;
  let lastQuad: Point | null = null;
  const num = () => Number(tokens[i++]);
  const T = (p: Point) => transform(p);
  const finish = () => {
    // A closing point on top of the first merges into it.
    if (current.length > 1) {
      const a = current[0]!;
      const b = current[current.length - 1]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) {
        if (b.in) a.in = b.in;
        current.pop();
      }
    }
    if (current.length >= 2) contours.push(current);
    current = [];
  };
  const lineTo = (nx: number, ny: number) => {
    x = nx;
    y = ny;
    current.push(T({ x, y }));
    lastCtrl = lastQuad = null;
  };
  const cubicTo = (c1: Point, c2: Point, nx: number, ny: number) => {
    const prev = current[current.length - 1];
    if (prev) prev.out = T(c1);
    x = nx;
    y = ny;
    current.push({ ...T({ x, y }), in: T(c2) });
    lastCtrl = c2;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) cmd = tokens[i++]!;
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': {
        finish();
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        current.push(T({ x, y }));
        lastCtrl = lastQuad = null;
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
        lineTo(ox + num(), oy + num());
        break;
      case 'H':
        lineTo(ox + num(), y);
        break;
      case 'V':
        lineTo(x, oy + num());
        break;
      case 'C': {
        const c1 = { x: ox + num(), y: oy + num() };
        const c2 = { x: ox + num(), y: oy + num() };
        cubicTo(c1, c2, ox + num(), oy + num());
        lastQuad = null;
        break;
      }
      case 'S': {
        // (Set in the helpers above, which the compiler does not follow.)
        const lc = lastCtrl as Point | null;
        const c1: Point = lc ? { x: 2 * x - lc.x, y: 2 * y - lc.y } : { x, y };
        const c2 = { x: ox + num(), y: oy + num() };
        cubicTo(c1, c2, ox + num(), oy + num());
        lastQuad = null;
        break;
      }
      case 'Q':
      case 'T': {
        const lq = lastQuad as Point | null;
        const q: Point = cmd.toUpperCase() === 'Q' ? { x: ox + num(), y: oy + num() } : lq ? { x: 2 * x - lq.x, y: 2 * y - lq.y } : { x, y };
        const nx = ox + num();
        const ny = oy + num();
        // A quadratic is a cubic with controls 2/3 of the way to its control point.
        const c1 = { x: x + ((q.x - x) * 2) / 3, y: y + ((q.y - y) * 2) / 3 };
        const c2 = { x: nx + ((q.x - nx) * 2) / 3, y: ny + ((q.y - ny) * 2) / 3 };
        cubicTo(c1, c2, nx, ny);
        lastQuad = q;
        lastCtrl = null;
        break;
      }
      case 'A': {
        i += 5;
        lineTo(ox + num(), oy + num());
        break;
      }
      case 'Z':
        x = sx;
        y = sy;
        finish();
        lastCtrl = lastQuad = null;
        break;
      default:
        i++;
    }
  }
  finish();
  return contours;
}

/** Rotate path points (handles too) about `c` by `deg` degrees. */
export function rotatePathPoints(points: readonly PathPoint[], c: Point, deg: number): PathPoint[] {
  return points.map((p) => ({ ...p, ...rotatePoint(p, c, deg), ...(p.in ? { in: rotatePoint(p.in, c, deg) } : {}), ...(p.out ? { out: rotatePoint(p.out, c, deg) } : {}) }));
}
