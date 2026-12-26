/** Plane geometry in points: top-left origin, y down, rotation in degrees clockwise. */

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise, about the box center. */
  rotation?: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boxCenter(b: Box): Point {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Rotate `p` about `c` by `deg` degrees clockwise (screen coordinates, y down). */
export function rotatePoint(p: Point, c: Point, deg: number): Point {
  if (!deg) return { ...p };
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** A box's mirror settings (decision 0038). */
export interface Flips {
  flipH?: boolean | undefined;
  flipV?: boolean | undefined;
}

/** `p` mirrored in box `b`'s own, unrotated frame by its flips (its own inverse). */
export function flipInBox(b: Box & Flips, p: Point): Point {
  if (!b.flipH && !b.flipV) return p;
  const c = boxCenter(b);
  return { x: b.flipH ? 2 * c.x - p.x : p.x, y: b.flipV ? 2 * c.y - p.y : p.y };
}

/** A direction in the box's own frame, mirrored by its flips. */
export function flipDirection(b: Flips, d: Point): Point {
  return { x: b.flipH ? -d.x : d.x, y: b.flipV ? -d.y : d.y };
}

/** From a box's own frame (unflipped, unrotated) to the slide: mirrored by its flips, then rotated. */
export function boxToSlide(b: Box & Flips, p: Point): Point {
  const q = flipInBox(b, p);
  return b.rotation ? rotatePoint(q, boxCenter(b), b.rotation) : q;
}

/** From the slide to a box's own frame: the inverse of `boxToSlide`. */
export function slideToBox(b: Box & Flips, p: Point): Point {
  return flipInBox(b, b.rotation ? rotatePoint(p, boxCenter(b), -b.rotation) : p);
}

/** The four corners after rotation: top-left, top-right, bottom-right, bottom-left. */
export function boxCorners(b: Box): [Point, Point, Point, Point] {
  const c = boxCenter(b);
  const deg = b.rotation ?? 0;
  const { x, y, width: w, height: h } = b;
  return [
    rotatePoint({ x, y }, c, deg),
    rotatePoint({ x: x + w, y }, c, deg),
    rotatePoint({ x: x + w, y: y + h }, c, deg),
    rotatePoint({ x, y: y + h }, c, deg),
  ];
}

export function boundsOfPoints(points: readonly Point[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** The points where a cubic Bézier turns in x or in y (its extremes between the ends). */
export function cubicExtremes(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const out: Point[] = [];
  const at = (t: number): Point => {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  };
  for (const k of ['x', 'y'] as const) {
    // Derivative / 3 = a t^2 + b t + c.
    const a = -p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k];
    const b = 2 * (p0[k] - 2 * p1[k] + p2[k]);
    const c = p1[k] - p0[k];
    const roots: number[] = [];
    if (Math.abs(a) < 1e-12) {
      if (Math.abs(b) > 1e-12) roots.push(-c / b);
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const s = Math.sqrt(disc);
        roots.push((-b + s) / (2 * a), (-b - s) / (2 * a));
      }
    }
    for (const t of roots) if (t > 0 && t < 1) out.push(at(t));
  }
  return out;
}

/** Bounds of a path's outline: its points, plus where its Bézier segments bulge out. */
export function pathBounds(points: readonly (Point & { in?: Point | undefined; out?: Point | undefined })[], closed: boolean): Bounds {
  const all: Point[] = [...points];
  const n = points.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (a.out || b.in) all.push(...cubicExtremes(a, a.out ?? a, b.in ?? b, b));
  }
  return boundsOfPoints(all);
}

/** Axis-aligned bounds of a (possibly rotated) box. */
export function boxBounds(b: Box): Bounds {
  return boundsOfPoints(boxCorners(b));
}

export function boundsFromPoints(a: Point, b: Point): Bounds {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

export function boundsContain(outer: Bounds, inner: Bounds): boolean {
  return inner.minX >= outer.minX && inner.minY >= outer.minY && inner.maxX <= outer.maxX && inner.maxY <= outer.maxY;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}
