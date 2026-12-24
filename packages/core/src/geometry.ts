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
