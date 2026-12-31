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
  toPathObject,
  objectOutline,
  type ShapeObject,
  objectBounds,
  type TableObject,
  type ShapeHost,
  type SymbolInstance,
  canHoldText,
  instanceContent,
  instanceScale,
  symbolFrame,
  arrowSize,
  arrowInset,
  compoundPathData,
  ellipseOutline,
  isPlainEllipse,
  resolveGradient,
  type Gradient,
  type GradientBox,
} from '@combodeck/core';
import { createContext, useContext, useId, type ReactElement, type SVGProps } from 'react';
import { useSlideInfo } from './context.tsx';
import { ImageView, PictureContext } from './image.tsx';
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

type StrokeAttrs = Pick<SVGProps<SVGElement>, 'stroke' | 'strokeWidth' | 'strokeLinecap' | 'strokeLinejoin' | 'strokeDasharray' | 'strokeOpacity'>;

function strokeProps(stroke: Stroke | null, theme: Theme): StrokeAttrs {
  if (!stroke || stroke.width === 0) return { stroke: 'none' };
  const dash = dashArray(stroke);
  return {
    stroke: resolveColor(theme, stroke.color),
    strokeWidth: stroke.width,
    strokeLinecap: stroke.cap,
    strokeLinejoin: stroke.join,
    ...(dash ? { strokeDasharray: dash.join(' ') } : {}),
    ...(stroke.opacity !== undefined && stroke.opacity < 1 ? { strokeOpacity: stroke.opacity } : {}),
  };
}

/** An SVG gradient element `id` for `gradient` across `box` (decision 0027). */
function gradientDef(id: string, gradient: Gradient, box: GradientBox, theme: Theme): ReactElement {
  const g = resolveGradient(gradient, box, theme);
  const stops = g.stops.map((st, i) => <stop key={i} offset={st.offset} stopColor={st.color} {...(st.opacity < 1 ? { stopOpacity: st.opacity } : {})} />);
  const common = { id, gradientUnits: 'userSpaceOnUse' as const, ...(g.transform ? { gradientTransform: g.transform } : {}) };
  return g.kind === 'linear' ? (
    <linearGradient key={id} {...common} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
      {stops}
    </linearGradient>
  ) : (
    <radialGradient key={id} {...common} cx={g.cx} cy={g.cy} r={g.r}>
      {stops}
    </radialGradient>
  );
}

/**
 * An object's paint: its fill colour or (decision 0027) a gradient defined next to it, the fill's
 * opacity, and its outline, whose colour may be a gradient too (panel review). `box` is the
 * object's box in the frame the shape is drawn in.
 */
function useFill(
  o: { fill: string; fillOpacity?: number | undefined; gradient?: Gradient | undefined; stroke?: Stroke | null },
  box: GradientBox,
): { fill: string; opacity: number | undefined; stroke: StrokeAttrs; defs: ReactElement | null } {
  const theme = useTheme();
  const base = useId().replace(/:/g, '');
  const id = `cd-grad-${base}`;
  const strokeId = `cd-sgrad-${base}`;
  const opacity = o.fillOpacity !== undefined && o.fillOpacity < 1 ? o.fillOpacity : undefined;
  const stroke = strokeProps(o.stroke ?? null, theme);
  const strokeGradient = o.stroke && o.stroke.width > 0 ? o.stroke.gradient : undefined;
  if (strokeGradient) stroke.stroke = `url(#${strokeId})`;
  const defs = [...(o.gradient ? [gradientDef(id, o.gradient, box, theme)] : []), ...(strokeGradient ? [gradientDef(strokeId, strokeGradient, box, theme)] : [])];
  return {
    fill: o.gradient ? `url(#${id})` : resolveColor(theme, o.fill),
    opacity,
    stroke,
    defs: defs.length ? <defs>{defs}</defs> : null,
  };
}

const filled = (o: { fill: string; gradient?: Gradient | undefined }) => o.fill !== 'none' || o.gradient !== undefined;

/**
 * A box object's SVG transform: its flips (decision 0038), mirrored about the box center, then its
 * rotation. Undefined when it has neither.
 */
function boxTransform(o: { x: number; y: number; width: number; height: number; rotation: number; flipH?: boolean | undefined; flipV?: boolean | undefined }): string | undefined {
  const cx = o.x + o.width / 2;
  const cy = o.y + o.height / 2;
  const parts: string[] = [];
  if (o.rotation) parts.push(`rotate(${o.rotation} ${cx} ${cy})`);
  if (o.flipH || o.flipV) parts.push(`translate(${cx} ${cy}) scale(${o.flipH ? -1 : 1} ${o.flipV ? -1 : 1}) translate(${-cx} ${-cy})`);
  return parts.length ? parts.join(' ') : undefined;
}

const rotation = (o: Rect | Ellipse): string | undefined => boxTransform(o);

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
  // The group's transform already turns the gradient with the rectangle.
  const paint = useFill(o, { x: o.x, y: o.y, width: o.width, height: o.height });
  return (
    <g transform={rotation(o)}>
      {paint.defs}
      <rect {...geometry} fill={paint.fill} fillOpacity={paint.opacity} {...paint.stroke} style={{ pointerEvents: 'visiblePainted' }} />
      {!filled(o) && <HitOutline>{<rect {...geometry} />}</HitOutline>}
    </g>
  );
}

/** A preset shape (decision 0019): its outline as one path, already rotated. */
function PresetShape({ o }: { o: ShapeObject }): ReactElement {
  const theme = useTheme();
  const d = shapeData(o);
  const paint = useFill(o, o);
  return (
    <g>
      {paint.defs}
      <path d={d} fill={paint.fill} fillOpacity={paint.opacity} {...paint.stroke} style={{ pointerEvents: 'visiblePainted' }} />
      {!filled(o) && <HitOutline>{<path d={d} />}</HitOutline>}
    </g>
  );
}

/** A ring, pie slice, thick arc or open arc as SVG path data, unrotated (decision 0037). */
function ellipseData(o: Ellipse): string {
  const { points, contours, closed } = ellipseOutline(o);
  return compoundPathData({ points, closed, smooth: false, ...(contours ? { contours } : {}) });
}

function EllipseShape({ o }: { o: Ellipse }): ReactElement {
  const theme = useTheme();
  const geometry = { cx: o.x + o.width / 2, cy: o.y + o.height / 2, rx: o.width / 2, ry: o.height / 2 };
  const paint = useFill(o, { x: o.x, y: o.y, width: o.width, height: o.height });
  if (o.arc) {
    // An open arc (decision 0037): the outline alone, with the stroke's caps at its ends.
    const d = ellipseData(o);
    return (
      <g transform={rotation(o)}>
        {paint.defs}
        <path d={d} fill="none" {...paint.stroke} style={{ pointerEvents: 'visiblePainted' }} />
        <HitOutline>{<path d={d} />}</HitOutline>
      </g>
    );
  }
  if (!isPlainEllipse(o)) {
    const d = ellipseData(o);
    return (
      <g transform={rotation(o)}>
        {paint.defs}
        <path d={d} fillRule="evenodd" fill={paint.fill} fillOpacity={paint.opacity} {...paint.stroke} style={{ pointerEvents: 'visiblePainted' }} />
        {!filled(o) && <HitOutline>{<path d={d} />}</HitOutline>}
      </g>
    );
  }
  return (
    <g transform={rotation(o)}>
      {paint.defs}
      <ellipse {...geometry} fill={paint.fill} fillOpacity={paint.opacity} {...paint.stroke} style={{ pointerEvents: 'visiblePainted' }} />
      {!filled(o) && <HitOutline>{<ellipse {...geometry} />}</HitOutline>}
    </g>
  );
}


/** Arrowhead at `tip`, pointing along unit vector (ux, uy). */
function arrowhead(kind: Line['endArrow'], tip: { x: number; y: number }, ux: number, uy: number, w: number, color: string, scale = 1) {
  const { length, halfWidth } = arrowSize(w, scale);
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
const inset = arrowInset;

function LineShape({ o }: { o: Line }): ReactElement {
  const theme = useTheme();
  const color = resolveColor(theme, o.stroke.color);
  const a = { x: o.x1, y: o.y1 };
  const b = { x: o.x2, y: o.y2 };
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const w = o.stroke.width;
  const k = o.arrowSize ?? 1;
  const s0 = Math.min(inset(o.startArrow, w, k), len / 2);
  const s1 = Math.min(inset(o.endArrow, w, k), len / 2);
  return (
    <g>
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <line x1={a.x + ux * s0} y1={a.y + uy * s0} x2={b.x - ux * s1} y2={b.y - uy * s1} fill="none" {...strokeProps(o.stroke, theme)} />
        <g {...(o.stroke.opacity !== undefined && o.stroke.opacity < 1 ? { opacity: o.stroke.opacity } : {})}>
          {arrowhead(o.startArrow, a, -ux, -uy, w, color, k)}
          {arrowhead(o.endArrow, b, ux, uy, w, color, k)}
        </g>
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
function insetEnds<P extends PathEnd>(points: readonly P[], start: Line['startArrow'], end: Line['endArrow'], w: number, scale = 1): P[] {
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
  pull(0, 1, inset(start, w, scale));
  pull(out.length - 1, out.length - 2, inset(end, w, scale));
  return out;
}

/** Arrowheads at the ends of an open polyline, along its first and last segments (a curve's tangent). */
function EndArrows({ points, start, end, w, color, scale = 1, opacity }: { points: readonly PathEnd[]; start: Line['startArrow']; end: Line['endArrow']; w: number; color: string; scale?: number; opacity?: number | undefined }): ReactElement {
  const dir = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return [(to.x - from.x) / len, (to.y - from.y) / len] as const;
  };
  const n = points.length;
  const first = points[0]!;
  const last = points[n - 1]!;
  const [sx, sy] = dir(first.out ?? points[1]!.in ?? points[1]!, first);
  const [ex, ey] = dir(last.in ?? points[n - 2]!.out ?? points[n - 2]!, last);
  // The arrowheads fade with the line they end (the stroke's own opacity).
  return (
    <g {...(opacity !== undefined && opacity < 1 ? { opacity } : {})}>
      {arrowhead(start, points[0]!, sx, sy, w, color, scale)}
      {arrowhead(end, points[n - 1]!, ex, ey, w, color, scale)}
    </g>
  );
}

function PathShape({ o }: { o: PathObject }): ReactElement {
  const theme = useTheme();
  const stroke = o.stroke && o.stroke.width > 0 ? o.stroke : null;
  const arrows = !o.closed && stroke && (o.startArrow !== 'none' || o.endArrow !== 'none');
  const drawn = arrows ? insetEnds(o.points, o.startArrow, o.endArrow, stroke.width, o.arrowSize) : o.points;
  const d = o.contours?.length ? compoundPathData(o) : pathData(drawn, o.closed, o.smooth);
  const b = objectBounds(o);
  const paint = useFill(o, { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY });
  return (
    <g>
      {paint.defs}
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <path d={d} fill={paint.fill} fillOpacity={paint.opacity} {...(o.contours?.length && o.fillRule !== 'nonzero' ? { fillRule: 'evenodd' as const } : {})} {...paint.stroke} />
        {arrows && <EndArrows opacity={stroke.opacity} points={o.points} start={o.startArrow} end={o.endArrow} w={stroke.width} color={resolveColor(theme, stroke.color)} scale={o.arrowSize ?? 1} />}
      </g>
      {!filled(o) && (
        <HitOutline>
          <path d={o.contours?.length ? compoundPathData(o) : pathData(o.points, o.closed, o.smooth)} />
        </HitOutline>
      )}
    </g>
  );
}

function ConnectorShape({ o }: { o: ConnectorObject }): ReactElement {
  const theme = useTheme();
  const w = o.stroke.width;
  const drawn = insetEnds(o.points, o.startArrow, o.endArrow, w, o.arrowSize);
  const points = (ps: readonly { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <g>
      <g style={{ pointerEvents: 'visiblePainted' }}>
        <polyline points={points(drawn)} fill="none" {...strokeProps(o.stroke, theme)} />
        {w > 0 && <EndArrows opacity={o.stroke.opacity} points={o.points} start={o.startArrow} end={o.endArrow} w={w} color={resolveColor(theme, o.stroke.color)} scale={o.arrowSize ?? 1} />}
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
  if (o.mask && o.children.length > 1) return <MaskedGroup o={o} id={clipId} />;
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
      {/*
        Chromium's hit test skips HTML (pictures, text) drawn inside a clipped group, so a click on
        a clipped picture fell through to the slide. The mask's shape, unpainted, takes the clicks.
      */}
      <g className="cd-clip-hit" fill="none" stroke="none" pointerEvents="fill">
        <MaskGeometry o={mask} />
      </g>
    </>
  );
}

/**
 * An opacity mask (decision 0027): the topmost child, drawn into an SVG mask, shows the others
 * where it is light (luminance) or opaque (alpha). Inverting runs the mask through a filter.
 * A picture as the mask is drawn as an SVG image (HTML does not draw inside a mask).
 */
function MaskedGroup({ o, id }: { o: Group; id: string }): ReactElement {
  const m = o.children[o.children.length - 1]!;
  const mode = o.mask!.mode;
  const invert = o.mask!.invert;
  const b = objectBounds(m);
  const pad = 1e5;
  const content = <MaskContent o={m} />;
  // Where the masked objects take clicks. Only a shape's outline is exact enough to cut a hole: a
  // group or picture as the mask is known only by its box, and an inverted box would leave nothing.
  const outline = maskAreaData(m);
  const exact = m.type === 'rect' || m.type === 'ellipse' || m.type === 'shape' || m.type === 'path';
  const hitArea = !outline ? null : invert ? (exact ? `M${-pad} ${-pad}H${pad}V${pad}H${-pad}Z${outline}` : null) : outline;
  return (
    <>
      <defs>
        {invert && (
          <filter id={`${id}-inv`} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
            {mode === 'luminance' ? (
              <feColorMatrix type="matrix" values="-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0" />
            ) : (
              <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 -1 1" />
            )}
          </filter>
        )}
        <mask id={id} maskUnits="userSpaceOnUse" x={-pad} y={-pad} width={2 * pad} height={2 * pad} style={{ maskType: mode }}>
          {invert ? (
            <g filter={`url(#${id}-inv)`}>
              {/* Inverting needs the area around the mask too: black (or clear) where the mask is not. */}
              <rect x={b.minX - pad / 10} y={b.minY - pad / 10} width={b.maxX - b.minX + pad / 5} height={b.maxY - b.minY + pad / 5} fill={mode === 'luminance' ? '#000' : 'none'} />
              {content}
            </g>
          ) : (
            content
          )}
        </mask>
      </defs>
      {/* Chromium hit-tests shapes under a mask as if it were not there: the hit area below takes the clicks instead. */}
      <g mask={`url(#${id})`} data-mask={m.id} className="cd-masked">
        {o.children.slice(0, -1).filter((c) => !c.hidden).map((c) => (
          <ObjectShape key={c.id} object={c} />
        ))}
      </g>
      {/*
        As for clipping masks: the masked objects' shapes, unpainted, take the clicks, but only
        where the mask can show them: inside the mask's shape, or outside it when inverted. A
        click in a spotlight's hole reaches what is under it.
      */}
      {hitArea && (
        <defs>
          <clipPath id={`${id}-hit`} clipPathUnits="userSpaceOnUse">
            <path d={hitArea} clipRule="evenodd" />
          </clipPath>
        </defs>
      )}
      <g className="cd-clip-hit" fill="none" stroke="none" pointerEvents="fill" {...(hitArea ? { clipPath: `url(#${id}-hit)` } : {})}>
        {o.children.slice(0, -1).filter((c) => !c.hidden).map((c) => (
          <MaskGeometry key={c.id} o={c} />
        ))}
      </g>
    </>
  );
}

/** The area an opacity mask's object covers, as path data in slide coordinates (for hit testing). */
function maskAreaData(o: SlideObject): string {
  if (o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape') {
    const p = toPathObject(o);
    return p.contours?.length ? compoundPathData(p) : pathData(p.points, true, p.smooth);
  }
  if (o.type === 'path') return o.contours?.length ? compoundPathData({ ...o, closed: true }) : pathData(o.points, true, o.smooth);
  const c = objectOutline(o);
  return c.length > 2 ? `M${c.map((p) => `${p.x} ${p.y}`).join('L')}Z` : '';
}

/** What an opacity mask is made of: the object as SVG (pictures as SVG images). */
function MaskContent({ o }: { o: SlideObject }): ReactElement {
  const resolve = useContext(PictureContext);
  if (o.type === 'image') {
    const url = resolve(o).url;
    if (!url) return <g />;
    const fit = o.fit === 'fill' ? 'none' : o.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet';
    const rot = boxTransform(o);
    return <image href={url} x={o.x} y={o.y} width={o.width} height={o.height} preserveAspectRatio={fit} transform={rot} {...(o.opacity !== 1 ? { opacity: o.opacity } : {})} />;
  }
  return <ObjectShape object={o} html={false} />;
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
  const rot = boxTransform(o);
  if (!def || depth > 8) {
    return (
      <g data-symbol-missing={o.symbol}>
        <rect x={o.x} y={o.y} width={o.width} height={o.height} fill="#f6f7f8" stroke="#b3261e" strokeWidth={1} strokeDasharray="4 3" transform={rot} />
        <text x={o.x + 6} y={o.y + 14} fontSize={10} fill="#b3261e" fontFamily="'Source Sans 3', sans-serif" transform={o.rotation ? `rotate(${o.rotation} ${o.x + o.width / 2} ${o.y + o.height / 2})` : undefined}>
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
  if (o.type === 'ellipse' && !isPlainEllipse(o)) return <path d={ellipseData(o)} clipRule="evenodd" transform={rotation(o)} />;
  if (o.type === 'ellipse') return <ellipse cx={o.x + o.width / 2} cy={o.y + o.height / 2} rx={o.width / 2} ry={o.height / 2} transform={rotation(o)} />;
  if (o.type === 'path') return <path d={o.contours?.length ? compoundPathData({ ...o, closed: true }) : pathData(o.points, true, o.smooth)} clipRule={o.fillRule === 'nonzero' ? 'nonzero' : 'evenodd'} />;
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
