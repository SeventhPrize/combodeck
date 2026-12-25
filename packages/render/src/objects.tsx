import {
  dashArray,
  resolveColor,
  type Theme,
  type Ellipse,
  type Group,
  type Line,
  type Rect,
  type SlideObject,
  type SlideSize,
  type Stroke,
  type ImageObject,
  type TextBox,
  type LatexObject,
  type ReferencesObject,
  type CodeObject,
  type PathObject,
  type ConnectorObject,
  pathData,
  shapeData,
  type ShapeObject,
  objectBounds,
  type TableObject,
  type ShapeHost,
  type SymbolInstance,
  canHoldText,
  instanceContent,
  instanceScale,
  symbolFrame,
} from '@combodeck/core';
import { createContext, useContext, useId, type ReactElement, type SVGProps } from 'react';
import { useSlideInfo } from './context.tsx';
import { ImageView } from './image.tsx';
import { ShapeTextView, TextBoxView } from './text.tsx';
import { TableView } from './table.tsx';
import { LatexView } from './latex.tsx';
import { ReferencesView } from './cite.tsx';
import { CodeView } from './code.tsx';
import { useTheme } from './theme.tsx';

/**
 * Each top-level object is its own element, so objects of any kind (shapes now, HTML text boxes
 * in M3) interleave in z-order (decision 0001). A shape is a slide-sized SVG at the slide origin
 * whose user unit is the point, with its geometry inside: positions are exact. (Positioning an
 * element with CSS `left`/`top` snaps it to whole CSS pixels, 0.75 pt, in print and PDF.)
 *
 * Hit testing: the SVG ignores the pointer; painted parts of each shape (and an invisible margin
 * around thin outlines) receive it, so empty space inside an unfilled shape does not select.
 * Every object element, nested group children included, carries `cd-object` and its id.
 */

/** Extra hit area around outlines and lines, in points. */
const HIT_STROKE = 6;

type StrokeAttrs = Pick<SVGProps<SVGElement>, 'stroke' | 'strokeWidth' | 'strokeLinecap' | 'strokeLinejoin' | 'strokeDasharray'>;

function strokeProps(stroke: Stroke | null, theme: Theme): StrokeAttrs {
  if (!stroke || stroke.width === 0) return { stroke: 'none' };
  const dash = dashArray(stroke);
  return {
    stroke: resolveColor(theme, stroke.color),
    strokeWidth: stroke.width,
    strokeLinecap: stroke.cap,
    strokeLinejoin: stroke.join,
    ...(dash ? { strokeDasharray: dash.join(' ') } : {}),
  };
}

function rotation(o: Rect | Ellipse): string | undefined {
  return o.rotation ? `rotate(${o.rotation} ${o.x + o.width / 2} ${o.y + o.height / 2})` : undefined;
}

/** An invisible wide stroke so thin outlines are easy to click. */
function HitOutline({ children }: { children: ReactElement }): ReactElement {
  return (
    <g className="cd-hit" fill="none" stroke="transparent" strokeWidth={HIT_STROKE} style={{ pointerEvents: 'stroke' }}>
      {children}
    </g>
  );
}

function RectShape({ o }: { o: Rect }): ReactElement {
  const theme = useTheme();
  const r = Math.min(o.cornerRadius, o.width / 2, o.height / 2);
  const geometry = { x: o.x, y: o.y, width: o.width, height: o.height, ...(r > 0 ? { rx: r, ry: r } : {}) };
  return (
    <g transform={rotation(o)}>
      <rect {...geometry} fill={resolveColor(theme, o.fill)} {...strokeProps(o.stroke, theme)} style={{ pointerEvents: 'visiblePainted' }} />
      {o.fill === 'none' && <HitOutline>{<rect {...geometry} />}</HitOutline>}
    </g>
  );
}

/** A preset shape (decision 0019): its outline as one path, already rotated. */
function PresetShape({ o }: { o: ShapeObject }): ReactElement {
  const theme = useTheme();
  const d = shapeData(o);
  return (
    <g>
      <path d={d} fill={resolveColor(theme, o.fill)} {...strokeProps(o.stroke, theme)} style={{ pointerEvents: 'visiblePainted' }} />
      {o.fill === 'none' && <HitOutline>{<path d={d} />}</HitOutline>}
    </g>
  );
}

function EllipseShape({ o }: { o: Ellipse }): ReactElement {
  const theme = useTheme();
  const geometry = { cx: o.x + o.width / 2, cy: o.y + o.height / 2, rx: o.width / 2, ry: o.height / 2 };
  return (
    <g transform={rotation(o)}>
      <ellipse {...geometry} fill={resolveColor(theme, o.fill)} {...strokeProps(o.stroke, theme)} style={{ pointerEvents: 'visiblePainted' }} />
      {o.fill === 'none' && <HitOutline>{<ellipse {...geometry} />}</HitOutline>}
    </g>
  );
}

/** Arrowhead length and half-width in points for a stroke of width `w`. */
export function arrowSize(w: number): { length: number; halfWidth: number } {
  const length = 3 * w + 4;
  return { length, halfWidth: length * 0.45 };
}

/** Arrowhead at `tip`, pointing along unit vector (ux, uy). */
function arrowhead(kind: Line['endArrow'], tip: { x: number; y: number }, ux: number, uy: number, w: number, color: string) {
  const { length, halfWidth } = arrowSize(w);
  const bx = tip.x - ux * length;
  const by = tip.y - uy * length;
  const left = `${bx - uy * halfWidth},${by + ux * halfWidth}`;
  const right = `${bx + uy * halfWidth},${by - ux * halfWidth}`;
  switch (kind) {
    case 'triangle':
      return <polygon points={`${tip.x},${tip.y} ${left} ${right}`} fill={color} stroke="none" />;
    case 'open':
      return (
        <polyline
          points={`${left} ${tip.x},${tip.y} ${right}`}
          fill="none"
          stroke={color}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'circle':
      return <circle cx={tip.x - (ux * length) / 3} cy={tip.y - (uy * length) / 3} r={length / 3} fill={color} stroke="none" />;
    case 'none':
      return null;
  }
}

/** How far the stroke stops short of an end, so it does not poke through the arrowhead. */
function inset(kind: Line['endArrow'], w: number): number {
  const { length } = arrowSize(w);
  if (kind === 'triangle') return length * 0.8;
  if (kind === 'circle') return length / 3;
  return 0;
}

function LineShape({ o }: { o: Line }): ReactElement {
  const theme = useTheme();
  const color = resolveColor(theme, o.stroke.color);
  const a = { x: o.x1, y: o.y1 };
  const b = { x: o.x2, y: o.y2 };
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const w = o.stroke.width;
  const s0 = Math.min(inset(o.startArrow, w), len / 2);
  const s1 = Math.min(inset(o.endArrow, w), len / 2);
  return (
    <g>
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <line x1={a.x + ux * s0} y1={a.y + uy * s0} x2={b.x - ux * s1} y2={b.y - uy * s1} fill="none" {...strokeProps(o.stroke, theme)} />
        {arrowhead(o.startArrow, a, -ux, -uy, w, color)}
        {arrowhead(o.endArrow, b, ux, uy, w, color)}
      </g>
      <HitOutline>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      </HitOutline>
    </g>
  );
}

/** A path point with its optional Bézier control points. */
type PathEnd = { x: number; y: number; in?: { x: number; y: number } | undefined; out?: { x: number; y: number } | undefined };

/**
 * Pull the ends of an open polyline in by the arrowheads' insets, so the stroke stays under them.
 * A curved end is pulled towards its control point, which is close enough for an arrowhead.
 */
function insetEnds<P extends PathEnd>(points: readonly P[], start: Line['startArrow'], end: Line['endArrow'], w: number): P[] {
  const out = points.map((p) => ({ ...p }));
  const pull = (i: number, j: number, d: number) => {
    const a = out[i]!;
    const toward = i === 0 ? (a.out ?? out[j]!.in) : (a.in ?? out[j]!.out);
    const b = toward ?? out[j]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9 || d <= 0) return;
    const k = Math.min(d, len / 2) / len;
    a.x += (b.x - a.x) * k;
    a.y += (b.y - a.y) * k;
  };
  pull(0, 1, inset(start, w));
  pull(out.length - 1, out.length - 2, inset(end, w));
  return out;
}

/** Arrowheads at the ends of an open polyline, along its first and last segments (a curve's tangent). */
function EndArrows({ points, start, end, w, color }: { points: readonly PathEnd[]; start: Line['startArrow']; end: Line['endArrow']; w: number; color: string }): ReactElement {
  const dir = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return [(to.x - from.x) / len, (to.y - from.y) / len] as const;
  };
  const n = points.length;
  const first = points[0]!;
  const last = points[n - 1]!;
  const [sx, sy] = dir(first.out ?? points[1]!.in ?? points[1]!, first);
  const [ex, ey] = dir(last.in ?? points[n - 2]!.out ?? points[n - 2]!, last);
  return (
    <>
      {arrowhead(start, points[0]!, sx, sy, w, color)}
      {arrowhead(end, points[n - 1]!, ex, ey, w, color)}
    </>
  );
}

function PathShape({ o }: { o: PathObject }): ReactElement {
  const theme = useTheme();
  const stroke = o.stroke && o.stroke.width > 0 ? o.stroke : null;
  const arrows = !o.closed && stroke && (o.startArrow !== 'none' || o.endArrow !== 'none');
  const drawn = arrows ? insetEnds(o.points, o.startArrow, o.endArrow, stroke.width) : o.points;
  const d = pathData(drawn, o.closed, o.smooth);
  return (
    <g>
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <path d={d} fill={resolveColor(theme, o.fill)} {...strokeProps(o.stroke, theme)} />
        {arrows && <EndArrows points={o.points} start={o.startArrow} end={o.endArrow} w={stroke.width} color={resolveColor(theme, stroke.color)} />}
      </g>
      {o.fill === 'none' && (
        <HitOutline>
          <path d={pathData(o.points, o.closed, o.smooth)} />
        </HitOutline>
      )}
    </g>
  );
}

function ConnectorShape({ o }: { o: ConnectorObject }): ReactElement {
  const theme = useTheme();
  const w = o.stroke.width;
  const drawn = insetEnds(o.points, o.startArrow, o.endArrow, w);
  const points = (ps: readonly { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <g>
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <polyline points={points(drawn)} fill="none" {...strokeProps(o.stroke, theme)} />
        {w > 0 && <EndArrows points={o.points} start={o.startArrow} end={o.endArrow} w={w} color={resolveColor(theme, o.stroke.color)} />}
      </g>
      <HitOutline>
        <polyline points={points(o.points)} />
      </HitOutline>
    </g>
  );
}

/**
 * One object as SVG content (slide coordinates), tagged for hit testing. HTML parts (text, pictures,
 * a shape's text) are drawn in a foreignObject, unless `html` is false (a top-level shape's text is
 * its own element, see ObjectView).
 */
export function ObjectShape({ object: o, html = true }: { object: SlideObject; html?: boolean }): ReactElement {
  return (
    <g
      className="cd-object"
      data-object-id={o.id}
      data-object-type={o.type}
      {...(o.opacity !== 1 ? { opacity: o.opacity } : {})}
    >
      {o.type === 'rect' && <RectShape o={o} />}
      {o.type === 'ellipse' && <EllipseShape o={o} />}
      {o.type === 'shape' && <PresetShape o={o} />}
      {o.type === 'line' && <LineShape o={o} />}
      {o.type === 'path' && <PathShape o={o} />}
      {o.type === 'connector' && <ConnectorShape o={o} />}
      {o.type === 'group' && <GroupShape o={o} />}
      {o.type === 'symbol' && <SymbolShape o={o} />}
      {html && (o.type === 'text' || o.type === 'image' || o.type === 'table' || o.type === 'latex' || o.type === 'references' || o.type === 'code' || (canHoldText(o) && o.text)) && <HtmlInGroup o={o} />}
    </g>
  );
}

/** A text box or picture inside a group: HTML in a foreignObject spanning the slide. */
function HtmlInGroup({ o }: { o: TextBox | ImageObject | TableObject | LatexObject | ReferencesObject | CodeObject | ShapeHost }): ReactElement {
  return (
    <foreignObject x={0} y={0} width="100%" height="100%" overflow="visible" style={{ overflow: 'visible' }}>
      {/* CSS px inside equal user units (pt here); scale so CSS pt come out right. */}
      <div style={{ position: 'relative', transform: 'scale(0.75)', transformOrigin: '0 0' }}>
        {o.type === 'text' ? <TextBoxView object={o} /> : o.type === 'image' ? <ImageView object={o} /> : o.type === 'table' ? <TableView object={o} /> : o.type === 'latex' ? <LatexView object={o} /> : o.type === 'references' ? <ReferencesView object={o} /> : o.type === 'code' ? <CodeView object={o} /> : <ShapeTextView object={o} />}
      </div>
    </foreignObject>
  );
}

function GroupShape({ o }: { o: Group }): ReactElement {
  const clipId = `cd-clip-${useId().replace(/:/g, '')}`;
  const mask = o.clip && o.children.length > 1 ? o.children[o.children.length - 1]! : null;
  if (!mask) {
    return (
      <>
        {o.children.filter((c) => !c.hidden).map((c) => (
          <ObjectShape key={c.id} object={c} />
        ))}
      </>
    );
  }
  // Clipping mask: the topmost child is not drawn; it clips the others.
  return (
    <>
      <defs>
        <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
          <MaskGeometry o={mask} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`} data-clip={mask.id}>
        {o.children.slice(0, -1).filter((c) => !c.hidden).map((c) => (
          <ObjectShape key={c.id} object={c} />
        ))}
      </g>
    </>
  );
}

/** How many symbol instances deep the drawing is (a symbol may hold instances of other symbols). */
const SymbolDepth = createContext(0);

/**
 * A symbol instance (decision 0023): the symbol's objects, with the instance's text, drawn from the
 * symbol's frame into the instance's box and rotated with it. Everything scales, text included.
 */
function SymbolShape({ o }: { o: SymbolInstance }): ReactElement {
  const def = useSlideInfo()?.symbols?.get(o.symbol);
  const depth = useContext(SymbolDepth);
  const rot = o.rotation ? `rotate(${o.rotation} ${o.x + o.width / 2} ${o.y + o.height / 2})` : undefined;
  if (!def || depth > 8) {
    return (
      <g data-symbol-missing={o.symbol}>
        <rect x={o.x} y={o.y} width={o.width} height={o.height} fill="#f6f7f8" stroke="#b3261e" strokeWidth={1} strokeDasharray="4 3" transform={rot} />
        <text x={o.x + 6} y={o.y + 14} fontSize={10} fill="#b3261e" fontFamily="'Source Sans 3', sans-serif" transform={rot}>
          {def ? 'Symbols nest too deeply' : `Missing symbol "${o.symbol}"`}
        </text>
      </g>
    );
  }
  const frame = symbolFrame(def);
  const { sx, sy } = instanceScale(o, frame);
  const transform = `${rot ? `${rot} ` : ''}translate(${o.x} ${o.y}) scale(${sx} ${sy}) translate(${-frame.x} ${-frame.y})`;
  return (
    <g className="cd-symbol-content" transform={transform}>
      <SymbolDepth value={depth + 1}>
        {instanceContent(o, def)
          .filter((c) => !c.hidden)
          .map((c) => (
            <ObjectShape key={c.id} object={c} />
          ))}
      </SymbolDepth>
    </g>
  );
}

/** The outline of a clipping-mask shape (others clip to their bounds). */
function MaskGeometry({ o }: { o: SlideObject }): ReactElement {
  if (o.type === 'ellipse') return <ellipse cx={o.x + o.width / 2} cy={o.y + o.height / 2} rx={o.width / 2} ry={o.height / 2} transform={rotation(o)} />;
  if (o.type === 'path') return <path d={pathData(o.points, true, o.smooth)} />;
  if (o.type === 'shape') return <path d={shapeData(o)} />;
  if (o.type === 'rect') {
    const r = Math.min(o.cornerRadius, o.width / 2, o.height / 2);
    return <rect x={o.x} y={o.y} width={o.width} height={o.height} {...(r > 0 ? { rx: r, ry: r } : {})} transform={rotation(o)} />;
  }
  const b = objectBounds(o);
  return <rect x={b.minX} y={b.minY} width={b.maxX - b.minX} height={b.maxY - b.minY} />;
}

/** A top-level object: its own layer (slide-sized SVG for shapes, a positioned box for text). */
export function ObjectView({ object, size }: { object: SlideObject; size: SlideSize }): ReactElement {
  if (object.type === 'text') return <TextBoxView object={object} />;
  if (object.type === 'image') return <ImageView object={object} />;
  if (object.type === 'table') return <TableView object={object} />;
  if (object.type === 'latex') return <LatexView object={object} />;
  if (object.type === 'references') return <ReferencesView object={object} />;
  if (object.type === 'code') return <CodeView object={object} />;
  const layer = <ShapeLayer object={object} size={size} />;
  if (canHoldText(object) && object.text) {
    return (
      <>
        {layer}
        <ShapeTextView object={object} />
      </>
    );
  }
  return layer;
}

/** A shape (or group) as its own slide-sized SVG layer. */
export function ShapeLayer({ object, size }: { object: SlideObject; size: SlideSize }): ReactElement {
  return (
    <svg
      className="cd-layer"
      width={`${size.width}pt`}
      height={`${size.height}pt`}
      viewBox={`0 0 ${size.width} ${size.height}`}
      overflow="visible"
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}
    >
      <ObjectShape object={object} html={false} />
    </svg>
  );
}
