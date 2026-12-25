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
  type TableObject,
} from '@combodeck/core';
import type { ReactElement, SVGProps } from 'react';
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
      {o.type === 'line' && <LineShape o={o} />}
      {o.type === 'group' && <GroupShape o={o} />}
      {html && (o.type === 'text' || o.type === 'image' || o.type === 'table' || o.type === 'latex' || o.type === 'references' || o.type === 'code' || ((o.type === 'rect' || o.type === 'ellipse') && o.text)) && <HtmlInGroup o={o} />}
    </g>
  );
}

/** A text box or picture inside a group: HTML in a foreignObject spanning the slide. */
function HtmlInGroup({ o }: { o: TextBox | ImageObject | TableObject | LatexObject | ReferencesObject | CodeObject | Rect | Ellipse }): ReactElement {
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
  return (
    <>
      {o.children.map((c) => (
        <ObjectShape key={c.id} object={c} />
      ))}
    </>
  );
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
  if ((object.type === 'rect' || object.type === 'ellipse') && object.text) {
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
