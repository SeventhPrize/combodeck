/**
 * Object frames and transforms: where an object is, and how to move, resize and rotate it
 * precisely. The transform panel's 9-point reference picker is a view concern; it uses `anchorPoint`
 * and the `…About` functions here, which keep the chosen reference point fixed.
 */
import {
  boundsOfPoints,
  boxBounds,
  boxCenter,
  boxCorners,
  rotatePoint,
  type Bounds,
  type Box,
  type Point,
} from './geometry.ts';
import { isBoxObject, type SlideObject, type TableObject } from './schema.ts';

/**
 * A table given a new `width` / `height` scales its columns and rows to match (rows are minimum
 * heights: the app raises them again if text no longer fits).
 */
export function fitTableToFrame(t: TableObject): TableObject {
  const w = t.columns.reduce((s, c) => s + c.width, 0);
  const h = t.rows.reduce((s, r) => s + r.height, 0);
  const kx = w > 0 && t.width > 0 ? t.width / w : 1;
  const ky = h > 0 && t.height > 0 ? t.height / h : 1;
  if (Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9) return t;
  return {
    ...t,
    columns: t.columns.map((c) => ({ ...c, width: c.width * kx })),
    rows: t.rows.map((r) => ({ ...r, height: r.height * ky })),
  };
}

/** A reference point of a box: u, v in {0, 0.5, 1} (left/center/right, top/middle/bottom). */
export interface RefPoint {
  u: number;
  v: number;
}

export const REF_POINTS: readonly RefPoint[] = [0, 0.5, 1].flatMap((v) => [0, 0.5, 1].map((u) => ({ u, v })));
export const CENTER: RefPoint = { u: 0.5, v: 0.5 };

/** Where reference point `ref` of the (rotated) box is on the slide. */
export function anchorPoint(b: Box, ref: RefPoint): Point {
  return rotatePoint({ x: b.x + ref.u * b.width, y: b.y + ref.v * b.height }, boxCenter(b), b.rotation ?? 0);
}

/** The box with its center placed so that reference point `ref` lands on `p`. */
function placeAnchor(b: Box, ref: RefPoint, p: Point): Box {
  const offset = rotatePoint({ x: (ref.u - 0.5) * b.width, y: (ref.v - 0.5) * b.height }, { x: 0, y: 0 }, b.rotation ?? 0);
  const cx = p.x - offset.x;
  const cy = p.y - offset.y;
  return { ...b, x: cx - b.width / 2, y: cy - b.height / 2 };
}

/** Move the box so reference point `ref` is at `p`. */
export function moveAnchorTo(b: Box, ref: RefPoint, p: Point): Box {
  return placeAnchor(b, ref, p);
}

/** Resize to `width` × `height`, keeping reference point `ref` where it is. */
export function resizeAbout(b: Box, ref: RefPoint, width: number, height: number): Box {
  return placeAnchor({ ...b, width, height }, ref, anchorPoint(b, ref));
}

/** Set the rotation, keeping reference point `ref` where it is. */
export function rotateAbout(b: Box, ref: RefPoint, rotation: number): Box {
  return placeAnchor({ ...b, rotation }, ref, anchorPoint(b, ref));
}

/** Normalize degrees to (-180, 180]. */
export function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a <= -180) a += 360;
  if (a > 180) a -= 360;
  return a;
}

// --- object frames -----------------------------------------------------------------------------

/** Axis-aligned bounds of what the object covers (rotated boxes included; strokes not). */
export function objectBounds(o: SlideObject): Bounds {
  switch (o.type) {
    case 'rect':
    case 'ellipse':
    case 'text':
    case 'image':
    case 'table':
    case 'latex':
    case 'references':
    case 'code':
      return boxBounds(o);
    case 'line':
      return boundsOfPoints([
        { x: o.x1, y: o.y1 },
        { x: o.x2, y: o.y2 },
      ]);
    case 'path':
    case 'connector':
      return boundsOfPoints(o.points);
    case 'group':
      // A clipping mask shows only inside its topmost child.
      if (o.clip && o.children.length > 1) return objectBounds(o.children[o.children.length - 1]!);
      return unionBounds(o.children.map(objectBounds));
  }
}

export function unionBounds(all: readonly Bounds[]): Bounds {
  return boundsOfPoints(all.flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}

export function boundsToBox(b: Bounds): Box {
  return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY, rotation: 0 };
}

/**
 * The frame the transform panel and handles work on: a box object's own box; for lines and
 * groups, their axis-aligned bounds (rotation 0).
 */
export function objectFrame(o: SlideObject): Box {
  if (isBoxObject(o)) return { x: o.x, y: o.y, width: o.width, height: o.height, rotation: o.rotation };
  return boundsToBox(objectBounds(o));
}

/** Outline to draw for a selected object: the rotated box corners, or a line's two ends. */
export function objectOutline(o: SlideObject): Point[] {
  if (o.type === 'line') {
    return [
      { x: o.x1, y: o.y1 },
      { x: o.x2, y: o.y2 },
    ];
  }
  if (o.type === 'connector') return o.points.map((p) => ({ x: p.x, y: p.y }));
  return boxCorners(objectFrame(o));
}

// --- pure transforms (return new objects) ------------------------------------------------------

export function translateObject<T extends SlideObject>(o: T, dx: number, dy: number): T {
  switch (o.type) {
    case 'rect':
    case 'ellipse':
    case 'text':
    case 'image':
    case 'table':
    case 'latex':
    case 'references':
    case 'code':
      return { ...o, x: o.x + dx, y: o.y + dy };
    case 'line':
      return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
    case 'path':
    case 'connector':
      return { ...o, points: o.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
    case 'group':
      return { ...o, children: o.children.map((c) => translateObject(c, dx, dy)) };
  }
  return o;
}

/** Rotate the object by `deg` about `c`. */
export function rotateObject<T extends SlideObject>(o: T, c: Point, deg: number): T {
  if (!deg) return o;
  switch (o.type) {
    case 'rect':
    case 'ellipse':
    case 'text':
    case 'image':
    case 'table':
    case 'latex':
    case 'references':
    case 'code': {
      const center = rotatePoint(boxCenter(o), c, deg);
      return {
        ...o,
        x: center.x - o.width / 2,
        y: center.y - o.height / 2,
        rotation: normalizeAngle(o.rotation + deg),
      };
    }
    case 'line': {
      const a = rotatePoint({ x: o.x1, y: o.y1 }, c, deg);
      const b = rotatePoint({ x: o.x2, y: o.y2 }, c, deg);
      return { ...o, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    case 'path':
    case 'connector':
      return { ...o, points: o.points.map((p) => ({ ...p, ...rotatePoint(p, c, deg) })) };
    case 'group':
      return { ...o, children: o.children.map((ch) => rotateObject(ch, c, deg)) };
  }
  return o;
}

/**
 * Map the object from axis-aligned box `from` to axis-aligned box `to` (resizing a group or a
 * multi-selection). Positions map exactly. A rotated child's size scales along its own axes, which
 * is exact for uniform scaling and right angles, and the usual approximation otherwise.
 */
export function mapObject<T extends SlideObject>(o: T, from: Box, to: Box): T {
  const sx = from.width === 0 ? 1 : to.width / from.width;
  const sy = from.height === 0 ? 1 : to.height / from.height;
  const map = (p: Point): Point => ({
    x: to.x + (p.x - from.x) * sx,
    y: to.y + (p.y - from.y) * sy,
  });
  switch (o.type) {
    case 'rect':
    case 'ellipse':
    case 'text':
    case 'image':
    case 'table':
    case 'latex':
    case 'references':
    case 'code': {
      const r = ((o.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      const kx = Math.hypot(sx * cos, sy * sin);
      const ky = Math.hypot(sx * sin, sy * cos);
      const c = map(boxCenter(o));
      const width = o.width * kx;
      const height = o.height * ky;
      const scaled = { ...o, x: c.x - width / 2, y: c.y - height / 2, width, height };
      if (o.type === 'rect' && o.cornerRadius) return { ...scaled, cornerRadius: o.cornerRadius * Math.min(kx, ky) };
      if (o.type === 'table') return fitTableToFrame(scaled as TableObject) as T;
      if (o.type === 'latex') return { ...scaled, scale: rescaleLatex(o, width) };
      return scaled;
    }
    case 'line': {
      const a = map({ x: o.x1, y: o.y1 });
      const b = map({ x: o.x2, y: o.y2 });
      return { ...o, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    case 'path':
    case 'connector':
      return { ...o, points: o.points.map((p) => ({ ...p, ...map(p) })) };
    case 'group':
      return { ...o, children: o.children.map((c) => mapObject(c, from, to)) };
  }
  return o;
}

/**
 * Give the object a new frame. Box objects take it directly. Lines and groups are mapped from their
 * current bounds to the new box, then rotated by the frame's rotation about its center.
 */
export function setObjectFrame<T extends SlideObject>(o: T, frame: Box): T {
  if (isBoxObject(o)) {
    const framed = { ...o, x: frame.x, y: frame.y, width: frame.width, height: frame.height, rotation: frame.rotation ?? 0 };
    if (framed.type === 'table') return fitTableToFrame(framed) as T;
    if (o.type === 'latex') return { ...framed, scale: rescaleLatex(o, frame.width) } as T;
    return framed;
  }
  const unrotated = { ...frame, rotation: 0 };
  const mapped = mapObject(o, objectFrame(o), unrotated);
  return rotateObject(mapped, boxCenter(unrotated), frame.rotation ?? 0);
}

/** A LaTeX box's `scale` when its width becomes `width` (the box is its render times `scale`). */
function rescaleLatex(o: { width: number; scale: number }, width: number): number {
  return o.width > 0 && width > 0 ? (o.scale * width) / o.width : o.scale;
}
