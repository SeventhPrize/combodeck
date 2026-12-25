/**
 * The slide canvas: one slide at the current zoom, with selection, move/resize/rotate handles and
 * drawing tools. Zoom is a single CSS `transform: scale()` on the slide (decision 0001); the
 * viewport owns scrolling and panning. Handles are drawn in screen pixels on top, so they keep
 * their size at any zoom.
 *
 * Every change goes through document commands; a drag is one undo step (coalesced commands).
 */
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
  isBoxObject,
  normalizeAngle,
  objectBounds,
  objectFrame,
  objectOutline,
  resizeAbout,
  rotatePoint,
  textFields,
  unionBounds,
  type Bounds,
  type Box,
  type BoxObject,
  type Line,
  type Point,
  type Rect,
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
import { dispatch, select, selectCell, setTool, setZoom, startEditing, startFillingPlaceholder, stopEditing, useEditor, type DrawTool } from '../editor/store.ts';
import { CellEditor, TextEditor } from '../text/TextEditor.tsx';
import { cellRange, editCell, moveCell } from '../editor/tableCommands.ts';
import { focusLatexSource } from '../latex/latexCommands.ts';
import { CodeEditor } from '../blocks/CodeEditor.tsx';
import { liveTableBadge, useLiveTables } from '../table/liveTables.ts';
import { dropFiles, pasteTextBox } from '../editor/clipboardCommands.ts';
import { expectTyping } from '../editor/appCommands.ts';

/** CSS px per point. */
const PX_PER_PT = 96 / 72;
/** Gap around the slide, in px. */
const PAD = 40;
/** A press that moves less than this (px) is a click, not a drag. */
const CLICK_SLOP = 3;
/** Handle square size and rotation-handle distance, in px. */
const HANDLE = 8;
const ROTATE_OFFSET = 24;
/** Smallest size a resize can reach, in points. */
const MIN_SIZE = 0.5;

const ACCENT = '#2b6f77';
/** Smart-guide colour and snapping distance (px). */
const GUIDE = '#e0249a';
const SNAP_PX = 6;
/** Corner-radius handle colour, and how far from the corner it sits when the radius is small (px). */
const RADIUS_HANDLE = '#f2c200';
const RADIUS_MIN_PX = 14;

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
  | { kind: 'bounds'; box: Box; objects: SlideObject[] };

function describeSelection(objects: readonly SlideObject[], selection: readonly string[]): Selected | null {
  const picked = objects.filter((o) => selection.includes(o.id));
  if (picked.length === 0) return null;
  const only = picked.length === 1 ? picked[0]! : undefined;
  if (only && isBoxObject(only)) return { kind: 'box', object: only };
  if (only?.type === 'line') return { kind: 'line', object: only };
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
    }
  | { kind: 'resize'; u: number; v: number; start: Box; single: boolean; applied: Box; key: string }
  | { kind: 'radius'; object: Rect; key: string }
  | { kind: 'rotate'; center: Point; startAngle: number; single: BoxObject | null; applied: number; key: string }
  | { kind: 'endpoint'; line: Line; end: 1 | 2; key: string }
  | { kind: 'draw'; tool: DrawTool; start: Point; current: Point; moved: boolean }
  | { kind: 'marquee'; start: Point; additive: boolean; base: string[]; moved: boolean }
  | { kind: 'pan'; x: number; y: number; left: number; top: number };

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
  const textOf = target.closest<HTMLElement>('[data-text-of]')?.dataset['textOf'];
  if (textOf) return textOf;
  let el = target.closest<HTMLElement>('.cd-object');
  let id: string | undefined;
  while (el) {
    id = el.dataset['objectId'];
    el = el.parentElement?.closest<HTMLElement>('.cd-object') ?? null;
  }
  return id;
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

function snapTargets(objects: readonly SlideObject[], exclude: readonly string[], size: { width: number; height: number }): SnapTargets {
  const t: SnapTargets = {
    x: [0, size.width / 2, size.width].map((at) => ({ at, span: [0, size.height] as [number, number] })),
    y: [0, size.height / 2, size.height].map((at) => ({ at, span: [0, size.width] as [number, number] })),
  };
  for (const o of objects) {
    if (exclude.includes(o.id)) continue;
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
  const common = { id: '__preview', opacity: 1 };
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
function HandlesOverlay({
  objects,
  selected,
  selection,
  marquee,
  guides,
  zoom,
  width,
  height,
}: {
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
  let frame: ReactElement | null = null;
  if (selected && selected.kind !== 'line') {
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
        {RESIZE_HANDLES.map(([u, v]) =>
          handle(at(u, v), `${u},${v}`, u === 0.5 ? 'ns-resize' : v === 0.5 ? 'ew-resize' : u === v ? 'nwse-resize' : 'nesw-resize'),
        )}
        {selected.kind === 'box' && selected.object.type === 'rect' && radiusHandle(selected.object)}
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
          o.type === 'line' ? (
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
          fill="rgba(43, 111, 119, 0.08)"
          stroke={ACCENT}
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      )}
    </svg>
  );
}

export function Canvas(): ReactElement {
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
  const [preview, setPreview] = useState<SlideObject | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);

  const widthPx = size.width * PX_PER_PT * zoom;
  const heightPx = size.height * PX_PER_PT * zoom;
  const objects = slide?.objects ?? [];
  const selected = describeSelection(objects, selection);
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
    if (editingId) stopEditing();
    // A press on the canvas starts a gesture, never a text selection (in the slide or elsewhere).
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    el.focus();
    const p = toSlide(e.clientX, e.clientY);

    if (tool) {
      begin({ kind: 'draw', tool, start: p, current: p, moved: false }, e);
      return;
    }

    const handle = (e.target as Element).closest<SVGElement>('[data-handle]')?.dataset['handle'];
    if (handle && selected) {
      const key = nextKey();
      if (handle === 'rotate' && selected.kind !== 'line') {
        const box = selected.kind === 'box' ? objectFrame(selected.object) : selected.box;
        const center = boxCenter(box);
        const single = selected.kind === 'box' ? selected.object : null;
        begin({ kind: 'rotate', center, startAngle: angleDeg(center, p), single, applied: 0, key }, e);
      } else if (handle === 'radius' && selected.kind === 'box' && selected.object.type === 'rect') {
        begin({ kind: 'radius', object: selected.object, key }, e);
      } else if ((handle === 'end1' || handle === 'end2') && selected.kind === 'line') {
        begin({ kind: 'endpoint', line: selected.object, end: handle === 'end1' ? 1 : 2, key }, e);
      } else if (selected.kind !== 'line') {
        const [u, v] = handle.split(',').map(Number) as [number, number];
        const start = selected.kind === 'box' ? objectFrame(selected.object) : selected.box;
        begin({ kind: 'resize', u, v, start, single: selected.kind === 'box', applied: start, key }, e);
      }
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
    const hit = topLevelHit(e.target as Element);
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
    if (!g || !slide) return;
    if (g.kind === 'pan') {
      viewport.current!.scrollLeft = g.left - (e.clientX - g.x);
      viewport.current!.scrollTop = g.top - (e.clientY - g.y);
      return;
    }
    const p = toSlide(e.clientX, e.clientY);
    const sel = useEditor.getState().selection;
    const slideId = slide.id;
    const slop = (a: Point) => Math.hypot(p.x - a.x, p.y - a.y) * PX_PER_PT * zoom < CLICK_SLOP;
    const tol = SNAP_PX / (PX_PER_PT * zoom);
    const snapping = !e.altKey;

    switch (g.kind) {
      case 'move': {
        if (!g.moved && slop(g.start)) return;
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
          const targets = snapTargets([...inherited, ...objects], sel, size);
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
        const fromCenter = e.altKey;
        // Smart guides for the moving edges of an unrotated box (Alt resizes from the centre, unsnapped).
        if (!fromCenter && !(b0.rotation ?? 0)) {
          const targets = snapTargets([...inherited, ...objects], sel, size);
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
        if (e.shiftKey && g.u !== 0.5 && g.v !== 0.5 && b0.width > 0 && b0.height > 0) {
          const s = Math.max(w / b0.width, h / b0.height);
          w = b0.width * s;
          h = b0.height * s;
        }
        w = Math.max(w, MIN_SIZE);
        h = Math.max(h, MIN_SIZE);
        const ref = fromCenter ? CENTER : { u: 1 - g.u, v: 1 - g.v };
        const next = resizeAbout(b0, ref, g.u === 0.5 ? b0.width : w, g.v === 0.5 ? b0.height : h);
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
      case 'endpoint': {
        const other = g.end === 1 ? { x: g.line.x2, y: g.line.y2 } : { x: g.line.x1, y: g.line.y1 };
        const q = e.shiftKey ? snap45(other, p) : p;
        const props = g.end === 1 ? { x1: q.x, y1: q.y } : { x2: q.x, y2: q.y };
        dispatch('object.update', { slide: slideId, id: g.line.id, props }, { coalesceKey: g.key });
        return;
      }
      case 'draw': {
        if (!g.moved && slop(g.start)) return;
        g.moved = true;
        g.current = p;
        setPreview(previewObject(drawnObject(g.tool, g.start, p, true, e.shiftKey, theme), theme));
        return;
      }
      case 'marquee': {
        if (!g.moved && slop(g.start)) return;
        g.moved = true;
        setMarquee({ a: g.start, b: p });
        const box = boundsFromPoints(g.start, p);
        const inside = objects.filter((o) => boundsContain(box, objectBounds(o))).map((o) => o.id);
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
    if (g.kind === 'marquee' && !g.moved && !g.additive) select([]);
    if (g.kind === 'move' && !g.moved && g.press) select([g.press]);
    if (g.kind === 'move' && !g.moved && g.edit) startEditing(g.edit, g.client);
    if (g.kind === 'draw') {
      const object = drawnObject(g.tool, g.start, g.current, g.moved, e.shiftKey, theme);
      const r = dispatch<{ id: string }>('object.add', { slide: slide.id, object });
      setTool(null);
      if (r && g.tool === 'text') startEditing(r.id, null, true);
      else if (r) select([r.id]);
    }
  };

  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (tool || !slide) return;
    // The canvas captures the pointer while pressed, so the event's target is the canvas itself:
    // hit-test by position.
    const target = document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element);
    if (target.closest('.ProseMirror, .math-popover')) return;
    const hit = topLevelHit(target);
    const o = hit ? objects.find((x) => x.id === hit) : undefined;
    // Double-click a text box or a rectangle/oval to type in it, or a table cell.
    if (o && canHoldText(o)) startEditing(o.id, { x: e.clientX, y: e.clientY });
    if (o?.type === 'code') startEditing(o.id);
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
          <div className={`${textAreaClass(o)} editing`} style={textAreaStyle(o, theme)}>
            <TextEditor slideId={slide.id} object={o} />
          </div>
        </TextBoxFrame>
      );
    }
    if (o.type === 'rect' || o.type === 'ellipse') {
      // A shape without text yet is edited with an empty text area in the default style.
      const fields = textFields(o) ?? { ...emptyShapeText(), autoHeight: false };
      return (
        <>
          <ShapeLayer object={o} size={size} />
          <ShapeTextFrame object={o}>
            <div className={`${textAreaClass(fields)} editing`} style={textAreaStyle(fields, theme)}>
              <TextEditor slideId={slide.id} object={o} />
            </div>
          </ShapeTextFrame>
        </>
      );
    }
    return undefined;
  };

  // Drop picture files (live; Shift: copied into the deck) or text (a new text box) on the slide.
  const onDragOver = (e: ReactDragEvent<HTMLElement>) => {
    if (!slide || !(e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/plain'))) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.shiftKey ? 'copy' : 'link';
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
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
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
              <SlideContent slide={slide} size={size} deck={deck} mode="edit" renderObject={renderObject}>
                {preview && (
                  <div className="draw-preview" style={{ opacity: 0.6 }}>
                    <ObjectView object={preview} size={size} />
                  </div>
                )}
              </SlideContent>
            </div>
            <HandlesOverlay
              objects={objects}
              selected={selected}
              selection={selection}
              marquee={marquee}
              guides={guides}
              zoom={zoom}
              width={widthPx}
              height={heightPx}
            />
          </div>
        ) : (
          <div className="canvas-empty">No slides. Use New Slide on the Home tab.</div>
        )}
      </div>
    </main>
  );
}
