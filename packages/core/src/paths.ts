/**
 * Paths and connectors (decision 0015): SVG geometry for polygons with per-vertex corner rounding
 * and smooth freehand strokes, presets (regular polygons, block arrows), stroke simplification, and
 * connector routing. Pure: no DOM.
 */
import { boxCenter, boxToSlide, flipDirection, rotatePoint, slideToBox, type Box, type Point } from './geometry.ts';
import { objectFrame } from './transform.ts';
import { walkObjects, type Anchor, type ArrowDirection, type ConnectorObject, type Deck, type Ellipse, type PathObject, type PathPoint, type Rect, type ShapeObject, type SlideObject } from './schema.ts';

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
const pt = (p: Point) => `${fmt(p.x)} ${fmt(p.y)}`;

/** The SVG path data of a path object's outline. */
export function pathData(points: readonly PathPoint[], closed: boolean, smooth: boolean): string {
  if (points.length < 2) return '';
  return smooth ? smoothData(points, closed) : cornerData(points, closed);
}

/** Whether the segment from point `a` to point `b` is a Bézier curve. */
export function isCurved(a: PathPoint, b: PathPoint): boolean {
  return !!(a.out || b.in);
}

/**
 * Straight segments and Bézier curves; each vertex between two straight segments is rounded by its
 * `r` (limited so neighbouring arcs never overlap).
 */
/** Where a vertex's rounding starts (`in`) and ends (`out`), with the arc between them (centre included). */
export interface PathCorner {
  in: Point;
  out: Point;
  arc?: { r: number; sweep: 0 | 1; center: Point };
}

/** The rounded corners of a path's vertices, as `cornerData` draws them. */
export function pathCorners(points: readonly PathPoint[], closed: boolean): PathCorner[] {
  const n = points.length;
  const corner = (i: number): PathCorner => {
    const c = points[i]!;
    const r = c.r ?? 0;
    const atEnd = !closed && (i === 0 || i === n - 1);
    if (r <= 0 || atEnd || n < 3) return { in: c, out: c };
    const p = points[(i - 1 + n) % n]!;
    const q = points[(i + 1) % n]!;
    if (isCurved(p, c) || isCurved(c, q)) return { in: c, out: c };
    const l1 = Math.hypot(p.x - c.x, p.y - c.y);
    const l2 = Math.hypot(q.x - c.x, q.y - c.y);
    if (l1 < 1e-9 || l2 < 1e-9) return { in: c, out: c };
    const u1 = { x: (p.x - c.x) / l1, y: (p.y - c.y) / l1 };
    const u2 = { x: (q.x - c.x) / l2, y: (q.y - c.y) / l2 };
    const cos = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
    const angle = Math.acos(cos); // interior angle at the vertex
    if (angle < 1e-3 || Math.PI - angle < 1e-3) return { in: c, out: c };
    const tanHalf = Math.tan(angle / 2);
    // Each neighbour gets at most half of the shared edge.
    const t = Math.min(r / tanHalf, l1 / 2, l2 / 2);
    const radius = t * tanHalf;
    const turn = (c.x - p.x) * (q.y - c.y) - (c.y - p.y) * (q.x - c.x);
    // The centre lies on the bisector, radius / sin(angle / 2) from the vertex.
    const bx = u1.x + u2.x;
    const by = u1.y + u2.y;
    const bl = Math.hypot(bx, by) || 1;
    const d = radius / Math.sin(angle / 2);
    return {
      in: { x: c.x + u1.x * t, y: c.y + u1.y * t },
      out: { x: c.x + u2.x * t, y: c.y + u2.y * t },
      arc: { r: radius, sweep: turn > 0 ? 1 : 0, center: { x: c.x + (bx / bl) * d, y: c.y + (by / bl) * d } },
    };
  };
  return points.map((_, i) => corner(i));
}

function cornerData(points: readonly PathPoint[], closed: boolean): string {
  const n = points.length;
  const corners = pathCorners(points, closed);
  const parts = [`M ${pt(corners[0]!.out)}`];
  const visit = (from: number, i: number) => {
    const k = corners[i]!;
    const a = points[from]!;
    const b = points[i]!;
    if (isCurved(a, b)) parts.push(`C ${pt(a.out ?? a)} ${pt(b.in ?? b)} ${pt(k.in)}`);
    else parts.push(`L ${pt(k.in)}`);
    if (k.arc) parts.push(`A ${fmt(k.arc.r)} ${fmt(k.arc.r)} 0 0 ${k.arc.sweep} ${pt(k.out)}`);
  };
  for (let i = 1; i < n; i++) visit(i - 1, i);
  if (closed) {
    visit(n - 1, 0);
    parts.push('Z');
  }
  return parts.join(' ');
}

/** The cubic Béziers (`[from, c1, c2, to]`) of a Catmull–Rom curve through the points. */
export function smoothSegments(points: readonly Point[], closed: boolean): [Point, Point, Point, Point][] {
  const n = points.length;
  const at = (i: number): Point => (closed ? points[(i + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!);
  const out: [Point, Point, Point, Point][] = [];
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    out.push([p1, { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, p2]);
  }
  return out;
}

/** A Catmull–Rom curve through the points, as cubic Béziers. */
function smoothData(points: readonly Point[], closed: boolean): string {
  const parts = [`M ${pt(points[0]!)}`];
  for (const [, c1, c2, p2] of smoothSegments(points, closed)) parts.push(`C ${pt(c1)} ${pt(c2)} ${pt(p2)}`);
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/** The SVG path data of a path with holes and islands (decision 0027): every outline, each closed. */
export function compoundPathData(o: Pick<PathObject, 'points' | 'closed' | 'smooth' | 'contours'>): string {
  const main = pathData(o.points, o.closed, o.smooth);
  if (!o.contours?.length) return main;
  return [main, ...o.contours.map((c) => pathData(c, true, false))].join(' ');
}

/** Ramer–Douglas–Peucker: drop points closer than `tolerance` to the simplified line. */
export function simplifyPoints(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points.map((p) => ({ x: p.x, y: p.y }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const pa = points[a]!;
    const pb = points[b]!;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy);
    let worst = -1;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const p = points[i]!;
      const d = len < 1e-9 ? Math.hypot(p.x - pa.x, p.y - pa.y) : Math.abs(dy * p.x - dx * p.y + pb.x * pa.y - pb.y * pa.x) / len;
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > tolerance && index > 0) {
      keep[index] = true;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => ({ x: p.x, y: p.y }));
}

/**
 * Width over height of the box a regular polygon with `sides` vertices fills (first vertex at the
 * top). A star's outer points make the same polygon, so it shares the ratio.
 */
export function regularAspect(sides: number): number {
  const n = Math.max(3, Math.round(sides));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    xs.push(Math.cos(a));
    ys.push(Math.sin(a));
  }
  return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
}

/**
 * The width-over-height ratio `o` keeps when it is drawn or resized: a polygon or star that is
 * regular (the default) keeps its natural proportions. Null for every other object.
 */
export function keptAspect(o: SlideObject | Pick<ShapeObject, 'type' | 'kind' | 'sides' | 'regular'>): number | null {
  if (o.type !== 'shape' || (o.kind !== 'polygon' && o.kind !== 'star') || o.regular === false) return null;
  return regularAspect(o.sides ?? (o.kind === 'star' ? SHAPE_DEFAULTS.starPoints : SHAPE_DEFAULTS.polygonSides));
}

/** A regular polygon with `sides` vertices inscribed in `box` (stretched to it), first vertex at the top. */
export function regularPolygon(sides: number, box: Box, radius = 0): PathPoint[] {
  const n = Math.max(3, Math.round(sides));
  const c = boxCenter(box);
  const raw = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  // Stretch the vertices to fill the box exactly (an odd polygon is not symmetric top to bottom).
  const minX = Math.min(...raw.map((p) => p.x));
  const maxX = Math.max(...raw.map((p) => p.x));
  const minY = Math.min(...raw.map((p) => p.y));
  const maxY = Math.max(...raw.map((p) => p.y));
  return raw.map((p) => ({
    x: box.x + ((p.x - minX) / (maxX - minX || 1)) * box.width,
    y: box.y + ((p.y - minY) / (maxY - minY || 1)) * box.height,
    ...(radius > 0 ? { r: radius } : {}),
  })).map((p) => (box.rotation ? { ...p, ...rotatePoint(p, c, box.rotation) } : p));
}

// --- editing points (decision 0019) -------------------------------------------------------------

/** Move point `i` to `to`; its control points move with it. */
export function movePathPoint(points: readonly PathPoint[], i: number, to: Point): PathPoint[] {
  return points.map((q, j) => {
    if (j !== i) return q;
    const dx = to.x - q.x;
    const dy = to.y - q.y;
    return { ...q, x: to.x, y: to.y, ...(q.in ? { in: { x: q.in.x + dx, y: q.in.y + dy } } : {}), ...(q.out ? { out: { x: q.out.x + dx, y: q.out.y + dy } } : {}) };
  });
}

/**
 * Move control point `which` of point `i` to `to`. With `symmetric`, the other control point (if
 * any) turns to stay opposite, keeping its length, so the curve stays smooth through the point.
 */
export function movePathControl(points: readonly PathPoint[], i: number, which: 'in' | 'out', to: Point, symmetric: boolean): PathPoint[] {
  return points.map((q, j) => {
    if (j !== i) return q;
    const next: PathPoint = { ...q, [which]: { x: to.x, y: to.y } };
    const other = which === 'in' ? 'out' : 'in';
    const o = q[other];
    const len = Math.hypot(to.x - q.x, to.y - q.y);
    if (symmetric && o && len > 1e-9) {
      const k = Math.hypot(o.x - q.x, o.y - q.y) / len;
      next[other] = { x: q.x - (to.x - q.x) * k, y: q.y - (to.y - q.y) * k };
    }
    return next;
  });
}

/**
 * Make point `i` smooth: control points along the line through its neighbours, each a third of
 * the way to its neighbour (an open path's end gets only the one it can use). A corner radius goes.
 */
export function smoothPathPoint(points: readonly PathPoint[], i: number, closed: boolean): PathPoint[] {
  const n = points.length;
  const c = points[i]!;
  const prev = closed || i > 0 ? points[(i - 1 + n) % n]! : null;
  const next = closed || i < n - 1 ? points[(i + 1) % n]! : null;
  const a = prev ?? c;
  const b = next ?? c;
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return [...points];
  dx /= len;
  dy /= len;
  const { r: _r, in: _in, out: _out, ...rest } = c;
  const smooth: PathPoint = { ...rest };
  if (prev) {
    const l = Math.hypot(prev.x - c.x, prev.y - c.y) / 3;
    smooth.in = { x: c.x - dx * l, y: c.y - dy * l };
  }
  if (next) {
    const l = Math.hypot(next.x - c.x, next.y - c.y) / 3;
    smooth.out = { x: c.x + dx * l, y: c.y + dy * l };
  }
  return points.map((q, j) => (j === i ? smooth : q));
}

/**
 * Add a point on the outline where it passes nearest `p`. A straight segment gets a plain point; a
 * curve is split there, so its shape does not change. Returns the new points and the new point's
 * index, or null for a path with fewer than two points.
 */
export function insertPathPoint(points: readonly PathPoint[], closed: boolean, p: Point): { points: PathPoint[]; index: number } | null {
  const n = points.length;
  if (n < 2) return null;
  let best: { i: number; t: number; d: number } | null = null;
  const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (isCurved(a, b)) {
      const c1 = a.out ?? a;
      const c2 = b.in ?? b;
      // Sample, then refine around the best sample.
      let t0 = 0;
      let d0 = Infinity;
      const at = (t: number) => lerp(lerp(lerp(a, c1, t), lerp(c1, c2, t), t), lerp(lerp(c1, c2, t), lerp(c2, b, t), t), t);
      for (let k = 0; k <= 64; k++) {
        const q = at(k / 64);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < d0) [t0, d0] = [k / 64, d];
      }
      for (let step = 1 / 128; step > 1e-6; step /= 2) {
        for (const t of [t0 - step, t0 + step]) {
          if (t <= 0 || t >= 1) continue;
          const q = at(t);
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < d0) [t0, d0] = [t, d];
        }
      }
      if (!best || d0 < best.d) best = { i, t: t0, d: d0 };
    } else {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      if (!best || d < best.d) best = { i, t, d };
    }
  }
  if (!best) return null;
  const { i, t } = best;
  const j = (i + 1) % n;
  const a = points[i]!;
  const b = points[j]!;
  const out = points.map((q) => ({ ...q }));
  let added: PathPoint;
  if (isCurved(a, b)) {
    // De Casteljau: the two halves of the curve, meeting at the new point.
    const c1 = a.out ?? a;
    const c2 = b.in ?? b;
    const ab = lerp(a, c1, t);
    const bc = lerp(c1, c2, t);
    const cd = lerp(c2, b, t);
    const abc = lerp(ab, bc, t);
    const bcd = lerp(bc, cd, t);
    const m = lerp(abc, bcd, t);
    out[i] = { ...out[i]!, out: ab };
    out[j] = { ...out[j]!, in: cd };
    added = { x: m.x, y: m.y, in: abc, out: bcd };
  } else added = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  out.splice(i + 1, 0, added);
  return { points: out, index: i + 1 };
}

/** Make point `i` a sharp corner: its control points go. */
export function cornerPathPoint(points: readonly PathPoint[], i: number): PathPoint[] {
  return points.map((q, j) => {
    if (j !== i) return q;
    const { in: _in, out: _out, ...rest } = q;
    return rest;
  });
}

/** Whether vertex `i` can be rounded: a corner between two straight segments, not an open end. */
function roundable(points: readonly PathPoint[], i: number, closed: boolean): { p: PathPoint; c: PathPoint; q: PathPoint } | null {
  const n = points.length;
  if (n < 3 || (!closed && (i === 0 || i === n - 1))) return null;
  const p = points[(i - 1 + n) % n]!;
  const c = points[i]!;
  const q = points[(i + 1) % n]!;
  if (isCurved(p, c) || isCurved(c, q)) return null;
  return { p, c, q };
}

/** The corner geometry of vertex `i`: the inward bisector and how far along it the arc's middle sits per unit of radius. */
function cornerGeometry(points: readonly PathPoint[], i: number, closed: boolean) {
  const v = roundable(points, i, closed);
  if (!v) return null;
  const { p, c, q } = v;
  const reach = cornerReach(p, c, q, 0);
  if (!reach) return null;
  const l1 = Math.hypot(p.x - c.x, p.y - c.y);
  const l2 = Math.hypot(q.x - c.x, q.y - c.y);
  const bx = (p.x - c.x) / l1 + (q.x - c.x) / l2;
  const by = (p.y - c.y) / l1 + (q.y - c.y) / l2;
  const bl = Math.hypot(bx, by);
  // sin(half angle) = tan / sqrt(1 + tan^2).
  const sinHalf = reach.tanHalf / Math.sqrt(1 + reach.tanHalf * reach.tanHalf);
  const perRadius = 1 / sinHalf - 1;
  // Nearly straight corners have nothing to round.
  if (bl < 1e-9 || perRadius < 0.004) return null;
  const maxRadius = (Math.min(l1, l2) / 2) * reach.tanHalf;
  return { c, bisector: { x: bx / bl, y: by / bl }, perRadius, maxRadius };
}

/**
 * Where the rounding handle of vertex `i` goes: on the corner's inward bisector at the middle of
 * the arc, plus `offset` (so it clears the vertex when the corner is sharp). Null when the vertex
 * cannot be rounded (an open end, next to a curve, or nearly straight).
 */
export function cornerHandle(points: readonly PathPoint[], i: number, closed: boolean, offset: number): Point | null {
  const g = cornerGeometry(points, i, closed);
  if (!g) return null;
  const r = Math.min(g.c.r ?? 0, g.maxRadius);
  const d = r * g.perRadius + offset;
  return { x: g.c.x + g.bisector.x * d, y: g.c.y + g.bisector.y * d };
}

/** The corner radius that puts vertex `i`'s rounding handle (see `cornerHandle`) nearest `p`. */
export function cornerRadiusAt(points: readonly PathPoint[], i: number, closed: boolean, offset: number, p: Point): number | null {
  const g = cornerGeometry(points, i, closed);
  if (!g) return null;
  const along = (p.x - g.c.x) * g.bisector.x + (p.y - g.c.y) * g.bisector.y - offset;
  return Math.round(Math.min(Math.max(along / g.perRadius, 0), g.maxRadius) * 100) / 100;
}

/** Defaults of a preset shape's settings (decision 0019). */
export const SHAPE_DEFAULTS = { direction: 'right', polygonSides: 6, starPoints: 5, shaft: 0.5, head: 0.5, inner: 0.5 } as const;

/**
 * An arrow's own frame in an unrotated box: `a` runs along the arrow from the tail, `b` across it
 * from the middle (towards the arrow's left when looking along it).
 */
function arrowFrame(box: Box, direction: ArrowDirection) {
  const horizontal = direction === 'right' || direction === 'left';
  const L = horizontal ? box.width : box.height;
  const T = horizontal ? box.height : box.width;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const toSlide = (a: number, b: number): Point => {
    switch (direction) {
      case 'right':
        return { x: box.x + a, y: cy + b };
      case 'left':
        return { x: right - a, y: cy - b };
      case 'down':
        return { x: cx - b, y: box.y + a };
      case 'up':
        return { x: cx + b, y: bottom - a };
    }
  };
  const toLocal = (p: Point): { a: number; b: number } => {
    switch (direction) {
      case 'right':
        return { a: p.x - box.x, b: p.y - cy };
      case 'left':
        return { a: right - p.x, b: cy - p.y };
      case 'down':
        return { a: p.y - box.y, b: cx - p.x };
      case 'up':
        return { a: bottom - p.y, b: p.x - cx };
    }
  };
  return { L, T, toSlide, toLocal };
}

/** The head length and half the shaft thickness of an arrow `L` long and `T` thick. */
function arrowSizes(L: number, T: number, shaft: number, head: number): { headLength: number; half: number } {
  return { headLength: Math.min(Math.max(head, 0) * T, L), half: (Math.min(Math.max(shaft, 0), 1) * T) / 2 };
}

/**
 * A block arrow filling `box`, pointing `direction`. `shaft` is the shaft's share of the arrow's
 * thickness; `head` is the head's length as a multiple of the thickness (at most the whole length).
 */
export function blockArrow(box: Box, direction: ArrowDirection = 'right', shaft: number = SHAPE_DEFAULTS.shaft, head: number = SHAPE_DEFAULTS.head): PathPoint[] {
  const f = arrowFrame(box, direction);
  const { headLength, half } = arrowSizes(f.L, f.T, shaft, head);
  const base = f.L - headLength;
  const local: [number, number][] = [
    [0, -half],
    [base, -half],
    [base, -f.T / 2],
    [f.L, 0],
    [base, f.T / 2],
    [base, half],
    [0, half],
  ];
  return local.map(([a, b]) => f.toSlide(a, b));
}

/** Unit-circle vertices of a star with `points` points, first at the top, inner radius `inner`. */
function unitStar(points: number, inner: number): Point[] {
  const n = Math.max(3, Math.round(points));
  return Array.from({ length: 2 * n }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / n;
    const r = i % 2 === 0 ? 1 : inner;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
}

/** The stretch that makes a star's outer points fill `box` exactly. */
function starStretch(points: number, box: Box) {
  const outer = unitStar(points, 1).filter((_, i) => i % 2 === 0);
  const minX = Math.min(...outer.map((p) => p.x));
  const maxX = Math.max(...outer.map((p) => p.x));
  const minY = Math.min(...outer.map((p) => p.y));
  const maxY = Math.max(...outer.map((p) => p.y));
  const sx = box.width / (maxX - minX || 1);
  const sy = box.height / (maxY - minY || 1);
  return {
    toSlide: (p: Point): Point => ({ x: box.x + (p.x - minX) * sx, y: box.y + (p.y - minY) * sy }),
    toUnit: (p: Point): Point => ({ x: minX + (p.x - box.x) / (sx || 1), y: minY + (p.y - box.y) / (sy || 1) }),
  };
}

/** A star in an unrotated `box`: its outer points fill the box; `inner` is the inner radius share. */
export function starPoints(points: number, inner: number, box: Box): PathPoint[] {
  const s = starStretch(points, box);
  return unitStar(points, Math.min(Math.max(inner, 0), 1)).map(s.toSlide);
}

/**
 * The vertices of a preset shape in slide coordinates, rotated with it, rounded by its corner
 * radius. A block arrow rounds only the two corners at its butt (vertices 0 and 6), so the head
 * and the shoulders stay sharp.
 */
export function shapePoints(s: ShapeObject): PathPoint[] {
  const box: Box = { x: s.x, y: s.y, width: s.width, height: s.height, rotation: 0 };
  const r = s.cornerRadius;
  const rounds = (i: number) => r > 0 && (s.kind !== 'blockArrow' || i === 0 || i === 6);
  return unrotatedShapePoints(s, box).map((p, i) => ({ ...boxToSlide(s, p), ...(rounds(i) ? { r } : {}) }));
}

function unrotatedShapePoints(s: ShapeObject, box: Box): Point[] {
  switch (s.kind) {
    case 'blockArrow':
      return blockArrow(box, s.direction ?? SHAPE_DEFAULTS.direction, s.shaft ?? SHAPE_DEFAULTS.shaft, s.head ?? SHAPE_DEFAULTS.head);
    case 'polygon':
      return regularPolygon(s.sides ?? SHAPE_DEFAULTS.polygonSides, box);
    case 'star':
      return starPoints(s.sides ?? SHAPE_DEFAULTS.starPoints, s.inner ?? SHAPE_DEFAULTS.inner, box);
  }
}

/** The SVG path data of a preset shape. */
export function shapeData(s: ShapeObject): string {
  return pathData(shapePoints(s), true, false);
}

/**
 * How far from vertex `c` a corner of radius `r` starts along its edges (the same limit as the
 * drawing: at most half of either edge), with the tangent of half the corner's angle.
 */
function cornerReach(p: Point, c: Point, q: Point, r: number): { t: number; tanHalf: number } | null {
  const l1 = Math.hypot(p.x - c.x, p.y - c.y);
  const l2 = Math.hypot(q.x - c.x, q.y - c.y);
  if (l1 < 1e-9 || l2 < 1e-9) return null;
  const cos = Math.max(-1, Math.min(1, ((p.x - c.x) * (q.x - c.x) + (p.y - c.y) * (q.y - c.y)) / (l1 * l2)));
  const angle = Math.acos(cos);
  if (angle < 1e-3 || Math.PI - angle < 1e-3) return null;
  const tanHalf = Math.tan(angle / 2);
  return { t: Math.min(r / tanHalf, l1 / 2, l2 / 2), tanHalf };
}

export type ShapeHandleId = 'shaft' | 'head' | 'inner' | 'radius';

/**
 * The adjustment handles of a preset shape (the yellow diamonds), in slide coordinates. `radius`
 * sits on the edge that leaves the rounded vertex `radiusVertex` towards `radiusToward`, as far
 * from the vertex as the rounding reaches; `along` is that edge's direction, so a view can keep the
 * handle clear of the vertex (`from`) when the radius is small.
 */
export function shapeHandles(s: ShapeObject): { id: ShapeHandleId; point: Point; along?: Point; from?: Point }[] {
  const box: Box = { x: s.x, y: s.y, width: s.width, height: s.height, rotation: 0 };
  // Flipped, then rotated, as the shape is drawn (decision 0038).
  const turn = (p: Point) => boxToSlide(s, p);
  const out: { id: ShapeHandleId; point: Point; along?: Point; from?: Point }[] = [];
  const pts = unrotatedShapePoints(s, box);
  if (s.kind === 'blockArrow') {
    const f = arrowFrame(box, s.direction ?? SHAPE_DEFAULTS.direction);
    const { headLength, half } = arrowSizes(f.L, f.T, s.shaft ?? SHAPE_DEFAULTS.shaft, s.head ?? SHAPE_DEFAULTS.head);
    out.push({ id: 'shaft', point: turn(f.toSlide(0, -half)) });
    out.push({ id: 'head', point: turn(f.toSlide(f.L - headLength, -f.T / 2)) });
  }
  if (s.kind === 'star') out.push({ id: 'inner', point: turn(pts[1]!) });
  const [v, w] = radiusEdge(s, pts.length);
  const n = pts.length;
  const p = pts[otherNeighbour(v, w, n)]!;
  const at = pts[v]!;
  const q = pts[w]!;
  const len = Math.hypot(q.x - at.x, q.y - at.y) || 1;
  const dir = { x: (q.x - at.x) / len, y: (q.y - at.y) / len };
  const t = cornerReach(p, at, q, s.cornerRadius)?.t ?? 0;
  const flipped = flipDirection(s, dir);
  const rotDir = s.rotation ? rotatePoint(flipped, { x: 0, y: 0 }, s.rotation) : flipped;
  out.push({ id: 'radius', point: turn({ x: at.x + dir.x * t, y: at.y + dir.y * t }), along: rotDir, from: turn(at) });
  return out;
}

/** The neighbour of vertex `v` (of `n`) that is not `w`. */
function otherNeighbour(v: number, w: number, n: number): number {
  return w === (v + 1) % n ? (v - 1 + n) % n : (v + 1) % n;
}

/** The vertex whose rounding the radius handle shows, and the neighbour its edge runs to. */
function radiusEdge(s: ShapeObject, n: number): [number, number] {
  // A block arrow: the tail's lower corner, along the shaft (clear of the other two handles).
  return s.kind === 'blockArrow' ? [6, 5] : [0, 1 % n];
}

/** The settings that put handle `id` of shape `s` at (or nearest to) slide point `p`. */
export function adjustShape(s: ShapeObject, id: ShapeHandleId, p: Point): Partial<Pick<ShapeObject, 'shaft' | 'head' | 'inner' | 'cornerRadius'>> {
  const box: Box = { x: s.x, y: s.y, width: s.width, height: s.height, rotation: 0 };
  const q = slideToBox(s, p);
  const round = (v: number, k = 1000) => Math.round(v * k) / k;
  if ((id === 'shaft' || id === 'head') && s.kind === 'blockArrow') {
    const f = arrowFrame(box, s.direction ?? SHAPE_DEFAULTS.direction);
    const { a, b } = f.toLocal(q);
    if (f.T <= 0) return {};
    if (id === 'shaft') return { shaft: round(Math.min(Math.abs(b) * 2, f.T) / f.T) };
    return { head: round(Math.min(Math.max(f.L - a, 0), f.L) / f.T) };
  }
  if (id === 'inner' && s.kind === 'star') {
    const n = s.sides ?? SHAPE_DEFAULTS.starPoints;
    const u = starStretch(n, box).toUnit(q);
    const a = -Math.PI / 2 + Math.PI / Math.max(3, Math.round(n));
    return { inner: round(Math.min(Math.max(u.x * Math.cos(a) + u.y * Math.sin(a), 0), 1)) };
  }
  if (id === 'radius') {
    const pts = unrotatedShapePoints(s, box);
    const n = pts.length;
    const [v, w] = radiusEdge(s, n);
    const prev = pts[otherNeighbour(v, w, n)]!;
    const at = pts[v]!;
    const to = pts[w]!;
    const reach = cornerReach(prev, at, to, 0);
    if (!reach) return {};
    const len = Math.hypot(to.x - at.x, to.y - at.y) || 1;
    const along = ((q.x - at.x) * (to.x - at.x) + (q.y - at.y) * (to.y - at.y)) / len;
    return { cornerRadius: round(Math.max(along, 0) * reach.tanHalf, 100) };
  }
  return {};
}

/** Bézier handle length for a quarter of a circle of radius 1. */
const KAPPA = 0.5522847498307936;

/** Whether an oval is whole: no hole and no slice. */
export function isPlainEllipse(o: Pick<Ellipse, 'hole' | 'startAngle' | 'endAngle' | 'arc'>): boolean {
  return !o.arc && !(o.hole && o.hole > 0) && ellipseSweep(o) === null;
}

/** The slice of an oval in degrees, `[start, sweep]` with sweep in (0, 360), or null for all of it. */
export function ellipseSweep(o: Pick<Ellipse, 'startAngle' | 'endAngle'>): [number, number] | null {
  if (o.startAngle === undefined || o.endAngle === undefined) return null;
  const sweep = (((o.endAngle - o.startAngle) % 360) + 360) % 360;
  return sweep < 1e-6 ? null : [o.startAngle, sweep];
}

/**
 * Points of an elliptical arc around `c` with radii `a`, `b`, clockwise from `t0` through `sweep`
 * radians, as cubic Béziers of at most a quarter turn each.
 */
function arcPoints(c: Point, a: number, b: number, t0: number, sweep: number): PathPoint[] {
  const n = Math.max(1, Math.ceil(sweep / (Math.PI / 2) - 1e-9));
  const step = sweep / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number) => ({ x: c.x + a * Math.cos(t), y: c.y + b * Math.sin(t) });
  const d = (t: number) => ({ x: -a * Math.sin(t), y: b * Math.cos(t) });
  const pts: PathPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + i * step;
    const p = at(t);
    const v = d(t);
    pts.push({
      ...p,
      ...(i > 0 ? { in: { x: p.x - k * v.x, y: p.y - k * v.y } } : {}),
      ...(i < n ? { out: { x: p.x + k * v.x, y: p.y + k * v.y } } : {}),
    });
  }
  return pts;
}

/** The same points walked the other way. */
function reversed(pts: readonly PathPoint[]): PathPoint[] {
  return [...pts].reverse().map(({ in: i, out, ...p }) => ({ ...p, ...(out ? { in: out } : {}), ...(i ? { out: i } : {}) }));
}

/**
 * An oval's outline, unrotated: the whole oval, a ring (`hole`), a pie slice or a thick arc
 * (`startAngle`, `endAngle`). A ring's hole is a second contour, filled even-odd. An open arc
 * (`arc`) is the outer edge of the slice alone, not closed (`closed: false`); it has no hole.
 */
export function ellipseOutline(o: Pick<Ellipse, 'x' | 'y' | 'width' | 'height' | 'hole' | 'startAngle' | 'endAngle' | 'arc'>): { points: PathPoint[]; contours?: PathPoint[][]; closed: boolean } {
  const c = { x: o.x + o.width / 2, y: o.y + o.height / 2 };
  const a = o.width / 2;
  const b = o.height / 2;
  const h = !o.arc && o.hole && o.hole > 0 ? Math.min(o.hole, 0.95) : 0;
  const slice = ellipseSweep(o);
  const rad = Math.PI / 180;
  if (!slice) {
    const outer = arcPoints(c, a, b, -Math.PI / 2, 2 * Math.PI);
    // Close the loop on its first point: it takes the last point's incoming handle.
    const last = outer.pop()!;
    outer[0] = { ...outer[0]!, ...(last.in ? { in: last.in } : {}) };
    if (!h) return { points: outer, closed: true };
    const inner = arcPoints(c, a * h, b * h, -Math.PI / 2, 2 * Math.PI);
    const end = inner.pop()!;
    inner[0] = { ...inner[0]!, ...(end.in ? { in: end.in } : {}) };
    return { points: outer, contours: [reversed(inner)], closed: true };
  }
  const [start, sweep] = slice;
  const outer = arcPoints(c, a, b, start * rad, sweep * rad);
  if (o.arc) return { points: outer, closed: false };
  if (!h) return { points: [...outer, { x: c.x, y: c.y }], closed: true };
  return { points: [...outer, ...reversed(arcPoints(c, a * h, b * h, start * rad, sweep * rad))], closed: true };
}

/** Where a whole oval's slice handle sits (upper right), and its hole handle (upper left), in degrees. */
const SLICE_HANDLE_ANGLE = -45;
const HOLE_HANDLE_ANGLE = -135;
/** Below this a hole is dropped (a ring thinner than this reads as a whole oval). */
const MIN_HOLE = 0.03;

/** An angle in degrees, in (-180, 180]. */
const wrapDegrees = (d: number): number => {
  const w = ((((d + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
};

export type EllipseHandleId = 'hole' | 'start' | 'end';

/**
 * The yellow handles of an oval (decision 0037), in slide points with its rotation: `hole` sets the
 * ring's hole (at the center while there is none), `start` and `end` the ends of a slice. A whole
 * oval has one slice handle on its upper right edge; dragging it cuts a slice.
 */
export function ellipseHandles(o: Ellipse): { id: EllipseHandleId; point: Point }[] {
  const c = boxCenter(o);
  const a = o.width / 2;
  const b = o.height / 2;
  const rad = Math.PI / 180;
  const on = (deg: number, s: number): Point => {
    return boxToSlide(o, { x: c.x + a * s * Math.cos(deg * rad), y: c.y + b * s * Math.sin(deg * rad) });
  };
  const slice = ellipseSweep(o);
  const h = o.hole && o.hole > 0 ? o.hole : 0;
  const holeAngle = slice ? slice[0] + slice[1] / 2 : HOLE_HANDLE_ANGLE;
  // An open arc has no hole to set.
  const handles: { id: EllipseHandleId; point: Point }[] = o.arc ? [] : [{ id: 'hole', point: on(holeAngle, h) }];
  if (slice) handles.push({ id: 'start', point: on(slice[0], 1) }, { id: 'end', point: on(slice[0] + slice[1], 1) });
  else handles.push({ id: 'start', point: on(SLICE_HANDLE_ANGLE, 1) });
  return handles;
}

/**
 * The oval's new `hole`, `startAngle` and `endAngle` as handle `id` is dragged to `p` (slide
 * points). `snap` rounds angles to 15°. A slice dragged shut, or a hole dragged to the center,
 * goes away (`undefined`). `closeWithin` (slide points, usually a few screen pixels) widens that:
 * a hole within it of the center, or a slice's ends within it of each other, snap shut, so a ring
 * or slice is easy to send back to a whole oval.
 */
export function dragEllipseHandle(
  o: Ellipse,
  id: EllipseHandleId,
  p: Point,
  snap = false,
  closeWithin = 0,
): Partial<Pick<Ellipse, 'hole' | 'startAngle' | 'endAngle'>> {
  const c = boxCenter(o);
  const local = slideToBox(o, p);
  const qx = (local.x - c.x) / (o.width / 2 || 1);
  const qy = (local.y - c.y) / (o.height / 2 || 1);
  if (id === 'hole') {
    const h = Math.min(Math.hypot(qx, qy), 0.95);
    const near = Math.hypot(local.x - c.x, local.y - c.y) < closeWithin;
    return { hole: near || h < MIN_HOLE ? undefined : Math.round(h * 1000) / 1000 };
  }
  let t = (Math.atan2(qy, qx) * 180) / Math.PI;
  if (snap) t = Math.round(t / 15) * 15;
  t = Math.round(wrapDegrees(t) * 10) / 10;
  const slice = ellipseSweep(o);
  let start: number;
  let end: number;
  if (!slice) {
    // A whole oval: the wedge between the handle's place and the pointer is cut away, whichever
    // way the handle is dragged.
    const clockwise = wrapDegrees(t - SLICE_HANDLE_ANGLE) >= 0;
    start = clockwise ? t : SLICE_HANDLE_ANGLE;
    end = clockwise ? SLICE_HANDLE_ANGLE : t;
  } else {
    start = id === 'start' ? t : wrapDegrees(slice[0]);
    end = id === 'end' ? t : wrapDegrees(slice[0] + slice[1]);
  }
  const sweep = (((end - start) % 360) + 360) % 360;
  // The ends' gap along the edge, in degrees, that counts as shut.
  const radius = (o.width + o.height) / 4 || 1;
  const shut = Math.max(2, ((closeWithin / radius) * 180) / Math.PI);
  if (sweep < shut || sweep > 360 - shut) return { startAngle: undefined, endAngle: undefined };
  return { startAngle: start, endAngle: end };
}

/**
 * A path with the same outline as a preset shape, rectangle or oval, keeping its look, text and
 * id (`object.convertToPath`). Its points can then be edited one by one.
 */
export function toPathObject(o: ShapeObject | Rect | Ellipse): PathObject {
  const c = boxCenter(o);
  // Flipped, then rotated, as the object is drawn (decision 0038).
  const turn = (p: Point) => boxToSlide(o, p);
  let points: PathPoint[];
  let contours: PathPoint[][] | undefined;
  let closed = true;
  if (o.type === 'shape') points = shapePoints(o);
  else if (o.type === 'rect') {
    const r = Math.min(o.cornerRadius, o.width / 2, o.height / 2);
    points = [
      { x: o.x, y: o.y },
      { x: o.x + o.width, y: o.y },
      { x: o.x + o.width, y: o.y + o.height },
      { x: o.x, y: o.y + o.height },
    ].map((p) => ({ ...turn(p), ...(r > 0 ? { r } : {}) }));
  } else if (!isPlainEllipse(o)) {
    const outline = ellipseOutline(o);
    const turned = (p: PathPoint): PathPoint => ({ ...p, ...turn(p), ...(p.in ? { in: turn(p.in) } : {}), ...(p.out ? { out: turn(p.out) } : {}) });
    points = outline.points.map(turned);
    contours = outline.contours?.map((ring) => ring.map(turned));
    closed = outline.closed;
  } else {
    // Four points with Bézier handles: the usual cubic approximation of an ellipse.
    const rx = o.width / 2;
    const ry = o.height / 2;
    const kx = rx * KAPPA;
    const ky = ry * KAPPA;
    const raw = [
      { x: c.x, y: c.y - ry, in: { x: c.x - kx, y: c.y - ry }, out: { x: c.x + kx, y: c.y - ry } },
      { x: c.x + rx, y: c.y, in: { x: c.x + rx, y: c.y - ky }, out: { x: c.x + rx, y: c.y + ky } },
      { x: c.x, y: c.y + ry, in: { x: c.x + kx, y: c.y + ry }, out: { x: c.x - kx, y: c.y + ry } },
      { x: c.x - rx, y: c.y, in: { x: c.x - rx, y: c.y + ky }, out: { x: c.x - rx, y: c.y - ky } },
    ];
    points = raw.map((p) => ({ ...turn(p), in: turn(p.in), out: turn(p.out) }));
  }
  return {
    type: 'path',
    id: o.id,
    ...(o.name !== undefined ? { name: o.name } : {}),
    opacity: o.opacity,
    ...(o.hidden ? { hidden: true } : {}),
    ...(o.locked ? { locked: true } : {}),
    ...(o.owner ? { owner: o.owner } : {}),
    points,
    ...(contours?.length ? { contours, fillRule: 'evenodd' as const } : {}),
    closed,
    smooth: false,
    // An open arc draws no fill (decision 0037), so neither does its path.
    fill: o.type === 'ellipse' && o.arc ? 'none' : o.fill,
    ...(o.gradient && !(o.type === 'ellipse' && o.arc) ? { gradient: o.gradient } : {}),
    stroke: o.stroke,
    startArrow: 'none',
    endArrow: 'none',
    ...(o.text ? { text: o.text } : {}),
  };
}

// --- connectors --------------------------------------------------------------------------------

/** The point of `o`'s frame an anchor names (rotated with the frame), and the way out of it. */
export function connectorAnchor(o: SlideObject, anchor: Anchor): { point: Point; dir: Point | null } {
  const f = objectFrame(o);
  const c = boxCenter(f);
  const local: Record<Anchor, [Point, Point | null]> = {
    top: [{ x: c.x, y: f.y }, { x: 0, y: -1 }],
    right: [{ x: f.x + f.width, y: c.y }, { x: 1, y: 0 }],
    bottom: [{ x: c.x, y: f.y + f.height }, { x: 0, y: 1 }],
    left: [{ x: f.x, y: c.y }, { x: -1, y: 0 }],
    center: [c, null],
  };
  const [p, d] = local[anchor];
  if (!f.rotation) return { point: p, dir: d };
  const point = rotatePoint(p, c, f.rotation);
  if (!d) return { point, dir: null };
  const r = rotatePoint({ x: c.x + d.x, y: c.y + d.y }, c, f.rotation);
  // Elbow routes leave along the nearest axis.
  const v = { x: r.x - c.x, y: r.y - c.y };
  return { point, dir: Math.abs(v.x) >= Math.abs(v.y) ? { x: Math.sign(v.x), y: 0 } : { x: 0, y: Math.sign(v.y) } };
}

/** The route from `a` to `b`: straight, or elbow segments leaving along `da` and arriving along `db`. */
export function routeConnector(a: Point, da: Point | null, b: Point, db: Point | null, routing: 'straight' | 'elbow'): Point[] {
  if (routing === 'straight') return [a, b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const startH = da ? da.x !== 0 : Math.abs(dx) >= Math.abs(dy);
  // The arrival is "horizontal" when the path comes in along x.
  const endH = db ? db.x !== 0 : startH;
  let pts: Point[];
  if (startH && endH) {
    const mx = a.x + dx / 2;
    pts = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
  } else if (!startH && !endH) {
    const my = a.y + dy / 2;
    pts = [a, { x: a.x, y: my }, { x: b.x, y: my }, b];
  } else if (startH) {
    pts = [a, { x: b.x, y: a.y }, b];
  } else {
    pts = [a, { x: a.x, y: b.y }, b];
  }
  // Drop zero-length segments and collinear middles.
  const out: Point[] = [];
  for (const p of pts) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const [p, q, r] = [out[i - 1]!, out[i]!, out[i + 1]!];
    if (Math.abs((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x)) < 1e-9) out.splice(i, 1);
  }
  return out.length >= 2 ? out : [a, b];
}

function findObject(objects: readonly SlideObject[], id: string): SlideObject | undefined {
  for (const o of walkObjects(objects)) if (o.id === id) return o;
  return undefined;
}

/** The route of a connector among the slide's objects (its own points where an end is not attached). */
export function connectorRoute(c: ConnectorObject, objects: readonly SlideObject[]): Point[] {
  const first = c.points[0]!;
  const last = c.points.at(-1)!;
  const fromObj = c.from ? findObject(objects, c.from.object) : undefined;
  const toObj = c.to ? findObject(objects, c.to.object) : undefined;
  const from = fromObj && fromObj.id !== c.id ? connectorAnchor(fromObj, c.from!.anchor) : { point: first, dir: null };
  const to = toObj && toObj.id !== c.id ? connectorAnchor(toObj, c.to!.anchor) : { point: last, dir: null };
  // Arriving: the path comes in against the anchor's outward direction.
  const arrive = to.dir ? { x: -to.dir.x, y: -to.dir.y } : null;
  return routeConnector(from.point, from.dir, to.point, arrive, c.routing);
}

const samePoints = (a: readonly Point[], b: readonly Point[]) =>
  a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-6 && Math.abs(p.y - b[i]!.y) < 1e-6);

/**
 * Re-route every connector of the deck after a change (run by the command registry after every
 * command, so connectors follow the shapes they join). Mutates the deck (an Immer draft).
 */
export function rerouteConnectors(deck: Deck): void {
  for (const slide of deck.slides) {
    let any = false;
    for (const o of walkObjects(slide.objects)) if (o.type === 'connector') any = true;
    if (!any) continue;
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'connector' || (!o.from && !o.to)) continue;
      const route = connectorRoute(o, slide.objects);
      if (!samePoints(route, o.points)) o.points = route.map((p) => ({ x: p.x, y: p.y }));
    }
  }
}
