/**
 * The slide canvas: one slide at the current zoom, with selection, move/resize/rotate handles and
 * drawing tools. Zoom is a single CSS `transform: scale()` on the slide (decision 0001); the
 * viewport owns scrolling and panning. Handles are drawn in screen pixels on top, so they keep
 * their size at any zoom.
 *
 * Every change goes through document commands; a drag is one undo step (coalesced commands).
 */
import { CommentsOverlay } from './CommentsOverlay.tsx';
import { closeWarning, useReview } from '../editor/review.ts';
import {
  CENTER,
  boundsContain,
  boundsFromPoints,
  boundsToBox,
  boxCenter,
  boxCorners,
  canHoldText,
  emptyShapeText,
  inheritedObjects,
  keyPoints,
  measureBetween,
  fromPt,
  type Unit,
  isBoxObject,
  normalizeAngle,
  objectBounds,
  objectFrame,
  objectOutline,
  resizeAbout,
  rotatePoint,
  adjustShape,
  dragEllipseHandle,
  ellipseHandles,
  type Ellipse,
  type EllipseHandleId,
  cornerHandle,
  cornerRadiusAt,
  insertPathPoint,
  movePathControl,
  movePathPoint,
  pathData,
  shapeHandles,
  type PathPoint,
  type ShapeHandleId,
  type ShapeObject,
  textFields,
  textScale,
  walkObjects,
  keptAspect,
  measureObject,
  toPathObject,
  type Measurement,
  type TextFields,
  unionBounds,
  type Bounds,
  type Box,
  type BoxObject,
  type Line,
  type PathObject,
  type ImageObject,
  type Deck,
  type ConnectorObject,
  connectorRoute,
  type Point,
  type Rect,
  type TableObject,
  type SlideObject,
  type Theme,
} from '@combodeck/core';
import {
  ObjectView,
  ShapeLayer,
  ShapeTextFrame,
  TableView,
  SlideContent,
  TextBoxFrame,
  textAreaClass,
  textAreaStyle,
} from '@combodeck/render';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { dispatch, isolateGroup, leaveIsolation, select, selectCell, setTool, setZoom, startEditing, startEditingPoints, startFillingPlaceholder, stopEditing, useEditor, type DrawTool } from '../editor/store.ts';
import { CellEditor, TextEditor } from '../text/TextEditor.tsx';
import { activeEditor, placeCaret } from '../text/active.ts';
import { cellRange, editCell, moveCell } from '../editor/tableCommands.ts';
import { focusLatexSource } from '../latex/latexCommands.ts';
import { CodeEditor } from '../blocks/CodeEditor.tsx';
import { CLOSE_PX, PATH_TOOLS, PREVIEW_ID, cropFromHandle, fullImageBox, dedupePoints, freeformObject, nearestAnchor, pathToolObject, previewPath, type Attachment, type PathTool } from './drawTools.ts';
import { liveTableBadge, useLiveTables } from '../table/liveTables.ts';
import { dropFiles, pasteTextBox } from '../editor/clipboardCommands.ts';
import { insertWebImage, webImageUrl } from '../editor/pictureCommands.ts';
import { expectTyping, runAppCommand } from '../editor/appCommands.ts';
import { useHelp, usePracticeCopy } from '../editor/help.ts';
import { ObjectMenu } from './ObjectMenu.tsx';
import { openObjectMenu } from '../editor/objectMenuState.ts';
import { TrustBar, useTrustBar } from './TrustedFolders.tsx';

/** CSS px per point. */
const PX_PER_PT = 96 / 72;
/** Gap around the slide, in px. */
const PAD = 40;
/**
 * In the editor, objects that run past the slide's edge show in full, as in PowerPoint; the slide
 * show, thumbnails and exports still cut them at the edge.
 */
const EDIT_OVERFLOW = { overflow: 'visible' } as const;
/** A press that moves less than this (px) is a click, not a drag. */
const CLICK_SLOP = 3;
/** Handle square size and rotation-handle distance, in px. */
const HANDLE = 8;
const ROTATE_OFFSET = 24;
/** Smallest size a resize can reach, in points. */
const MIN_SIZE = 0.5;
/** Narrowest a column gets when its line is dragged, in points. */
const MIN_COLUMN = 12;
/** Least height a row gets when its line is dragged, in points (its text may still need more). */
const MIN_ROW = 8;

const ACCENT = '#2e6b4c';
/** Smart-guide colour and snapping distance (px). */
const GUIDE = '#e0249a';
/** Ruler guides (the user's own, unlike the smart guides). */
const USER_GUIDE = '#1f8fd6';
const SNAP_PX = 6;
/** Corner-radius handle colour, and how far from the corner it sits when the radius is small (px). */
const RADIUS_HANDLE = '#f2c200';
const RADIUS_MIN_PX = 14;
/** How far inside its corner a path vertex's rounding handle sits when the corner is sharp (px). */
const ROUND_OFFSET_PX = 12;

/** `p` moved onto the nearest 45° line through `from` (Shift while placing points). */
/**
 * The text scale at which the text area `el` fits its box (decision 0020): the largest scale that
 * fits, at most 1 for `shrink`. Tried by setting the area's zoom and insets for a moment, as the
 * renderer would; sizes are read in the area's own (zoomed) coordinates, so rotation and the canvas
 * zoom do not matter.
 */
function fitScale(el: HTMLElement, f: TextFields): number {
  const saved = { zoom: el.style.zoom, padding: el.style.padding };
  const p = f.padding;
  const fits = (s: number): boolean => {
    el.style.zoom = String(s);
    el.style.padding = `${p.top / s}pt ${p.right / s}pt ${p.bottom / s}pt ${p.left / s}pt`;
    const kids = [...el.children] as HTMLElement[];
    if (!kids.length) return true;
    const top = Math.min(...kids.map((c) => c.offsetTop));
    const bottom = Math.max(...kids.map((c) => c.offsetTop + c.offsetHeight));
    const inset = ((p.top + p.bottom) / s) * PX_PER_PT;
    return bottom - top <= el.clientHeight - inset + 0.5 && el.scrollWidth <= el.clientWidth + 1;
  };
  try {
    const max = f.autofit === 'shrink' ? 1 : 10;
    const current = textScale(f);
    // Still right: the current scale fits and a slightly larger one does not.
    if (fits(current) && (current >= max || !fits(Math.min(max, current * 1.02)))) return current;
    if (fits(max)) return max;
    let lo = 0.05;
    let hi = max;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 100) / 100;
  } finally {
    el.style.zoom = saved.zoom;
    el.style.padding = saved.padding;
  }
}

/** A measurement's numbers in the deck unit, rounded for display. */
function shown(pt: number, unit: Unit): string {
  return String(Number(fromPt(pt, unit).toFixed(2)));
}

/** The measure tool's line, end ticks and readout (length, horizontal and vertical distances, angle). */
function MeasureOverlay({ a, b, zoom, unit, size }: { a: Point; b: Point; zoom: number; unit: Unit; size: { width: number; height: number } }): ReactElement {
  const k = PX_PER_PT * zoom;
  const m = measureBetween(a, b);
  const ax = a.x * k;
  const ay = a.y * k;
  const bx = b.x * k;
  const by = b.y * k;
  const len = Math.hypot(bx - ax, by - ay);
  // Unit normal for the end ticks.
  const nx = len ? -(by - ay) / len : 0;
  const ny = len ? (bx - ax) / len : 1;
  const tick = (x: number, y: number) => <line x1={x - nx * 6} y1={y - ny * 6} x2={x + nx * 6} y2={y + ny * 6} />;
  return (
    <>
      <svg className="measure-overlay" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }} width={1} height={1}>
        <g stroke="#d9480f" strokeWidth={1.5}>
          <line x1={ax} y1={ay} x2={bx} y2={by} />
          {tick(ax, ay)}
          {tick(bx, by)}
        </g>
      </svg>
      <div
        className="measure-label"
        data-testid="measure-label"
        style={{
          left: (ax + bx) / 2,
          top: (ay + by) / 2,
          transform: readoutShift((ax + bx) / 2, (ay + by) / 2, size, k),
        }}
      >
        <strong>
          {shown(m.length, unit)} {unit}
        </strong>
        <span>
          Across {shown(m.dx, unit)} · down {shown(m.dy, unit)} · {Number(m.angle.toFixed(1))}°
        </span>
      </div>
    </>
  );
}

/** Where a measure readout sits by its anchor: below right, or on the side with room near the slide's right and bottom edges. */
function readoutShift(x: number, y: number, size: { width: number; height: number }, k: number): string {
  return `translate(${x > size.width * k * 0.6 ? 'calc(-100% - 10px)' : '10px'}, ${y > size.height * k * 0.8 ? 'calc(-100% - 10px)' : '10px'})`;
}

/** The measured object's outline and its area and perimeter, or its length (M24). */
function ObjectMeasureOverlay({
  view,
  zoom,
  unit,
  size,
}: {
  view: Extract<MeasureView, { kind: 'object' }>;
  zoom: number;
  unit: Unit;
  size: { width: number; height: number };
}): ReactElement {
  const k = PX_PER_PT * zoom;
  const x = view.at.x * k;
  const y = view.at.y * k;
  const perUnit = fromPt(1, unit);
  const area = String(Number((view.m.kind === 'closed' ? view.m.area * perUnit * perUnit : 0).toPrecision(6)));
  return (
    <>
      <svg className="measure-overlay" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }} width={1} height={1}>
        <path d={view.outline} transform={`scale(${k})`} fill="rgba(217, 72, 15, 0.08)" stroke="#d9480f" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 3" />
      </svg>
      <div className="measure-label" data-testid="measure-label" style={{ left: x, top: y, transform: readoutShift(x, y, size, k) }}>
        {view.m.kind === 'closed' ? (
          <>
            <strong>
              Area {area} {unit}²
            </strong>
            <span>
              Perimeter {shown(view.m.perimeter, unit)} {unit}
            </span>
          </>
        ) : (
          <strong>
            Length {shown(view.m.length, unit)} {unit}
          </strong>
        )}
      </div>
    </>
  );
}

/** A hint for the active drawing tool, shown at the top of the canvas. */
const TOOL_HINTS: Partial<Record<DrawTool, string>> = {
  pen: 'Click to add a corner point. Drag to add a curved point. Click the first point to close the shape. Press Enter to finish an open path.',
  freeform: 'Click to add each corner point. Click the first point to close the shape. Press Enter or double-click to finish an open path.',
  measure: 'Drag between two points to measure the distance. The ends snap to the corners, edges and centers of objects. Click a shape to see its area and perimeter. Click a line or curve to see its length. Press Escape to finish.',
};

function constrain45(from: Point, p: Point): Point {
  const dx = p.x - from.x;
  const dy = p.y - from.y;
  const len = Math.hypot(dx, dy);
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: from.x + len * Math.cos(a), y: from.y + len * Math.sin(a) };
}

/** The 8 resize handles as (u, v) reference points of the frame. */
const RESIZE_HANDLES = [
  [0, 0],
  [0.5, 0],
  [1, 0],
  [1, 0.5],
  [1, 1],
  [0.5, 1],
  [0, 1],
  [0, 0.5],
] as const;

type Selected =
  | { kind: 'box'; object: BoxObject }
  | { kind: 'line'; object: Line }
  | { kind: 'connector'; object: ConnectorObject }
  | { kind: 'points'; object: PathObject }
  | { kind: 'crop'; object: ImageObject }
  | { kind: 'bounds'; box: Box; objects: SlideObject[] };

function describeSelection(objects: readonly SlideObject[], selection: readonly string[], editingId: string | null, editPoints: boolean): Selected | null {
  const picked = objects.filter((o) => selection.includes(o.id));
  if (picked.length === 0) return null;
  const only = picked.length === 1 ? picked[0]! : undefined;
  if (only?.type === 'image' && editingId === only.id) return { kind: 'crop', object: only };
  if (only && isBoxObject(only)) return { kind: 'box', object: only };
  if (only?.type === 'line') return { kind: 'line', object: only };
  if (only?.type === 'connector') return { kind: 'connector', object: only };
  if (only?.type === 'path' && editingId === only.id && editPoints) return { kind: 'points', object: only };
  return { kind: 'bounds', box: boundsToBox(unionBounds(picked.map(objectBounds))), objects: picked };
}

type Gesture =
  | {
      kind: 'move';
      start: Point;
      applied: Point;
      key: string;
      moved: boolean;
      press: string | null;
      edit: string | null;
      client: Point;
      /** Bounds of what moves, taken when the drag starts (for smart guides). */
      base: Bounds | null;
      /** Ctrl was held: the drag moves a copy, and a click without a drag deselects `toggleOff` (M25). */
      copy?: boolean;
      toggleOff?: string | null;
    }
  | { kind: 'resize'; u: number; v: number; start: Box; single: boolean; applied: Box; key: string }
  | { kind: 'radius'; object: Rect; key: string }
  | { kind: 'adjust'; object: ShapeObject; handle: ShapeHandleId; key: string }
  | { kind: 'oval'; object: Ellipse; handle: EllipseHandleId; key: string }
  | { kind: 'column'; table: TableObject; index: number; start: Point; key: string }
  | { kind: 'row'; table: TableObject; index: number; start: Point; key: string }
  | { kind: 'rotate'; center: Point; startAngle: number; single: BoxObject | null; applied: number; key: string }
  | { kind: 'endpoint'; line: Line; end: 1 | 2; key: string }
  | { kind: 'draw'; tool: DrawTool; start: Point; current: Point; moved: boolean; trail: Point[]; from: Attachment | null; to: Attachment | null }
  | { kind: 'vertex'; path: PathObject; index: number; key: string; moved: boolean }
  | { kind: 'control'; path: PathObject; index: number; which: 'in' | 'out'; key: string }
  | { kind: 'round'; path: PathObject; index: number; key: string }
  | { kind: 'pen'; index: number; closing: boolean; start: Point; moved: boolean }
  | { kind: 'crop'; image: ImageObject; u: number; v: number; key: string }
  | { kind: 'guide'; axis: 'x' | 'y'; index: number; key: string; at: number }
  | { kind: 'cend'; connector: ConnectorObject; end: 0 | 1; key: string; to: Attachment | null }
  | { kind: 'marquee'; start: Point; additive: boolean; base: string[]; moved: boolean }
  | { kind: 'pan'; x: number; y: number; left: number; top: number }
  | { kind: 'measure'; start: Point; client: Point };

/** What the measure tool shows: a distance dragged out, or the object clicked (M24). */
type MeasureView = { kind: 'distance'; a: Point; b: Point } | { kind: 'object'; id: string; m: Measurement; outline: string; at: Point };

/** SVG path data, in points, for the outline the measure tool highlights. */
function measureOutline(o: SlideObject): string {
  switch (o.type) {
    case 'line':
      return `M${o.x1} ${o.y1}L${o.x2} ${o.y2}`;
    case 'connector':
      return o.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');
    case 'path':
      return [pathData(o.points, o.closed, o.smooth), ...(o.contours ?? []).map((c) => pathData(c, true, false))].join(' ');
    case 'rect':
    case 'ellipse':
    case 'shape': {
      const p = toPathObject(o);
      return [pathData(p.points, true, p.smooth), ...(p.contours ?? []).map((c) => pathData(c, true, false))].join(' ');
    }
    default:
      return '';
  }
}

/**
 * The innermost object under the window point that the measure tool can measure: a shape, line or
 * path, inside a group too, or an inherited one. A shape's text counts as the shape.
 */
function measurableAt(x: number, y: number, lookup: ReadonlyMap<string, SlideObject>): SlideObject | undefined {
  for (const el of document.elementsFromPoint(x, y)) {
    const textOf = el.closest<HTMLElement>('[data-text-of]')?.dataset['textOf'];
    const host = textOf ? lookup.get(textOf) : undefined;
    if (host && measureObject(host)) return host;
    let node = el.closest<HTMLElement>('.cd-object');
    while (node) {
      const o = lookup.get(node.dataset['objectId'] ?? '');
      if (o && measureObject(o)) return o;
      node = node.parentElement?.closest<HTMLElement>('.cd-object') ?? null;
    }
  }
  return undefined;
}

let gestureCounter = 0;
const nextKey = () => `gesture-${++gestureCounter}`;

/** The inherited placeholder text box under `target`, if any: clicking it fills it in on this slide. */
function inheritedPlaceholderHit(target: Element, inherited: readonly SlideObject[]): string | undefined {
  const el = target.closest<HTMLElement>('.cd-inherited .cd-textbox');
  const id = el?.dataset['objectId'];
  const o = id ? inherited.find((x) => x.id === id) : undefined;
  return o?.type === 'text' && o.placeholder !== undefined ? o.id : undefined;
}

/**
 * Outermost object under `target` on the canvas slide (clicking a group's child selects the group).
 * A shape's text area belongs to its shape.
 */
function topLevelHit(target: Element): string | undefined {
  if (target.closest('.cd-inherited')) return undefined; // inherited objects are locked (decision 0012)
  // A shape's text belongs to the shape, unless the shape is part of a symbol instance (decision 0023).
  const textOf = target.closest('.cd-symbol-content') ? undefined : target.closest<HTMLElement>('[data-text-of]')?.dataset['textOf'];
  if (textOf) return textOf;
  let el = target.closest<HTMLElement>('.cd-object');
  let id: string | undefined;
  while (el) {
    id = el.dataset['objectId'];
    el = el.parentElement?.closest<HTMLElement>('.cd-object') ?? null;
  }
  return id;
}

/**
 * The slide's objects as seen while group `id` is isolated (decision 0019): the groups around it
 * are opened up so its children act as top-level objects, and everything else is dimmed and
 * locked. Null when the group is gone.
 */
export function isolatedView(objects: readonly SlideObject[], id: string): SlideObject[] | null {
  const dim = (o: SlideObject): SlideObject => ({ ...o, opacity: o.opacity * 0.3, locked: true });
  const open = (list: readonly SlideObject[]): SlideObject[] | null => {
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      if (o.type !== 'group') continue;
      const inner = o.id === id ? o.children : open(o.children);
      if (inner) return [...list.slice(0, i).map(dim), ...inner, ...list.slice(i + 1).map(dim)];
    }
    return null;
  };
  return open(objects);
}

/** Topmost unlocked object at a screen point: locked objects are clicked through (decision 0016). */
function unlockedHit(x: number, y: number, target: Element, objects: readonly SlideObject[]): string | undefined {
  const locked = new Set(objects.filter((o) => o.locked).map((o) => o.id));
  const first = topLevelHit(target);
  if (first && !locked.has(first)) return first;
  // Inherited objects are locked too: an object set behind the parent's is clicked through them (decision 0039).
  if (!first && !target.closest('.cd-inherited')) return undefined;
  for (const el of document.elementsFromPoint(x, y)) {
    const id = topLevelHit(el);
    if (id && !locked.has(id)) return id;
  }
  return undefined;
}

function angleDeg(c: Point, p: Point): number {
  return (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
}

/** Snap the vector from `a` to `b` to a multiple of 45°. */
function snap45(a: Point, b: Point): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: a.x + len * Math.cos(ang), y: a.y + len * Math.sin(ang) };
}

/** A smart guide: a line at `at` along one axis, spanning `from`–`to` on the other (points). */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** Lines things snap to: other objects' edges and centres, and the slide's. */
interface SnapTargets {
  x: { at: number; span: [number, number] }[];
  y: { at: number; span: [number, number] }[];
}

function snapTargets(
  objects: readonly SlideObject[],
  exclude: readonly string[],
  size: { width: number; height: number },
  aids: Pick<Deck, 'guides' | 'grid'>,
): SnapTargets {
  const t: SnapTargets = {
    x: [0, size.width / 2, size.width].map((at) => ({ at, span: [0, size.height] as [number, number] })),
    y: [0, size.height / 2, size.height].map((at) => ({ at, span: [0, size.width] as [number, number] })),
  };
  // Ruler guides (unless hidden), and the grid when snapping to it is on.
  const guides = useEditor.getState().showGuides ? aids.guides : undefined;
  for (const at of guides?.x ?? []) t.x.push({ at, span: [0, size.height] });
  for (const at of guides?.y ?? []) t.y.push({ at, span: [0, size.width] });
  if (aids.grid?.snap && aids.grid.spacing > 0) {
    for (let at = aids.grid.spacing; at < size.width; at += aids.grid.spacing) t.x.push({ at, span: [0, size.height] });
    for (let at = aids.grid.spacing; at < size.height; at += aids.grid.spacing) t.y.push({ at, span: [0, size.width] });
  }
  for (const o of objects) {
    if (exclude.includes(o.id) || o.hidden) continue;
    const b = objectBounds(o);
    for (const at of [b.minX, (b.minX + b.maxX) / 2, b.maxX]) t.x.push({ at, span: [b.minY, b.maxY] });
    for (const at of [b.minY, (b.minY + b.maxY) / 2, b.maxY]) t.y.push({ at, span: [b.minX, b.maxX] });
  }
  return t;
}

/**
 * Snap one axis: the candidate `features` (e.g. left, centre, right of the moving box) against the
 * targets. Returns the shift to apply and the guides it lines up with (none if nothing is within
 * `tol`). `other` is the moving box's extent on the other axis, for the guide's length.
 */
function snapAxis(
  axis: 'x' | 'y',
  features: readonly number[],
  targets: SnapTargets['x'],
  tol: number,
  other: [number, number],
): { shift: number; guides: Guide[] } {
  let best: number | null = null;
  for (const f of features) {
    for (const t of targets) {
      const d = t.at - f;
      if (Math.abs(d) <= tol && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  if (best === null) return { shift: 0, guides: [] };
  const shift = best;
  const guides: Guide[] = [];
  for (const f of features) {
    for (const t of targets) {
      if (Math.abs(t.at - (f + shift)) > 1e-6) continue;
      guides.push({ axis, at: t.at, from: Math.min(t.span[0], other[0]), to: Math.max(t.span[1], other[1]) });
    }
  }
  return { shift, guides };
}

/** Default width of a text box made by clicking with the Text Box tool, in points. */
const TEXT_BOX_WIDTH = 288;
/** Height of a one-line text box with PowerPoint's insets (3.6 pt above and below), in points. */
export const oneLine = (fontSize: number): number => fontSize * 1.2 + 7.2;

/** Fill and outline of a new rectangle or oval: the theme's defaults (decision 0011). */
function shapeStyle(theme: Theme): Record<string, unknown> {
  const d = theme.defaults.shape;
  return { fill: d.fill, stroke: d.stroke ? { ...d.stroke } : null };
}

/** The object a drawing tool makes from a drag (or a click: default size at the point). */
function drawnObject(tool: DrawTool, a: Point, b: Point, moved: boolean, constrain: boolean, theme: Theme): Record<string, unknown> {
  if (tool === 'text') {
    // The box keeps the size drawn (at least one line); "Resize box to fit text" is off by default.
    const t = theme.defaults.text;
    const line = oneLine(t.fontSize);
    const width = moved ? Math.max(Math.abs(b.x - a.x), 18) : TEXT_BOX_WIDTH;
    const height = moved ? Math.max(Math.abs(b.y - a.y), line) : line;
    const x = moved ? Math.min(a.x, b.x) : a.x;
    const y = moved ? Math.min(a.y, b.y) : a.y;
    return {
      type: 'text',
      x,
      y,
      width,
      height,
      autoHeight: false,
      style: { color: t.color, fontSize: t.fontSize, fontFamily: t.fontFamily },
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    };
  }
  if (tool === 'line' || tool === 'arrow') {
    const end = moved ? (constrain ? snap45(a, b) : b) : { x: a.x + 144, y: a.y };
    return {
      type: 'line',
      x1: a.x,
      y1: a.y,
      x2: end.x,
      y2: end.y,
      stroke: { ...theme.defaults.line },
      ...(tool === 'arrow' ? { endArrow: 'triangle' } : {}),
    };
  }
  let box: Box;
  if (!moved) {
    const w = tool === 'ellipse' ? 108 : 144;
    const h = tool === 'ellipse' ? 108 : 72;
    box = { x: a.x - w / 2, y: a.y - h / 2, width: w, height: h };
  } else {
    let w = b.x - a.x;
    let h = b.y - a.y;
    if (constrain) {
      const s = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * s;
      h = Math.sign(h || 1) * s;
    }
    box = { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), width: Math.abs(w), height: Math.abs(h) };
  }
  if (tool === 'ellipse') return { type: 'ellipse', ...box, ...shapeStyle(theme) };
  return { type: 'rect', ...box, cornerRadius: 0, ...shapeStyle(theme) };
}

/** A drawable stand-in for the object being drawn (defaults filled in by hand, not validated). */
function previewObject(raw: Record<string, unknown>, theme: Theme): SlideObject {
  const common = { id: PREVIEW_ID, opacity: 1 };
  const solid = { dash: 'solid' as const, cap: 'butt' as const, join: 'miter' as const };
  if (raw['type'] === 'line') {
    return {
      ...common,
      type: 'line',
      x1: raw['x1'] as number,
      y1: raw['y1'] as number,
      x2: raw['x2'] as number,
      y2: raw['y2'] as number,
      stroke: { ...theme.defaults.line, ...solid },
      startArrow: 'none',
      endArrow: (raw['endArrow'] as Line['endArrow'] | undefined) ?? 'none',
    };
  }
  const box = {
    x: raw['x'] as number,
    y: raw['y'] as number,
    width: raw['width'] as number,
    height: raw['height'] as number,
    rotation: 0,
  };
  if (raw['type'] === 'text') {
    return { ...common, type: 'rect', ...box, cornerRadius: 0, fill: 'none', stroke: { color: ACCENT, width: 1, ...solid, dash: 'dash' } };
  }
  const d = theme.defaults.shape;
  const stroke = d.stroke ? { ...d.stroke, ...solid } : null;
  if (raw['type'] === 'ellipse') return { ...common, type: 'ellipse', ...box, fill: d.fill, stroke };
  return { ...common, type: 'rect', ...box, cornerRadius: (raw['cornerRadius'] as number) ?? 0, fill: d.fill, stroke };
}

/** Overlay in screen px: selection outlines, frame, handles and the marquee. */
/** The grid (when shown) and the ruler guides, which can be dragged (off the slide to remove). */
function AidsOverlay({ deck, zoom, width, height }: { deck: Deck; zoom: number; width: number; height: number }): ReactElement | null {
  const k = PX_PER_PT * zoom;
  const showGuides = useEditor((s) => s.showGuides);
  const { grid } = deck;
  const guides = showGuides ? deck.guides : undefined;
  if (!grid?.show && !guides) return null;
  const lines: ReactElement[] = [];
  if (grid?.show && grid.spacing * k >= 4) {
    for (let at = grid.spacing; at < deck.slideSize.width; at += grid.spacing) lines.push(<line key={`gx${at}`} x1={at * k} x2={at * k} y1={0} y2={height} />);
    for (let at = grid.spacing; at < deck.slideSize.height; at += grid.spacing) lines.push(<line key={`gy${at}`} y1={at * k} y2={at * k} x1={0} x2={width} />);
  }
  const guide = (axis: 'x' | 'y', at: number, i: number) => {
    const a = at * k;
    const geo = axis === 'x' ? { x1: a, x2: a, y1: -PAD, y2: height + PAD } : { y1: a, y2: a, x1: -PAD, x2: width + PAD };
    return (
      <g key={`${axis}${i}`}>
        <line {...geo} stroke={USER_GUIDE} strokeWidth={1} strokeDasharray="6 3" />
        <line
          {...geo}
          data-guide={`${axis}:${i}`}
          stroke="transparent"
          strokeWidth={7}
          style={{ pointerEvents: 'stroke', cursor: axis === 'x' ? 'col-resize' : 'row-resize' }}
        >
          <title>Guide: drag to move, drag off the slide to remove</title>
        </line>
      </g>
    );
  };
  return (
    <svg className="aids-overlay" width={width} height={height} overflow="visible" style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
      {lines.length > 0 && (
        <g data-testid="grid" stroke="rgba(85, 85, 85, 0.22)" strokeWidth={1}>
          {lines}
        </g>
      )}
      {guides?.x.map((at, i) => guide('x', at, i))}
      {guides?.y.map((at, i) => guide('y', at, i))}
    </svg>
  );
}

function HandlesOverlay({
  objects,
  selected,
  selection,
  marquee,
  guides,
  zoom,
  width,
  height,
  pathVertex,
}: {
  pathVertex: number | null;
  objects: readonly SlideObject[];
  selected: Selected | null;
  selection: readonly string[];
  marquee: { a: Point; b: Point } | null;
  guides: readonly Guide[];
  zoom: number;
  width: number;
  height: number;
}): ReactElement {
  const k = PX_PER_PT * zoom;
  const px = (p: Point) => ({ x: p.x * k, y: p.y * k });
  const pts = (ps: Point[]) => ps.map((p) => `${p.x * k},${p.y * k}`).join(' ');
  const handle = (p: Point, key: string, cursor: string) => (
    <rect
      key={key}
      data-handle={key}
      x={p.x - HANDLE / 2}
      y={p.y - HANDLE / 2}
      width={HANDLE}
      height={HANDLE}
      fill="#ffffff"
      stroke={ACCENT}
      strokeWidth={1.25}
      style={{ pointerEvents: 'all', cursor }}
    />
  );
  // The yellow diamond that sets a rectangle's corner radius: on the top edge, `radius` in from
  // the left corner (but never on top of the corner handle).
  const radiusHandle = (o: Rect) => {
    const r = Math.min(o.cornerRadius, o.width / 2, o.height / 2);
    const d = Math.min(Math.max(r, RADIUS_MIN_PX / k), o.width / 2);
    const c = boxCenter(o);
    const p = px(rotatePoint({ x: o.x + d, y: o.y + Math.min(RADIUS_MIN_PX / k, o.height / 2) }, c, o.rotation));
    const s = HANDLE / 2 + 1;
    return (
      <polygon
        data-handle="radius"
        points={`${p.x},${p.y - s} ${p.x + s},${p.y} ${p.x},${p.y + s} ${p.x - s},${p.y}`}
        fill={RADIUS_HANDLE}
        stroke="#6b5500"
        strokeWidth={1}
        style={{ pointerEvents: 'all', cursor: 'pointer' }}
      >
        <title>Corner radius</title>
      </polygon>
    );
  };
  // A preset shape's yellow diamonds (decision 0019): the radius one is kept clear of its corner.
  const HANDLE_TITLES: Record<ShapeHandleId, string> = {
    shaft: 'Drag this handle to change the thickness of the shaft.',
    head: 'Drag this handle to change the length of the head.',
    inner: 'Drag this handle to change the depth of the points.',
    radius: 'Drag this handle along the edge to round the corners.',
  };
  const adjustHandles = (o: ShapeObject) =>
    shapeHandles(o).map((h) => {
      let at = h.point;
      if (h.along && h.from) {
        const d = Math.hypot(h.point.x - h.from.x, h.point.y - h.from.y);
        const min = RADIUS_MIN_PX / k;
        if (d < min) at = { x: h.from.x + h.along.x * min, y: h.from.y + h.along.y * min };
      }
      const p = px(at);
      const s = HANDLE / 2 + 1;
      return (
        <polygon
          key={h.id}
          data-handle={`adjust:${h.id}`}
          points={`${p.x},${p.y - s} ${p.x + s},${p.y} ${p.x},${p.y + s} ${p.x - s},${p.y}`}
          fill={RADIUS_HANDLE}
          stroke="#6b5500"
          strokeWidth={1}
          style={{ pointerEvents: 'all', cursor: 'pointer' }}
        >
          <title>{HANDLE_TITLES[h.id]}</title>
        </polygon>
      );
    });
  // An oval's yellow diamonds (decision 0037): one makes a hole (a ring), the others cut a slice.
  const OVAL_TITLES: Record<EllipseHandleId, string> = {
    hole: 'Drag this handle out from the center to make a hole: a ring.',
    start: 'Drag this handle around the edge to cut a slice (Shift: 15° steps).',
    end: 'Drag this handle around the edge to change the slice (Shift: 15° steps).',
  };
  const ovalHandles = (o: Ellipse) =>
    ellipseHandles(o).map((h) => {
      const p = px(h.point);
      const s = HANDLE / 2 + 1;
      return (
        <polygon
          key={h.id}
          data-handle={`oval:${h.id}`}
          points={`${p.x},${p.y - s} ${p.x + s},${p.y} ${p.x},${p.y + s} ${p.x - s},${p.y}`}
          fill={RADIUS_HANDLE}
          stroke="#6b5500"
          strokeWidth={1}
          style={{ pointerEvents: 'all', cursor: 'pointer' }}
        >
          <title>{OVAL_TITLES[h.id]}</title>
        </polygon>
      );
    });
  // A table's inner column lines: drag one to move width between the two columns beside it.
  const columnHandles = (t: TableObject) => {
    const c = boxCenter(t);
    let x = t.x;
    return t.columns.slice(0, -1).map((col, i) => {
      x += col.width;
      const a = px(rotatePoint({ x, y: t.y }, c, t.rotation));
      const b = px(rotatePoint({ x, y: t.y + t.height }, c, t.rotation));
      return (
        <line key={`col:${i}`} data-handle={`col:${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={7} style={{ pointerEvents: 'stroke', cursor: 'col-resize' }}>
          <title>Drag to change the widths of the columns on either side</title>
        </line>
      );
    });
  };
  // Its row lines (the bottom one too): drag one to set the height of the row above it.
  const rowHandles = (t: TableObject) => {
    const c = boxCenter(t);
    let y = t.y;
    return t.rows.map((row, i) => {
      y += row.height;
      const a = px(rotatePoint({ x: t.x, y }, c, t.rotation));
      const b = px(rotatePoint({ x: t.x + t.width, y }, c, t.rotation));
      return (
        <line key={`row:${i}`} data-handle={`row:${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={7} style={{ pointerEvents: 'stroke', cursor: 'row-resize' }}>
          <title>Drag to change the height of the row above (a row is never shorter than its text)</title>
        </line>
      );
    });
  };
  let frame: ReactElement | null = null;
  // Locked objects (selected from the layers panel) get an outline but no handles.
  const lockedOnly = objects.some((o) => selection.includes(o.id)) && objects.filter((o) => selection.includes(o.id)).every((o) => o.locked);
  if (lockedOnly) selected = null;
  if (selected && (selected.kind === 'box' || selected.kind === 'bounds')) {
    const box = selected.kind === 'box' ? objectFrame(selected.object) : selected.box;
    const c = boxCenter(box);
    const rot = box.rotation ?? 0;
    const at = (u: number, v: number) => px(rotatePoint({ x: box.x + u * box.width, y: box.y + v * box.height }, c, rot));
    const top = at(0.5, 0);
    const up = rotatePoint({ x: 0, y: -ROTATE_OFFSET }, { x: 0, y: 0 }, rot);
    const knob = { x: top.x + up.x, y: top.y + up.y };
    frame = (
      <g>
        {selected.kind === 'bounds' && (
          <polygon points={pts(boxCorners(box))} fill="none" stroke={ACCENT} strokeWidth={1} strokeDasharray="4 3" />
        )}
        <line x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} stroke={ACCENT} strokeWidth={1} />
        <circle
          data-handle="rotate"
          cx={knob.x}
          cy={knob.y}
          r={HANDLE / 2 + 1}
          fill="#ffffff"
          stroke={ACCENT}
          strokeWidth={1.25}
          style={{ pointerEvents: 'all', cursor: 'grab' }}
        />
        {/* Under the resize handles, which win where they overlap the bottom row line. */}
        {selected.kind === 'box' && selected.object.type === 'table' && rowHandles(selected.object)}
        {RESIZE_HANDLES.map(([u, v]) =>
          handle(at(u, v), `${u},${v}`, u === 0.5 ? 'ns-resize' : v === 0.5 ? 'ew-resize' : u === v ? 'nwse-resize' : 'nesw-resize'),
        )}
        {selected.kind === 'box' && selected.object.type === 'rect' && radiusHandle(selected.object)}
        {selected.kind === 'box' && selected.object.type === 'table' && columnHandles(selected.object)}
        {selected.kind === 'box' && selected.object.type === 'shape' && adjustHandles(selected.object)}
        {selected.kind === 'box' && selected.object.type === 'ellipse' && ovalHandles(selected.object)}
      </g>
    );
  }
  if (selected?.kind === 'line') {
    const o = selected.object;
    frame = (
      <g>
        {handle(px({ x: o.x1, y: o.y1 }), 'end1', 'move')}
        {handle(px({ x: o.x2, y: o.y2 }), 'end2', 'move')}
      </g>
    );
  }
  if (selected?.kind === 'connector') {
    const o = selected.object;
    const end = (p: Point, key: string, attached: boolean) => {
      const q = px(p);
      return (
        <circle key={key} data-handle={key} cx={q.x} cy={q.y} r={HANDLE / 2 + 1} fill={attached ? ACCENT : '#ffffff'} stroke={ACCENT} strokeWidth={1.25} style={{ pointerEvents: 'all', cursor: 'move' }}>
          <title>{attached ? 'Attached: drag to move this end' : 'Drag onto a shape to attach'}</title>
        </circle>
      );
    };
    frame = (
      <g>
        {end(o.points[0]!, 'c0', o.from !== undefined)}
        {end(o.points.at(-1)!, 'c1', o.to !== undefined)}
      </g>
    );
  }
  if (selected?.kind === 'crop') {
    const o = selected.object;
    const full = fullImageBox(o);
    const c = boxCenter(o);
    const at = (u: number, v: number) => px(rotatePoint({ x: o.x + u * o.width, y: o.y + v * o.height }, c, o.rotation));
    const fullCorners = boxCorners({ ...full, rotation: 0 }).map((q) => rotatePoint(q, c, o.rotation));
    frame = (
      <g data-testid="crop-frame">
        <polygon points={pts(fullCorners)} fill="rgba(0,0,0,0.06)" stroke={ACCENT} strokeWidth={1} strokeDasharray="4 3" />
        {RESIZE_HANDLES.map(([u, v]) => {
          const q = at(u, v);
          const s = HANDLE / 2 + 1;
          return (
            <rect
              key={`${u},${v}`}
              data-handle={`crop:${u},${v}`}
              x={q.x - s}
              y={q.y - s}
              width={2 * s}
              height={2 * s}
              fill="#1f1f1f"
              stroke="#ffffff"
              strokeWidth={1.25}
              style={{ pointerEvents: 'all', cursor: u === 0.5 ? 'ns-resize' : v === 0.5 ? 'ew-resize' : u === v ? 'nwse-resize' : 'nesw-resize' }}
            />
          );
        })}
      </g>
    );
  }
  if (selected?.kind === 'points') {
    const o = selected.object;
    const s = HANDLE / 2;
    frame = (
      <g data-testid="path-points">
        <path d={pathData(o.points, o.closed, o.smooth)} transform={`scale(${k})`} vectorEffect="non-scaling-stroke" fill="none" stroke={ACCENT} strokeWidth={1} strokeDasharray="3 2" />
        {/* Curve handles: a line from the point to each control point, and a dot to drag. */}
        {!o.smooth &&
          o.points.flatMap((p, i) =>
            (['in', 'out'] as const).flatMap((which) => {
              const c = p[which];
              if (!c) return [];
              const a = px(p);
              const b = px(c);
              return [
                <line key={`l${i}${which}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ACCENT} strokeWidth={1} />,
                <circle key={`c${i}${which}`} data-handle={`c:${i}:${which}`} cx={b.x} cy={b.y} r={s - 0.5} fill="#ffffff" stroke={ACCENT} strokeWidth={1.25} style={{ pointerEvents: 'all', cursor: 'move' }}>
                  <title>Curve handle (hold Alt to move it alone)</title>
                </circle>,
              ];
            }),
          )}
        {/* Rounding handles: drag one into its corner to round that corner. */}
        {!o.smooth &&
          o.points.map((_, i) => {
            const h = cornerHandle(o.points, i, o.closed, ROUND_OFFSET_PX / k);
            if (!h) return null;
            const q = px(h);
            const d = s - 0.5;
            return (
              <polygon
                key={`r${i}`}
                data-handle={`r:${i}`}
                points={`${q.x},${q.y - d} ${q.x + d},${q.y} ${q.x},${q.y + d} ${q.x - d},${q.y}`}
                fill={RADIUS_HANDLE}
                stroke="#6b5500"
                strokeWidth={1}
                style={{ pointerEvents: 'all', cursor: 'pointer' }}
              >
                <title>Corner radius</title>
              </polygon>
            );
          })}
        {o.points.map((p, i) => {
          const q = px(p);
          const s = HANDLE / 2;
          return (
            <rect
              key={i}
              data-handle={`v:${i}`}
              x={q.x - s}
              y={q.y - s}
              width={2 * s}
              height={2 * s}
              transform={`rotate(45 ${q.x} ${q.y})`}
              fill={i === pathVertex ? ACCENT : '#ffffff'}
              stroke={ACCENT}
              strokeWidth={1.25}
              style={{ pointerEvents: 'all', cursor: 'move' }}
            />
          );
        })}
      </g>
    );
  }
  return (
    <svg
      className="selection-overlay"
      width={width}
      height={height}
      overflow="visible"
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}
    >
      {objects
        .filter((o) => selection.includes(o.id))
        .map((o) =>
          o.type === 'line' || o.type === 'connector' ? (
            <polyline key={o.id} data-selected-id={o.id} points={pts(objectOutline(o))} fill="none" stroke={ACCENT} strokeWidth={1} />
          ) : (
            <polygon key={o.id} data-selected-id={o.id} points={pts(objectOutline(o))} fill="none" stroke={ACCENT} strokeWidth={1.5} />
          ),
        )}
      {frame}
      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <line key={i} className="guide" x1={g.at * k} x2={g.at * k} y1={g.from * k} y2={g.to * k} stroke={GUIDE} strokeWidth={1} />
        ) : (
          <line key={i} className="guide" y1={g.at * k} y2={g.at * k} x1={g.from * k} x2={g.to * k} stroke={GUIDE} strokeWidth={1} />
        ),
      )}
      {marquee && (
        <rect
          className="marquee"
          x={Math.min(marquee.a.x, marquee.b.x) * k}
          y={Math.min(marquee.a.y, marquee.b.y) * k}
          width={Math.abs(marquee.b.x - marquee.a.x) * k}
          height={Math.abs(marquee.b.y - marquee.a.y) * k}
          fill="rgba(46, 107, 76, 0.08)"
          stroke={ACCENT}
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      )}
    </svg>
  );
}

export function Canvas(): ReactElement {
  const placingComment = useReview((s) => s.placing !== null);
  const reviewWarning = useReview((s) => s.warning);
  const trustBar = useTrustBar();
  // A practice copy of example slides says so (decision 0054), until it is saved elsewhere or the bar is closed.
  const practiceCopy = usePracticeCopy();
  const practiceClosed = useHelp((s) => s.barClosed);
  const practiceBar = practiceCopy && !practiceClosed;
  const warningTone = useReview((s) => s.warningTone);
  const warningAction = useReview((s) => s.warningAction);
  const size = useEditor((s) => s.deck.slideSize);
  const slide = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId));
  const deck = useEditor((s) => s.deck);
  const selection = useEditor((s) => s.selection);
  const zoom = useEditor((s) => s.zoom);
  const fit = useEditor((s) => s.fit);
  const tool = useEditor((s) => s.tool);
  const editingId = useEditor((s) => s.editingId);
  const cell = useEditor((s) => s.cell);
  const liveTables = useLiveTables();
  const theme = useEditor((s) => s.theme);
  const [guides, setGuides] = useState<Guide[]>([]);
  const viewport = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const zoomAnchor = useRef<{ slide: Point; client: Point } | null>(null);
  const [marquee, setMarquee] = useState<{ a: Point; b: Point } | null>(null);
  // The measure tool's last measurement; it stays until the tool is put away or the slide changes.
  const [measure, setMeasure] = useState<MeasureView | null>(null);
  useEffect(() => setMeasure(null), [tool, slide?.id]);
  const [preview, setPreview] = useState<SlideObject | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);

  const widthPx = size.width * PX_PER_PT * zoom;
  const heightPx = size.height * PX_PER_PT * zoom;
  const isolated = useEditor((s) => s.isolated);
  const view = useMemo(() => (slide && isolated ? isolatedView(slide.objects, isolated) : null), [slide, isolated]);
  useEffect(() => {
    if (isolated && !view) leaveIsolation(); // the group was deleted, ungrouped or undone
  }, [isolated, view]);
  const objects = view ?? slide?.objects ?? [];
  const shownSlide = slide && view ? { ...slide, objects: view } : slide;
  const editPoints = useEditor((s) => s.editPoints);
  const selected = describeSelection(objects, selection, editingId, editPoints);
  const pathVertex = useEditor((s) => s.pathVertex);
  /** Points of the freeform or pen path being placed, and the pointer (rubber band). */
  const [freeform, setFreeform] = useState<{ points: PathPoint[]; hover: Point } | null>(null);
  /** Objects shown from the parent chain: locked, but smart guides snap to them. */
  const inherited = useMemo(() => (slide ? inheritedObjects(deck, slide) : []), [deck.slides, slide]);

  // Fit zoom follows the window size.
  const applyFit = useCallback(() => {
    const el = viewport.current;
    if (!el || !useEditor.getState().fit) return;
    const z = Math.min(
      (el.clientWidth - 2 * PAD) / (size.width * PX_PER_PT),
      (el.clientHeight - 2 * PAD) / (size.height * PX_PER_PT),
    );
    if (z > 0 && Math.abs(z - useEditor.getState().zoom) > 1e-4) setZoom(z, true);
  }, [size.width, size.height]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(applyFit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [applyFit]);
  useEffect(() => {
    if (fit) applyFit();
  }, [fit, applyFit]);

  // Keep the point under the cursor fixed while Ctrl+wheel zooming.
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const el = viewport.current;
    const pg = page.current;
    if (!anchor || !el || !pg) return;
    zoomAnchor.current = null;
    const r = pg.getBoundingClientRect();
    el.scrollLeft += r.left + anchor.slide.x * PX_PER_PT * zoom - anchor.client.x;
    el.scrollTop += r.top + anchor.slide.y * PX_PER_PT * zoom - anchor.client.y;
  }, [zoom]);

  const toSlide = useCallback(
    (clientX: number, clientY: number): Point => {
      const r = page.current!.getBoundingClientRect();
      return { x: (clientX - r.left) / (PX_PER_PT * zoom), y: (clientY - r.top) / (PX_PER_PT * zoom) };
    },
    [zoom],
  );

  /** `p`, or the nearest key point of an object or the slide within reach (for the measure tool). */
  const snapToKeyPoint = (p: Point): Point => {
    const reach = (1.5 * SNAP_PX) / (PX_PER_PT * zoom);
    const { width: w, height: h } = size;
    const candidates = [
      ...[0, w / 2, w].flatMap((x) => [0, h / 2, h].map((y) => ({ x, y }))),
      ...[...inherited, ...objects].filter((o) => !o.hidden).flatMap(keyPoints),
    ];
    let best = p;
    let bestDistance = reach;
    for (const q of candidates) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestDistance) {
        best = q;
        bestDistance = d;
      }
    }
    return best;
  };

  /** The object under a client point and its nearest anchor, for a connector end (not `except`). */
  const attachUnder = (clientX: number, clientY: number, p: Point, except?: string): Attachment | null => {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      if (el.closest('.draw-preview, .selection-overlay')) continue;
      const id = topLevelHit(el);
      if (!id || id === except) continue;
      const o = objects.find((x) => x.id === id);
      if (!o || o.type === 'connector' || o.type === 'line') continue;
      return nearestAnchor(o, p);
    }
    return null;
  };

  /**
   * End the freeform or pen path being placed: keep it if it has two points (closed: three, or two
   * joined by a curve).
   */
  const finishFreeform = (closed: boolean, points = freeform?.points ?? []) => {
    const pts = dedupePoints(points);
    setFreeform(null);
    setPreview(null);
    const pen = tool === 'pen';
    setTool(null);
    const curved = pts.some((q) => q.in || q.out);
    if (!slide || pts.length < (closed && !curved ? 3 : 2)) return;
    const r = dispatch<{ id: string }>('object.add', { slide: slide.id, object: freeformObject(pts, closed, theme) }, { label: pen ? 'Draw with pen' : 'Draw freeform' });
    if (r) select([r.id]);
  };

  // Enter or Escape ends a freeform path; leaving the tool drops it.
  useEffect(() => {
    if (!freeform) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      finishFreeform(false);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  useEffect(() => {
    if (tool !== 'freeform' && tool !== 'pen') setFreeform(null);
  }, [tool]);

  // Ctrl+wheel zooms; plain wheel scrolls. Needs a non-passive listener to prevent page zoom.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { zoom: z } = useEditor.getState();
      const next = Math.min(8, Math.max(0.1, z * Math.exp(-e.deltaY * 0.0015)));
      zoomAnchor.current = { slide: toSlide(e.clientX, e.clientY), client: { x: e.clientX, y: e.clientY } };
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [toSlide]);

  // Hold Space to pan with the left button.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Not while a text editor is starting up: the space is part of the typing.
      if (e.code === 'Space' && useEditor.getState().editingId === null && !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) {
        setSpaceDown(true);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const begin = (g: Gesture, e: ReactPointerEvent) => {
    gesture.current = g;
    viewport.current!.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = viewport.current!;
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      begin({ kind: 'pan', x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }, e);
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || !slide) return;
    const target = e.target as Element;
    // Clicks inside the text being edited (or its equation popover) belong to the editor.
    if (editingId && target.closest('.ProseMirror, .math-popover')) return;
    // A press elsewhere in the cell being edited (its padding, the space above centered text) puts
    // the caret at the nearest text.
    const editor = editingId ? activeEditor() : null;
    if (editor && target.closest('.cd-table td')?.contains(editor.view.dom)) {
      e.preventDefault();
      placeCaret(editor, e.clientX, e.clientY);
      return;
    }
    // Editing a path's points: its vertex handles and its own outline keep the mode.
    const editingType = editingId !== null ? objects.find((o) => o.id === editingId)?.type : undefined;
    const editingPath = (editingType === 'path' && editPoints) || editingType === 'image';
    const onVertex = editingPath && target.closest('[data-handle^="v:"], [data-handle^="c:"], [data-handle^="r:"], [data-handle^="crop:"]') !== null;
    if (editingPath && !onVertex && topLevelHit(target) === editingId) {
      e.preventDefault();
      useEditor.setState({ pathVertex: null });
      return;
    }
    if (editingId && !onVertex) stopEditing();
    // A press on the canvas starts a gesture, never a text selection (in the slide or elsewhere).
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    el.focus();
    const p = toSlide(e.clientX, e.clientY);

    if (tool) {
      if (tool === 'measure') {
        const a = snapToKeyPoint(p);
        setMeasure({ kind: 'distance', a, b: a });
        begin({ kind: 'measure', start: a, client: { x: e.clientX, y: e.clientY } }, e);
        return;
      }
      if (tool === 'pen') {
        // Click: a corner point. Drag: a smooth point whose handles follow the pointer. On the first
        // point: close the path (a drag there shapes the closing curve).
        const pts = freeform?.points ?? [];
        const first = pts[0];
        const closing = !!first && pts.length >= 2 && Math.hypot(p.x - first.x, p.y - first.y) * PX_PER_PT * zoom < CLOSE_PX;
        const last = pts[pts.length - 1];
        const at = !closing && last && e.shiftKey ? constrain45(last, p) : p;
        const next = closing ? pts : [...pts, { x: at.x, y: at.y }];
        setFreeform({ points: next, hover: at });
        begin({ kind: 'pen', index: closing ? 0 : next.length - 1, closing, start: closing ? first : at, moved: false }, e);
        return;
      }
      if (tool === 'freeform') {
        const pts = freeform?.points ?? [];
        const first = pts[0];
        // A click on the first point closes the shape; otherwise each click adds a vertex.
        if (first && pts.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) * PX_PER_PT * zoom < CLOSE_PX) finishFreeform(true);
        else setFreeform({ points: [...pts, p], hover: p });
        return;
      }
      const from = tool === 'connector' || tool === 'elbow' ? attachUnder(e.clientX, e.clientY, p) : null;
      begin({ kind: 'draw', tool, start: from?.point ?? p, current: p, moved: false, trail: [p], from, to: null }, e);
      return;
    }

    const handle = (e.target as Element).closest<SVGElement>('[data-handle]')?.dataset['handle'];
    if (handle && selected) {
      const key = nextKey();
      if (handle === 'rotate' && (selected.kind === 'box' || selected.kind === 'bounds')) {
        const box = selected.kind === 'box' ? objectFrame(selected.object) : selected.box;
        const center = boxCenter(box);
        const single = selected.kind === 'box' ? selected.object : null;
        begin({ kind: 'rotate', center, startAngle: angleDeg(center, p), single, applied: 0, key }, e);
      } else if (handle === 'radius' && selected.kind === 'box' && selected.object.type === 'rect') {
        begin({ kind: 'radius', object: selected.object, key }, e);
      } else if (handle.startsWith('adjust:') && selected.kind === 'box' && selected.object.type === 'shape') {
        begin({ kind: 'adjust', object: selected.object, handle: handle.slice(7) as ShapeHandleId, key }, e);
      } else if (handle.startsWith('oval:') && selected.kind === 'box' && selected.object.type === 'ellipse') {
        begin({ kind: 'oval', object: selected.object, handle: handle.slice(5) as EllipseHandleId, key }, e);
      } else if (handle.startsWith('col:') && selected.kind === 'box' && selected.object.type === 'table') {
        const t = selected.object;
        begin({ kind: 'column', table: t, index: Number(handle.slice(4)), start: rotatePoint(p, boxCenter(t), -t.rotation), key }, e);
      } else if (handle.startsWith('row:') && selected.kind === 'box' && selected.object.type === 'table') {
        const t = selected.object;
        begin({ kind: 'row', table: t, index: Number(handle.slice(4)), start: rotatePoint(p, boxCenter(t), -t.rotation), key }, e);
      } else if ((handle === 'end1' || handle === 'end2') && selected.kind === 'line') {
        begin({ kind: 'endpoint', line: selected.object, end: handle === 'end1' ? 1 : 2, key }, e);
      } else if (handle.startsWith('c:') && selected.kind === 'points') {
        const [, index, which] = handle.split(':');
        useEditor.setState({ pathVertex: Number(index) });
        begin({ kind: 'control', path: selected.object, index: Number(index), which: which === 'in' ? 'in' : 'out', key }, e);
      } else if (handle.startsWith('r:') && selected.kind === 'points') {
        const index = Number(handle.slice(2));
        useEditor.setState({ pathVertex: index });
        begin({ kind: 'round', path: selected.object, index, key }, e);
      } else if (handle.startsWith('v:') && selected.kind === 'points') {
        const index = Number(handle.slice(2));
        useEditor.setState({ pathVertex: index });
        begin({ kind: 'vertex', path: selected.object, index, key, moved: false }, e);
      } else if (handle.startsWith('crop:') && selected.kind === 'crop') {
        const [u, v] = handle.slice(5).split(',').map(Number) as [number, number];
        begin({ kind: 'crop', image: selected.object, u, v, key }, e);
      } else if ((handle === 'c0' || handle === 'c1') && selected.kind === 'connector') {
        begin({ kind: 'cend', connector: selected.object, end: handle === 'c0' ? 0 : 1, key, to: null }, e);
      } else if (selected.kind === 'box' || selected.kind === 'bounds') {
        const [u, v] = handle.split(',').map(Number) as [number, number];
        const start = selected.kind === 'box' ? objectFrame(selected.object) : selected.box;
        begin({ kind: 'resize', u, v, start, single: selected.kind === 'box', applied: start, key }, e);
      }
      return;
    }

    // A ruler guide: drag it.
    const guideHit = target.closest<SVGElement>('[data-guide]')?.dataset['guide'];
    if (guideHit) {
      const [axis, i] = guideHit.split(':') as ['x' | 'y', string];
      const index = Number(i);
      begin({ kind: 'guide', axis, index, key: nextKey(), at: deck.guides?.[axis][index] ?? 0 }, e);
      return;
    }

    // A master's empty placeholder: click to fill it in on this slide (PowerPoint's "Click to add title").
    const placeholder = inheritedPlaceholderHit(target, inherited);
    if (placeholder && !e.shiftKey && !e.ctrlKey) {
      const r = dispatch<{ id: string }>('slide.fillPlaceholder', { slide: slide.id, id: placeholder });
      if (r) {
        startFillingPlaceholder(r.id, placeholder, { x: e.clientX, y: e.clientY });
        expectTyping(r.id);
      }
      return;
    }
    const additive = e.shiftKey || e.ctrlKey;
    const hit = unlockedHit(e.clientX, e.clientY, e.target as Element, objects);
    // Table cells (decision 0013): the first click selects the table and puts the cell cursor on the
    // cell; clicking a cell of the selected table types in it; Shift+click makes a range.
    const td = target.closest<HTMLElement>('.cd-table td[data-row]');
    let cellEdit: string | null = null;
    if (hit && td && objects.find((o) => o.id === hit)?.type === 'table') {
      const row = Number(td.dataset['row']);
      const col = Number(td.dataset['col']);
      const already = selection.length === 1 && selection[0] === hit;
      if (already && e.shiftKey) {
        selectCell(row, col, true);
        return;
      }
      if (!additive) {
        if (!already) select([hit]);
        selectCell(row, col);
        if (already) cellEdit = hit;
        const client = { x: e.clientX, y: e.clientY };
        begin({ kind: 'move', start: p, applied: { x: 0, y: 0 }, key: nextKey(), moved: false, press: null, edit: cellEdit, client, base: null }, e);
        return;
      }
    }
    if (hit) {
      let press: string | null = null;
      let edit: string | null = null;
      if (e.ctrlKey && !e.shiftKey) {
        // Ctrl (M25): a click toggles the object; a drag moves a copy of the selection (PowerPoint).
        if (!selection.includes(hit)) select([...selection, hit]);
        const client = { x: e.clientX, y: e.clientY };
        begin({ kind: 'move', start: p, applied: { x: 0, y: 0 }, key: nextKey(), moved: false, press: null, edit: null, client, base: null, copy: true, toggleOff: selection.includes(hit) ? hit : null }, e);
        return;
      }
      if (additive) {
        select(selection.includes(hit) ? selection.filter((id) => id !== hit) : [...selection, hit]);
        if (selection.includes(hit)) return; // toggled off: nothing to drag
      } else if (!selection.includes(hit)) select([hit]);
      else if (selection.length === 1 && objects.find((o) => o.id === hit)?.type === 'text') edit = hit; // click again to type
      else if (selection.length === 1 && target.closest('[data-text-of]')) edit = hit; // a shape's text: click again to type
      else press = hit; // clicking one of several selected objects selects just it, unless it drags
      const client = { x: e.clientX, y: e.clientY };
      begin({ kind: 'move', start: p, applied: { x: 0, y: 0 }, key: nextKey(), moved: false, press, edit, client, base: null }, e);
      return;
    }
    begin({ kind: 'marquee', start: p, additive, base: additive ? selection : [], moved: false }, e);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g && freeform && slide) {
      const hover = toSlide(e.clientX, e.clientY);
      setFreeform({ ...freeform, hover });
      setPreview(previewPath(freeformObject([...freeform.points, hover], false, theme)));
      return;
    }
    if (!g || !slide) return;
    if (g.kind === 'pan') {
      viewport.current!.scrollLeft = g.left - (e.clientX - g.x);
      viewport.current!.scrollTop = g.top - (e.clientY - g.y);
      return;
    }
    const p = toSlide(e.clientX, e.clientY);
    // Locked objects never move with a drag (decision 0016).
    const sel = useEditor.getState().selection.filter((id) => !objects.find((o) => o.id === id)?.locked);
    const slideId = slide.id;
    const slop = (a: Point) => Math.hypot(p.x - a.x, p.y - a.y) * PX_PER_PT * zoom < CLICK_SLOP;
    const tol = SNAP_PX / (PX_PER_PT * zoom);
    const snapping = !e.altKey;

    switch (g.kind) {
      case 'measure': {
        // Shift: steps of 45°. Otherwise the end snaps to the key points of objects (Alt: off).
        const b = e.shiftKey ? constrain45(g.start, p) : snapping ? snapToKeyPoint(p) : p;
        if (Math.hypot(e.clientX - g.client.x, e.clientY - g.client.y) < 3) return; // a click, so far
        setMeasure({ kind: 'distance', a: g.start, b });
        return;
      }
      case 'move': {
        if (!g.moved && slop(g.start)) return;
        if (!g.moved && g.copy && sel.length) {
          // Ctrl+drag: copy the selection in place and drag the copies (one undo step with the move).
          g.base = unionBounds(objects.filter((o) => sel.includes(o.id)).map(objectBounds));
          const r = dispatch<{ ids: string[] }>('object.duplicate', { slide: slideId, ids: sel }, { coalesceKey: g.key, label: 'Copy by dragging' });
          if (r) {
            select(r.ids);
            sel.splice(0, sel.length, ...r.ids);
          }
        }
        g.moved = true;
        let dx = p.x - g.start.x;
        let dy = p.y - g.start.y;
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        // Smart guides: line the moving bounds up with other objects and the slide (Alt: off).
        g.base ??= unionBounds(objects.filter((o) => sel.includes(o.id)).map(objectBounds));
        if (snapping && objects.some((o) => sel.includes(o.id))) {
          const b = g.base;
          const targets = snapTargets([...inherited, ...objects], sel, size, deck);
          const sx = snapAxis('x', [b.minX + dx, (b.minX + b.maxX) / 2 + dx, b.maxX + dx], targets.x, e.shiftKey && dx === 0 ? -1 : tol, [b.minY + dy, b.maxY + dy]);
          dx += sx.shift;
          const sy = snapAxis('y', [b.minY + dy, (b.minY + b.maxY) / 2 + dy, b.maxY + dy], targets.y, e.shiftKey && dy === 0 ? -1 : tol, [b.minX + dx, b.maxX + dx]);
          dy += sy.shift;
          setGuides([...sx.guides, ...sy.guides]);
        } else setGuides([]);
        const step = { x: dx - g.applied.x, y: dy - g.applied.y };
        if (step.x || step.y) {
          dispatch('object.move', { slide: slideId, ids: sel, dx: step.x, dy: step.y }, { coalesceKey: g.key });
          g.applied = { x: dx, y: dy };
        }
        return;
      }
      case 'resize': {
        const b0 = g.start;
        const c0 = boxCenter(b0);
        const local = rotatePoint(p, c0, -(b0.rotation ?? 0));
        const fromCenter = e.ctrlKey || e.altKey; // Ctrl (M25); Alt, which Linux desktops often take, still works
        // Smart guides for the moving edges of an unrotated box (Alt resizes from the centre, unsnapped).
        if (!fromCenter && !(b0.rotation ?? 0)) {
          const targets = snapTargets([...inherited, ...objects], sel, size, deck);
          const found: Guide[] = [];
          if (g.u !== 0.5) {
            const s = snapAxis('x', [local.x], targets.x, tol, [b0.y, b0.y + b0.height]);
            local.x += s.shift;
            found.push(...s.guides);
          }
          if (g.v !== 0.5 && !(e.shiftKey && g.u !== 0.5)) {
            const s = snapAxis('y', [local.y], targets.y, tol, [b0.x, b0.x + b0.width]);
            local.y += s.shift;
            found.push(...s.guides);
          }
          setGuides(found);
        } else setGuides([]);
        const extent = (h: number, lo: number, len: number, q: number, c: number): number => {
          if (h === 0.5) return len;
          if (fromCenter) return 2 * Math.abs(q - c);
          return h === 0 ? lo + len - q : q - lo;
        };
        let w = extent(g.u, b0.x, b0.width, local.x, c0.x);
        let h = extent(g.v, b0.y, b0.height, local.y, c0.y);
        // A regular polygon or star keeps its natural proportions on every handle (M24).
        const singleObject = g.single ? [...walkObjects(objects)].find((o) => o.id === sel[0]) : undefined;
        const aspect = singleObject ? keptAspect(singleObject) : null;
        if (aspect) {
          if (g.u === 0.5) w = h * aspect;
          else if (g.v === 0.5) h = w / aspect;
          else {
            w = Math.max(w, h * aspect);
            h = w / aspect;
          }
        } else if (e.shiftKey && g.u !== 0.5 && g.v !== 0.5 && b0.width > 0 && b0.height > 0) {
          const s = Math.max(w / b0.width, h / b0.height);
          w = b0.width * s;
          h = b0.height * s;
        }
        w = Math.max(w, MIN_SIZE);
        h = Math.max(h, MIN_SIZE);
        const ref = fromCenter ? CENTER : { u: 1 - g.u, v: 1 - g.v };
        const next = resizeAbout(b0, ref, g.u === 0.5 && !aspect ? b0.width : w, g.v === 0.5 && !aspect ? b0.height : h);
        if (g.single) {
          dispatch(
            'object.setFrame',
            { slide: slideId, id: sel[0], x: next.x, y: next.y, width: next.width, height: next.height },
            { coalesceKey: g.key },
          );
        } else {
          const from = { x: g.applied.x, y: g.applied.y, width: g.applied.width, height: g.applied.height };
          const to = { x: next.x, y: next.y, width: next.width, height: next.height };
          dispatch('object.scale', { slide: slideId, ids: sel, from, to }, { coalesceKey: g.key });
          g.applied = next;
        }
        return;
      }
      case 'rotate': {
        let delta = angleDeg(g.center, p) - g.startAngle;
        if (g.single) {
          let total = g.single.rotation + delta;
          if (e.shiftKey) total = Math.round(total / 15) * 15;
          dispatch('object.setFrame', { slide: slideId, id: g.single.id, rotation: normalizeAngle(total) }, { coalesceKey: g.key });
        } else {
          if (e.shiftKey) delta = Math.round(delta / 15) * 15;
          const step = delta - g.applied;
          if (step) {
            dispatch('object.rotate', { slide: slideId, ids: sel, angle: step, about: g.center }, { coalesceKey: g.key });
            g.applied = delta;
          }
        }
        return;
      }
      case 'radius': {
        const o = g.object;
        const local = rotatePoint(p, boxCenter(o), -o.rotation);
        const r = Math.min(Math.max(local.x - o.x, 0), Math.min(o.width, o.height) / 2);
        dispatch('object.update', { slide: slideId, id: o.id, props: { cornerRadius: Math.round(r * 100) / 100 } }, { coalesceKey: g.key });
        return;
      }
      case 'oval': {
        // Within about two snap distances of the center (or of the other end), a ring or slice snaps shut.
        const props = dragEllipseHandle(g.object, g.handle, p, e.shiftKey, (2 * SNAP_PX) / (PX_PER_PT * zoom));
        dispatch('object.update', { slide: slideId, id: g.object.id, props }, { coalesceKey: g.key, label: g.handle === 'hole' ? 'Ring' : 'Slice' });
        return;
      }
      case 'adjust': {
        const props = adjustShape(g.object, g.handle, p);
        if (Object.keys(props).length) dispatch('object.update', { slide: slideId, id: g.object.id, props }, { coalesceKey: g.key, label: 'Adjust shape' });
        return;
      }
      case 'column': {
        // Width moves from one column to its neighbour; the table keeps its size.
        const t = g.table;
        const local = rotatePoint(p, boxCenter(t), -t.rotation);
        const a = t.columns[g.index]!.width;
        const b = t.columns[g.index + 1]!.width;
        const wa = Math.min(Math.max(a + local.x - g.start.x, MIN_COLUMN), a + b - MIN_COLUMN);
        const round = (w: number) => Math.round(w * 100) / 100;
        dispatch('table.setColumns', { slide: slideId, id: t.id, columns: [g.index], width: round(wa) }, { coalesceKey: g.key, label: 'Column Width' });
        dispatch('table.setColumns', { slide: slideId, id: t.id, columns: [g.index + 1], width: round(a + b - round(wa)) }, { coalesceKey: g.key, label: 'Column Width' });
        return;
      }
      case 'row': {
        // The row's least height; the rows below move down with it.
        const t = g.table;
        const local = rotatePoint(p, boxCenter(t), -t.rotation);
        const h = Math.max(t.rows[g.index]!.height + local.y - g.start.y, MIN_ROW);
        dispatch('table.setRows', { slide: slideId, id: t.id, rows: [g.index], height: Math.round(h * 100) / 100 }, { coalesceKey: g.key, label: 'Row Height' });
        return;
      }
      case 'endpoint': {
        const other = g.end === 1 ? { x: g.line.x2, y: g.line.y2 } : { x: g.line.x1, y: g.line.y1 };
        const q = e.shiftKey ? snap45(other, p) : p;
        const props = g.end === 1 ? { x1: q.x, y1: q.y } : { x2: q.x, y2: q.y };
        dispatch('object.update', { slide: slideId, id: g.line.id, props }, { coalesceKey: g.key });
        return;
      }
      case 'draw': {
        if (g.tool === 'scribble') g.trail.push(p);
        if (!g.moved && slop(g.start)) return;
        g.moved = true;
        g.current = p;
        if (PATH_TOOLS.includes(g.tool)) {
          if (g.tool === 'connector' || g.tool === 'elbow') g.to = attachUnder(e.clientX, e.clientY, p, g.from?.object);
          const raw = pathToolObject(g.tool as PathTool, g.start, p, true, e.shiftKey, theme, { trail: g.trail, sides: useEditor.getState().polygonSides, points: useEditor.getState().starPoints, from: g.from, to: g.to });
          const o = raw ? previewPath(raw) : null;
          setPreview(o?.type === 'connector' ? { ...o, points: connectorRoute(o, objects) } : o);
          return;
        }
        setPreview(previewObject(drawnObject(g.tool, g.start, p, true, e.shiftKey, theme), theme));
        return;
      }
      case 'vertex': {
        if (!g.moved && slop(g.path.points[g.index]!)) return;
        g.moved = true;
        const points = movePathPoint(g.path.points, g.index, p);
        dispatch('path.setPoints', { slide: slideId, id: g.path.id, points }, { coalesceKey: g.key, label: 'Move point' });
        return;
      }
      case 'control': {
        // The opposite handle turns with this one (a smooth point) unless Alt is held.
        const points = movePathControl(g.path.points, g.index, g.which, p, !e.altKey);
        dispatch('path.setPoints', { slide: slideId, id: g.path.id, points }, { coalesceKey: g.key, label: 'Move curve handle' });
        return;
      }
      case 'round': {
        const r = cornerRadiusAt(g.path.points, g.index, g.path.closed, ROUND_OFFSET_PX / (PX_PER_PT * zoom), p);
        if (r !== null) dispatch('path.setCorners', { slide: slideId, id: g.path.id, radius: r, indices: [g.index] }, { coalesceKey: g.key, label: 'Round corner' });
        return;
      }
      case 'pen': {
        if (!g.moved && slop(g.start)) return;
        g.moved = true;
        if (!freeform) return;
        const q = freeform.points[g.index]!;
        const handles = { in: { x: 2 * q.x - p.x, y: 2 * q.y - p.y }, out: { x: p.x, y: p.y } };
        const points = freeform.points.map((x, i) => (i === g.index ? { ...x, ...handles } : x));
        setFreeform({ points, hover: p });
        setPreview(previewPath(freeformObject(points, g.closing, theme)));
        return;
      }
      case 'guide': {
        let at = g.axis === 'x' ? p.x : p.y;
        // Shift: whole grid steps.
        const spacing = deck.grid?.spacing ?? 36;
        if (e.shiftKey) at = Math.round(at / spacing) * spacing;
        g.at = at;
        const list = [...(deck.guides?.[g.axis] ?? [])];
        list[g.index] = Math.round(at * 100) / 100;
        dispatch('deck.setGuides', { [g.axis]: list }, { coalesceKey: g.key, label: 'Move guide' });
        return;
      }
      case 'crop': {
        const crop = cropFromHandle(g.image, g.u, g.v, p);
        dispatch('image.crop', { slide: slideId, id: g.image.id, crop }, { coalesceKey: g.key, label: 'Crop picture' });
        return;
      }
      case 'cend': {
        g.to = attachUnder(e.clientX, e.clientY, p, g.connector.id);
        const end = g.to?.point ?? p;
        const points = g.end === 0 ? [end, ...g.connector.points.slice(1)] : [...g.connector.points.slice(0, -1), end];
        // Loose while dragged; attached when dropped on an object.
        const props = g.end === 0 ? { points, from: undefined } : { points, to: undefined };
        dispatch('object.update', { slide: slideId, id: g.connector.id, props }, { coalesceKey: g.key, label: 'Move connector' });
        return;
      }
      case 'marquee': {
        if (!g.moved && slop(g.start)) return;
        g.moved = true;
        setMarquee({ a: g.start, b: p });
        const box = boundsFromPoints(g.start, p);
        const inside = objects.filter((o) => !o.locked && !o.hidden && boundsContain(box, objectBounds(o))).map((o) => o.id);
        select([...new Set([...g.base, ...inside])]);
        return;
      }
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    viewport.current?.releasePointerCapture(e.pointerId);
    setMarquee(null);
    setPreview(null);
    setGuides([]);
    if (!g || !slide) return;
    if (g.kind === 'pen') {
      if (g.closing) finishFreeform(true);
      return;
    }
    if (g.kind === 'measure' && Math.hypot(e.clientX - g.client.x, e.clientY - g.client.y) < 3) {
      // A click: measure the shape, line or curve under it.
      const lookup = new Map([...walkObjects(inherited), ...walkObjects(objects)].map((o) => [o.id, o] as const));
      const o = measurableAt(e.clientX, e.clientY, lookup);
      const m = o ? measureObject(o) : null;
      setMeasure(o && m ? { kind: 'object', id: o.id, m, outline: measureOutline(o), at: g.start } : null);
      return;
    }
    if (g.kind === 'marquee' && !g.moved && !g.additive) select([]);
    if (g.kind === 'move' && !g.moved && g.press) select([g.press]);
    if (g.kind === 'move' && !g.moved && g.toggleOff) {
      const off = g.toggleOff;
      select(useEditor.getState().selection.filter((id) => id !== off));
    }
    if (g.kind === 'move' && !g.moved && g.edit) startEditing(g.edit, g.client);
    if (g.kind === 'guide') {
      // Dropped off the slide: the guide goes.
      const limit = g.axis === 'x' ? size.width : size.height;
      if (g.at < 0 || g.at > limit) {
        const list = (deck.guides?.[g.axis] ?? []).filter((_, i) => i !== g.index);
        dispatch('deck.setGuides', { [g.axis]: list }, { coalesceKey: g.key, label: 'Remove guide' });
      }
    }
    if (g.kind === 'cend' && g.to) {
      const props = g.end === 0 ? { from: { object: g.to.object, anchor: g.to.anchor } } : { to: { object: g.to.object, anchor: g.to.anchor } };
      dispatch('object.update', { slide: slide.id, id: g.connector.id, props }, { coalesceKey: g.key, label: 'Move connector' });
    }
    if (g.kind === 'draw' && PATH_TOOLS.includes(g.tool)) {
      const object = pathToolObject(g.tool as PathTool, g.start, g.current, g.moved, e.shiftKey, theme, { trail: g.trail, sides: useEditor.getState().polygonSides, points: useEditor.getState().starPoints, from: g.from, to: g.to });
      setTool(null);
      const r = object ? dispatch<{ id: string }>('object.add', { slide: slide.id, object }) : undefined;
      if (r) select([r.id]);
      return;
    }
    if (g.kind === 'draw') {
      const object = drawnObject(g.tool, g.start, g.current, g.moved, e.shiftKey, theme);
      const r = dispatch<{ id: string }>('object.add', { slide: slide.id, object });
      setTool(null);
      if (r && g.tool === 'text') startEditing(r.id, null, true);
      else if (r) select([r.id]);
    }
  };

  /**
   * The right-click menu (decision 0041): for the object under the pointer (selected first, unless it
   * is already part of the selection), for an object inherited from the parent slide, or for the
   * slide. In text being edited, the window's own text menu shows instead (spelling included).
   */
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (target.closest('.ProseMirror, .math-popover, input, textarea, [contenteditable="true"]')) return;
    e.preventDefault();
    if (!slide || tool || target.closest('.isolation-bar')) return;
    if (editingId) stopEditing();
    const at = { x: e.clientX, y: e.clientY };
    const hit = unlockedHit(e.clientX, e.clientY, target, objects);
    if (hit) {
      if (!selection.includes(hit)) select([hit]);
      openObjectMenu({ ...at, kind: 'objects' });
      return;
    }
    let inherited: string | undefined;
    for (let el = target.closest<HTMLElement>('.cd-inherited .cd-object'); el; el = el.parentElement?.closest<HTMLElement>('.cd-inherited .cd-object') ?? null) {
      inherited = el.dataset['objectId'];
    }
    if (inherited) {
      openObjectMenu({ ...at, kind: 'inherited', inheritedId: inherited });
      return;
    }
    select([]);
    openObjectMenu({ ...at, kind: 'slide' });
  };

  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (tool === 'freeform' || tool === 'pen') {
      finishFreeform(false);
      return;
    }
    if (tool || !slide) return;
    // The canvas captures the pointer while pressed, so the event's target is the canvas itself:
    // hit-test by position.
    const target = document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element);
    if (target.closest('.ProseMirror, .math-popover')) return;
    const hit = unlockedHit(e.clientX, e.clientY, target, objects);
    const o = hit ? objects.find((x) => x.id === hit) : undefined;
    // Double-click a text box or a shape (a rectangle, oval or closed path) to type in it, or a
    // table cell. A path whose points are being edited keeps that mode.
    const pointsOf = o?.type === 'path' && editingId === o.id && editPoints;
    // A group: edit the objects inside it (isolation); outside the isolated group: finish.
    if (o?.type === 'group') {
      isolateGroup(o.id);
      return;
    }
    if (!o && isolated) {
      leaveIsolation();
      return;
    }
    if (o && canHoldText(o) && !pointsOf) startEditing(o.id, { x: e.clientX, y: e.clientY });
    if (o?.type === 'code') startEditing(o.id);
    // A picture: crop it with the handles (double-click again, Enter or Escape to finish).
    if (o?.type === 'image') {
      if (editingId === o.id) stopEditing();
      else startEditing(o.id);
    }
    // An open path: edit its points (closed ones use Edit points in the panel); double-click the
    // outline while editing to add a point there.
    if (o?.type === 'path' && (pointsOf || !canHoldText(o))) {
      if (pointsOf) {
        const p = toSlide(e.clientX, e.clientY);
        const added = insertPathPoint(o.points, o.closed, p);
        if (added) {
          dispatch('path.setPoints', { slide: slide.id, id: o.id, points: added.points }, { label: 'Add point' });
          useEditor.setState({ pathVertex: added.index });
        }
      } else startEditingPoints(o.id);
    }
    const td = target.closest<HTMLElement>('.cd-table td[data-row]');
    if (o?.type === 'table' && td) {
      select([o.id]);
      editCell(Number(td.dataset['row']), Number(td.dataset['col']), { x: e.clientX, y: e.clientY });
    }
    // A LaTeX box is edited in the format panel: put the caret in its source.
    if (o?.type === 'latex') {
      select([o.id]);
      focusLatexSource(o.id);
    }
  };

  // Auto-height text boxes take the height of their text; keep the stored height (used by the
  // handles, alignment and the file) in step, folded into the change that caused it.
  useEffect(() => {
    const pg = page.current;
    if (!pg || !slide) return;
    const slideId = slide.id;
    const measure = () => {
      const current = useEditor.getState().deck.slides.find((s) => s.id === slideId);
      if (!current) return;
      const k = PX_PER_PT * useEditor.getState().zoom;
      for (const o of current.objects) {
        if (o.type !== 'text' || !o.autoHeight) continue;
        const el = pg.querySelector<HTMLElement>(`.cd-slide > .cd-textbox[data-object-id="${CSS.escape(o.id)}"]`);
        if (!el) continue;
        const h = o.rotation === 0 ? el.getBoundingClientRect().height / k : el.offsetHeight / PX_PER_PT;
        // Half a point of slack: font rasterization differs a little between machines, and a deck
        // should not be rewritten just because it was opened elsewhere.
        if (h > 0 && Math.abs(h - o.height) > 0.5) {
          dispatch('object.update', { slide: slideId, id: o.id, props: { height: Math.round(h * 1000) / 1000 } }, { amend: true });
        }
      }
      // Fitted text: keep the stored scale in step with the text and the box.
      for (const o of walkObjects(current.objects)) {
        const f = textFields(o);
        if (!f?.autofit || f.autoHeight) continue;
        const id = CSS.escape(o.id);
        const el = pg.querySelector<HTMLElement>(o.type === 'text' ? `.cd-textbox[data-object-id="${id}"] > .cd-text` : `.cd-shape-text[data-text-of="${id}"] > .cd-text`);
        if (!el || el.closest('.cd-inherited')) continue;
        const s = fitScale(el, f);
        if (s === textScale(f)) continue;
        const props = o.type === 'text' ? { fontScale: s } : 'text' in o && o.text ? { text: { ...o.text, fontScale: s } } : null;
        if (props) dispatch('object.update', { slide: slideId, id: o.id, props }, { amend: true });
      }
      // Table rows grow to fit their text (row heights are minimums); keep the stored heights in step.
      for (const o of current.objects) {
        if (o.type !== 'table') continue;
        const el = pg.querySelector<HTMLElement>(`.cd-slide > .cd-table[data-object-id="${CSS.escape(o.id)}"]`);
        const trs = el ? [...el.querySelectorAll<HTMLElement>(':scope > table > tbody > tr')] : [];
        if (trs.length !== o.rows.length) continue;
        const heights = trs.map((tr) => (o.rotation === 0 ? tr.getBoundingClientRect().height / k : tr.offsetHeight / PX_PER_PT));
        if (!heights.some((h, i) => h - o.rows[i]!.height > 0.5)) continue;
        const rows = o.rows.map((r, i) => ({ ...r, height: Math.max(r.height, Math.round(heights[i]! * 1000) / 1000) }));
        const height = rows.reduce((s, r) => s + r.height, 0);
        dispatch('object.update', { slide: slideId, id: o.id, props: { rows, height } }, { amend: true });
      }
    };
    const observer = new ResizeObserver(measure);
    for (const el of pg.querySelectorAll('.cd-slide > .cd-textbox, .cd-slide > .cd-table')) observer.observe(el);
    // Fitted text also changes size when its content does (an equation or a font arriving late).
    for (const el of pg.querySelectorAll('.cd-text > *')) observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [slide, zoom]);

  const renderObject = (o: SlideObject) => {
    if (o.type === 'table' && slide) {
      // The cell cursor (selected table), the cell editor, and a live table's badge.
      const selectedHere = selection.length === 1 && selection[0] === o.id;
      const live = o.live ? liveTables[o.id] : undefined;
      const badge = o.live && !o.live.frozen ? liveTableBadge(live) : undefined;
      if (!selectedHere && !badge) return undefined;
      const r = selectedHere && cell ? cellRange() : null;
      const editing = o.id === editingId && cell;
      return (
        <TableView
          object={o}
          badge={badge}
          title={o.live ? [o.live.path, live?.message, live?.mtimeMs ? `Modified ${new Date(live.mtimeMs).toLocaleString()}` : ''].filter(Boolean).join('\n') : undefined}
          cellClass={(row, col) => (r && row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1 ? 'cd-cell-selected' : undefined)}
          renderCell={(row, col) =>
            editing && row === cell.row && col === cell.col ? (
              <CellEditor key={`${row}:${col}`} slideId={slide.id} table={o} row={row} col={col} onMove={moveCell} />
            ) : undefined
          }
        />
      );
    }
    if (o.id !== editingId || !slide) return undefined;
    if (o.type === 'code') return <CodeEditor slideId={slide.id} object={o} />;
    if (o.type === 'text') {
      return (
        <TextBoxFrame object={o}>
          <div className={`${textAreaClass(o)} editing`} style={textAreaStyle(o, theme, o.alert)}>
            <TextEditor slideId={slide.id} object={o} />
          </div>
        </TextBoxFrame>
      );
    }
    if ((o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path') && canHoldText(o) && !editPoints) {
      // A shape without text yet is edited with an empty text area in the default style.
      const fields = textFields(o) ?? { ...emptyShapeText(), autoHeight: false };
      return (
        <>
          <ShapeLayer object={o} size={size} />
          <ShapeTextFrame object={o}>
            <div className={`${textAreaClass(fields)} editing`} style={textAreaStyle(fields, theme, o.alert)}>
              <TextEditor slideId={slide.id} object={o} />
            </div>
          </ShapeTextFrame>
        </>
      );
    }
    return undefined;
  };

  // Drop picture files (live; Shift: copied into the deck), an image from a web page (downloaded
  // into the deck, decision 0018) or text (a new text box) on the slide.
  const onDragOver = (e: ReactDragEvent<HTMLElement>) => {
    const types = e.dataTransfer.types;
    if (!slide || !['Files', 'text/plain', 'text/uri-list', 'text/html'].some((t) => types.includes(t))) return;
    e.preventDefault();
    // Web pages offer copy (and often link) for a dragged image; files are linked unless Shift.
    e.dataTransfer.dropEffect = types.includes('Files') && !e.shiftKey ? 'link' : 'copy';
  };
  const onDrop = (e: ReactDragEvent<HTMLElement>) => {
    if (!slide || !page.current) return;
    e.preventDefault();
    const at = toSlide(e.clientX, e.clientY);
    const files = [...e.dataTransfer.files].map((f) => window.combodeck.pathForFile(f)).filter(Boolean);
    if (files.length) {
      void dropFiles(files, at, e.shiftKey);
      return;
    }
    const text = e.dataTransfer.getData('text/plain');
    const web = webImageUrl(e.dataTransfer);
    if (web) {
      void insertWebImage(web, at).then((ok) => {
        if (!ok && text) pasteTextBox(text, at);
      });
      return;
    }
    if (text) pasteTextBox(text, at);
  };

  const className = ['canvas', spaceDown ? 'panning' : '', tool ? 'drawing' : ''].filter(Boolean).join(' ');
  return (
    <main
      ref={viewport}
      className={className}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {trustBar && !reviewWarning ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <TrustBar />
        </div>
      ) : reviewWarning ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div role="alert" className={warningTone === 'ai' ? 'canvas-warning ai' : 'canvas-warning'} data-testid="review-warning">
            <span>{reviewWarning}</span>
            {warningAction && (
              <button
                type="button"
                title={warningAction.title}
                onClick={() => {
                  warningAction.run();
                  closeWarning();
                }}
              >
                {warningAction.label}
              </button>
            )}
            <button type="button" onClick={closeWarning}>
              Close
            </button>
          </div>
        </div>
      ) : placingComment ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div role="status" data-testid="tool-hint">
            <span>Click on the slide to place the comment, or drag a rectangle around the area it is about. Press Escape to cancel.</span>
          </div>
        </div>
      ) : tool && TOOL_HINTS[tool] ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div role="status" data-testid="tool-hint">
            <span>{TOOL_HINTS[tool]}</span>
          </div>
        </div>
      ) : isolated && view ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div role="status">
            <span>You are editing the objects inside a group. Double-click outside the group or press Escape to finish.</span>
            <button type="button" onClick={() => leaveIsolation()}>
              Done
            </button>
          </div>
        </div>
      ) : practiceBar ? (
        <div className="isolation-bar" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <div role="status" className="practice-bar" data-testid="practice-bar">
            <span>This is a practice copy. Use Save As to keep it.</span>
            <button type="button" title="Save this deck somewhere of your choosing" onClick={() => runAppCommand('file.saveAs')}>
              Save As
            </button>
            <button type="button" onClick={() => useHelp.setState({ barClosed: true })}>
              Close
            </button>
          </div>
        </div>
      ) : null}
      <div className="canvas-sizer" style={{ width: widthPx + 2 * PAD, height: heightPx + 2 * PAD, padding: PAD }}>
        {slide ? (
          <div
            ref={page}
            className="canvas-page"
            data-testid="slide-canvas"
            data-slide-id={slide.id}
            style={{ width: widthPx, height: heightPx }}
          >
            <div style={{ transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
              <SlideContent slide={shownSlide!} size={size} deck={deck} mode="edit" renderObject={renderObject} style={EDIT_OVERFLOW}>
                {preview && (
                  <div className="draw-preview" style={{ opacity: 0.6 }}>
                    <ObjectView object={preview} size={size} />
                  </div>
                )}
              </SlideContent>
            </div>
            <AidsOverlay deck={deck} zoom={zoom} width={widthPx} height={heightPx} />
            <HandlesOverlay
              objects={objects}
              selected={selected}
              selection={selection}
              marquee={marquee}
              guides={guides}
              zoom={zoom}
              width={widthPx}
              height={heightPx}
              pathVertex={pathVertex}
            />
            {measure?.kind === 'distance' && tool === 'measure' && <MeasureOverlay a={measure.a} b={measure.b} zoom={zoom} unit={deck.units} size={size} />}
            {measure?.kind === 'object' && tool === 'measure' && <ObjectMeasureOverlay view={measure} zoom={zoom} unit={deck.units} size={size} />}
            <CommentsOverlay deck={deck} slide={slide} zoom={zoom} width={widthPx} height={heightPx} />
          </div>
        ) : (
          <div className="canvas-empty">No slides. Use New Slide on the Home tab.</div>
        )}
      </div>
      <ObjectMenu />
    </main>
  );
}
