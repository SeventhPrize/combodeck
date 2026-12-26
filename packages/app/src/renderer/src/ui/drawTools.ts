/**
 * The M10 drawing tools (decision 0015): preset shapes (polygons, stars, block arrows; decision 0019) drawn as boxes,
 * freehand scribbles, click-to-place freeform paths, and connectors that attach to the objects
 * under their ends.
 */
import {
  ANCHORS,
  boxCenter,
  connectorAnchor,
  rotatePoint,
  type Crop,
  type ImageObject,
  simplifyPoints,
  SlideObjectSchema,
  type Anchor,
  type ArrowDirection,
  type Box,
  type PathPoint,
  type Point,
  type SlideObject,
  type Theme,
  regularAspect,
} from '@combodeck/core';

export type PathTool = 'polygon' | 'star' | 'blockArrow' | 'scribble' | 'connector' | 'elbow';
export const PATH_TOOLS: readonly string[] = ['polygon', 'star', 'blockArrow', 'scribble', 'connector', 'elbow'];

/** Closing a freeform path: a click within this many screen pixels of its first point. */
export const CLOSE_PX = 8;

function shapeStyle(theme: Theme): Record<string, unknown> {
  const d = theme.defaults.shape;
  return { fill: d.fill, stroke: d.stroke ? { ...d.stroke, cap: 'round', join: 'round' } : null };
}

function lineStroke(theme: Theme): Record<string, unknown> {
  return { ...theme.defaults.line, cap: 'round', join: 'round' };
}

/** The box a drag from `a` to `b` makes (a click: a default size centred on `a`). */
function dragBox(a: Point, b: Point, moved: boolean, constrain: boolean): Box {
  if (!moved) return { x: a.x - 54, y: a.y - 54, width: 108, height: 108, rotation: 0 };
  let w = b.x - a.x;
  let h = b.y - a.y;
  if (constrain) {
    const s = Math.max(Math.abs(w), Math.abs(h));
    w = Math.sign(w || 1) * s;
    h = Math.sign(h || 1) * s;
  }
  return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), width: Math.max(Math.abs(w), 1), height: Math.max(Math.abs(h), 1), rotation: 0 };
}

/**
 * The box of a regular polygon or star dragged from `a` to `b`: the larger of the two drag
 * extents sets the size, and the box keeps the shape's natural proportions `aspect` (M24).
 */
function regularBox(a: Point, b: Point, moved: boolean, aspect: number): Box {
  if (!moved) return { x: a.x - 54, y: a.y - 54 / aspect, width: 108, height: 108 / aspect, rotation: 0 };
  const w = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y) * aspect, 1);
  const h = w / aspect;
  return { x: b.x >= a.x ? a.x : a.x - w, y: b.y >= a.y ? a.y : a.y - h, width: w, height: h, rotation: 0 };
}

/** Where a connector end lands: an object and its anchor nearest the point. */
export interface Attachment {
  object: string;
  anchor: Anchor;
  point: Point;
}

/** The anchor of `o` nearest `p` (its centre only when `p` is well inside). */
export function nearestAnchor(o: SlideObject, p: Point): Attachment {
  let best: Attachment | null = null;
  let bestD = Infinity;
  for (const anchor of ANCHORS) {
    if (anchor === 'center') continue;
    const { point } = connectorAnchor(o, anchor);
    const d = Math.hypot(point.x - p.x, point.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = { object: o.id, anchor, point };
    }
  }
  return best!;
}

export interface ToolExtras {
  /** Pointer positions of a scribble, in order. */
  trail?: readonly Point[];
  /** Sides of a regular polygon. */
  sides?: number;
  /** Points of a star. */
  points?: number;
  /** Attachments of a connector's ends. */
  from?: Attachment | null;
  to?: Attachment | null;
  /** Freehand simplification tolerance, in points. */
  tolerance?: number;
}

/** The object a path tool makes, or null when there is nothing to make. */
export function pathToolObject(tool: PathTool, a: Point, b: Point, moved: boolean, constrain: boolean, theme: Theme, x: ToolExtras = {}): Record<string, unknown> | null {
  switch (tool) {
    case 'polygon':
      return { type: 'shape', kind: 'polygon', sides: x.sides ?? 6, ...regularBox(a, b, moved, regularAspect(x.sides ?? 6)), ...shapeStyle(theme) };
    case 'star':
      return { type: 'shape', kind: 'star', sides: x.points ?? 5, ...regularBox(a, b, moved, regularAspect(x.points ?? 5)), ...shapeStyle(theme) };
    case 'blockArrow': {
      const box = dragBox(a, b, moved, constrain);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const direction: ArrowDirection = !moved ? 'right' : Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
      const arrowBox = moved ? box : { ...box, height: box.height * 0.6, y: box.y + box.height * 0.2 };
      return { type: 'shape', kind: 'blockArrow', direction, ...arrowBox, ...shapeStyle(theme) };
    }
    case 'scribble': {
      const trail = x.trail ?? [];
      if (trail.length < 2) return null;
      const points = simplifyPoints(trail, x.tolerance ?? 0.75);
      if (points.length < 2) return null;
      return { type: 'path', points, closed: false, smooth: points.length > 2, fill: 'none', stroke: lineStroke(theme) };
    }
    case 'connector':
    case 'elbow': {
      const start = x.from?.point ?? a;
      const end = x.to?.point ?? (moved ? b : { x: a.x + 144, y: a.y });
      return {
        type: 'connector',
        routing: tool === 'elbow' ? 'elbow' : 'straight',
        points: [start, end],
        stroke: { ...theme.defaults.line },
        ...(x.from ? { from: { object: x.from.object, anchor: x.from.anchor } } : {}),
        ...(x.to ? { to: { object: x.to.object, anchor: x.to.anchor } } : {}),
      };
    }
  }
}

/** Points with repeats of the same spot (a double-click) removed. */
export function dedupePoints<P extends Point>(raw: readonly P[]): P[] {
  return raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1]!.x, p.y - raw[i - 1]!.y) > 0.5);
}

/**
 * A freeform or pen path from placed points (repeated clicks on one spot count once). Points
 * placed by dragging with the pen keep their Bézier control points.
 */
export function freeformObject(raw: readonly PathPoint[], closed: boolean, theme: Theme): Record<string, unknown> {
  const points = dedupePoints(raw).map((p) => ({ x: p.x, y: p.y, ...(p.in ? { in: p.in } : {}), ...(p.out ? { out: p.out } : {}) }));
  return closed
    ? { type: 'path', points, closed: true, ...shapeStyle(theme) }
    : { type: 'path', points, closed: false, fill: 'none', stroke: lineStroke(theme) };
}

/** A drawable stand-in for a path or connector being drawn (schema defaults filled in). */
/** Id of the stand-in object drawn while a drawing tool drags (must pass the schema's id rule). */
export const PREVIEW_ID = 'draw-preview';

export function previewPath(raw: Record<string, unknown>): SlideObject | null {
  const r = SlideObjectSchema.safeParse({ ...raw, id: PREVIEW_ID });
  return r.success ? r.data : null;
}

// --- picture crop --------------------------------------------------------------------------------

/** The whole (uncropped) image of a picture, as a box in the picture's rotated frame. */
export function fullImageBox(o: ImageObject): Box {
  const c = o.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const width = o.width / (1 - c.left - c.right);
  const height = o.height / (1 - c.top - c.bottom);
  return { x: o.x - c.left * width, y: o.y - c.top * height, width, height, rotation: o.rotation };
}

/** Smallest part of a picture a crop keeps, as a fraction of each side. */
const MIN_KEEP = 0.02;

/**
 * The crop after dragging crop handle (u, v) of `start` (as it was when the drag began) to `p`.
 * u, v ∈ {0, 0.5, 1}: 0 moves the left/top edge, 1 the right/bottom edge, 0.5 neither.
 */
export function cropFromHandle(start: ImageObject, u: number, v: number, p: Point): Crop {
  const c = start.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const full = fullImageBox(start);
  const local = rotatePoint(p, boxCenter(start), -start.rotation);
  const fu = (local.x - full.x) / full.width;
  const fv = (local.y - full.y) / full.height;
  const clamp = (x: number, hi: number) => Math.min(Math.max(x, 0), Math.max(hi, 0));
  const next = { ...c };
  if (u === 0) next.left = clamp(fu, 1 - c.right - MIN_KEEP);
  if (u === 1) next.right = clamp(1 - fu, 1 - c.left - MIN_KEEP);
  if (v === 0) next.top = clamp(fv, 1 - c.bottom - MIN_KEEP);
  if (v === 1) next.bottom = clamp(1 - fv, 1 - c.top - MIN_KEEP);
  return next;
}
