/**
 * Laser-cut export (decision 0028): a slide's drawing as exact outlines in millimetres, written
 * as SVG or DXF. Curves become polylines within 0.01 mm (finer than any laser's spot), dashes are
 * cut into pieces (perforations), arrowheads are outlined, and every colour is its own layer, which
 * is how laser programs assign cut, score and engrave settings. Text must be outlines already: the
 * app and the CLI convert it from the drawn text (decision 0027) before calling this. Pure: no DOM.
 */
import type { Point } from './geometry.ts';
import { gradientMiddle } from './gradient.ts';
import { slideObjects } from './inherit.ts';
import { arrowInset, arrowSize, dashPieces, flattenPoints } from './pathfinder.ts';
import { toPathObject } from './paths.ts';
import { plainText } from './richtext.ts';
import { dashArray, type Arrowhead, type Deck, type Gradient, type PathPoint, type Slide, type SlideObject, type Stroke } from './schema.ts';
import { detachedObjects, findSymbol } from './symbols.ts';
import { resolveColor, type Theme } from './theme.ts';

/** Points per millimetre. */
export const PT_PER_MM = 72 / 25.4;
/** The stroke width laser programs read as "cut along this line" (Glowforge, Epilog, LightBurn). */
export const HAIRLINE_MM = 0.01;
/** Largest distance between a curve and its polyline: 0.01 mm. */
const TOL = 0.01 * PT_PER_MM;

export interface CutOptions {
  /** Every outline as a hairline (0.01 mm) instead of its own width. */
  hairline: boolean;
  /** SVG: keep fills (for engraving). Without fills, a filled shape with no outline is cut along its edge. */
  fills: boolean;
}

/** A polyline in slide points. */
export interface CutLine {
  points: Point[];
  closed: boolean;
}

/** One object's geometry: the area it fills and the lines its outline draws. */
export interface CutItem {
  id: string;
  /** `#rrggbb`, or null without a fill. */
  fill: string | null;
  /** Closed outlines of the filled area (even-odd), or empty. */
  area: CutLine[];
  stroke: { color: string; width: number } | null;
  /** What the outline draws: dashes cut into pieces, arrowheads included. */
  lines: CutLine[];
}

export interface CutDrawing {
  /** Slide size in points. */
  width: number;
  height: number;
  items: CutItem[];
  /** Objects with no outlines to cut (pictures, tables, text not converted). */
  skipped: { id: string; type: SlideObject['type'] }[];
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The polyline with `d` points' length taken off its start. */
function trimStart(pts: readonly Point[], d: number): Point[] {
  let left = d;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = dist(a, b);
    if (seg >= left) {
      const t = seg > 0 ? left / seg : 0;
      return [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ...pts.slice(i)];
    }
    left -= seg;
  }
  return [pts[pts.length - 1]!];
}

/** The unit vector from the polyline's point `len` along it back to its start (where an arrowhead points). */
function endDirection(pts: readonly Point[], len: number): Point {
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    walked += dist(pts[i - 1]!, pts[i]!);
    if (walked >= len || i === pts.length - 1) {
      const l = dist(pts[0]!, pts[i]!) || 1;
      return { x: (pts[0]!.x - pts[i]!.x) / l, y: (pts[0]!.y - pts[i]!.y) / l };
    }
  }
  return { x: 1, y: 0 };
}

/** An arrowhead's outline at `tip`, pointing along `u`, as drawn for a stroke of width `w`. */
function arrowLines(kind: Arrowhead, tip: Point, u: Point, w: number, scale = 1): CutLine[] {
  const { length, halfWidth } = arrowSize(w, scale);
  const base = { x: tip.x - u.x * length, y: tip.y - u.y * length };
  const left = { x: base.x - u.y * halfWidth, y: base.y + u.x * halfWidth };
  const right = { x: base.x + u.y * halfWidth, y: base.y - u.x * halfWidth };
  switch (kind) {
    case 'triangle':
      return [{ points: [{ ...tip }, left, right], closed: true }];
    case 'open':
      return [{ points: [left, { ...tip }, right], closed: false }];
    case 'circle': {
      const c = { x: tip.x - (u.x * length) / 3, y: tip.y - (u.y * length) / 3 };
      const r = length / 3;
      const n = Math.max(16, Math.ceil((2 * Math.PI) / (2 * Math.acos(Math.max(-1, 1 - TOL / r)))));
      return [{ points: Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) })), closed: true }];
    }
    case 'none':
      return [];
  }
}

/** A stroke's lines: the outline cut into dashes, the ends pulled in under arrowheads, which are added. */
function strokeLines(outlines: CutLine[], stroke: Stroke, arrows: [Arrowhead, Arrowhead] = ['none', 'none'], scale = 1): CutLine[] {
  const out: CutLine[] = [];
  const w = stroke.width;
  const lines = outlines.map((l) => ({ ...l, points: [...l.points] }));
  const first = lines[0];
  if (first && !first.closed && first.points.length >= 2 && (arrows[0] !== 'none' || arrows[1] !== 'none')) {
    const reach = arrowSize(w, scale).length;
    const total = first.points.slice(1).reduce((s, p, i) => s + dist(first.points[i]!, p), 0);
    const ends = [
      { tip: first.points[0]!, u: endDirection(first.points, reach), kind: arrows[0] },
      { tip: first.points[first.points.length - 1]!, u: endDirection([...first.points].reverse(), reach), kind: arrows[1] },
    ];
    // Pull each end in under its arrowhead (at most half the line), as the drawing does.
    let pts = trimStart(first.points, Math.min(arrowInset(arrows[0], w, scale), total / 2));
    pts = trimStart(pts.reverse(), Math.min(arrowInset(arrows[1], w, scale), total / 2)).reverse();
    first.points = pts;
    for (const e of ends) out.push(...arrowLines(e.kind, e.tip, e.u, w, scale));
  }
  const dash = dashArray(stroke);
  for (const l of lines) {
    if (l.points.length < 2) continue;
    if (dash) for (const piece of dashPieces(l.points, l.closed, dash)) out.push({ points: piece, closed: false });
    else out.push(l);
  }
  return out;
}

/**
 * A slide's drawing for cutting: every visible object it shows (inherited ones included) as
 * outlines in slide points. Groups give their children (a clipping or opacity mask's topmost child
 * is left out, as it is not drawn); symbol instances give their objects.
 */
export function cutDrawing(deck: Deck, slide: Slide, theme: Theme): CutDrawing {
  const items: CutItem[] = [];
  const skipped: CutDrawing['skipped'] = [];
  const color = (c: string) => resolveColor(theme, c);
  const visit = (o: SlideObject): void => {
    if (o.hidden) return;
    const stroke = 'stroke' in o && o.stroke && o.stroke.width > 0 ? o.stroke : null;
    const fillOf = (f: { fill: string; gradient?: Gradient | undefined }) => (f.gradient ? color(gradientMiddle(f.gradient)) : f.fill !== 'none' ? color(f.fill) : null);
    const item = (fill: string | null, area: CutLine[], lines: CutLine[]) =>
      items.push({ id: o.id, fill: fill && area.length ? fill : null, area: fill ? area : [], stroke: stroke ? { color: color(stroke.color), width: stroke.width } : null, lines: stroke ? lines : [] });
    switch (o.type) {
      case 'group': {
        const shown = o.clip || o.mask ? o.children.slice(0, -1) : o.children;
        for (const c of shown) visit(c);
        return;
      }
      case 'symbol': {
        const def = findSymbol(deck, o.symbol);
        if (def) for (const c of detachedObjects(o, def)) visit(c);
        else skipped.push({ id: o.id, type: o.type });
        return;
      }
      case 'line': {
        const line = { points: [{ x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }], closed: false };
        if (stroke) item(null, [], strokeLines([line], stroke, [o.startArrow, o.endArrow], o.arrowSize));
        return;
      }
      case 'connector': {
        const line = { points: o.points.map((p) => ({ x: p.x, y: p.y })), closed: false };
        if (stroke) item(null, [], strokeLines([line], stroke, [o.startArrow, o.endArrow], o.arrowSize));
        return;
      }
      case 'path': {
        const main = { points: flattenPoints(o.points, o.closed, o.smooth, TOL), closed: o.closed };
        const more = (o.contours ?? []).map((c) => ({ points: flattenPoints(c, true, false, TOL), closed: true }));
        const outline = [main, ...more];
        const area = o.closed ? outline : [{ ...main, closed: true }];
        item(fillOf(o), area, stroke ? strokeLines(outline, stroke, o.closed ? undefined : [o.startArrow, o.endArrow], o.arrowSize) : []);
        return;
      }
      case 'rect':
      case 'ellipse':
      case 'shape': {
        const p = toPathObject(o);
        if (!p.closed) {
          // An open arc (decision 0037): a line to cut, no area.
          const line = [{ points: flattenPoints(p.points, false, p.smooth, TOL), closed: false }];
          item(null, [], stroke ? strokeLines(line, stroke) : []);
          return;
        }
        // A ring's hole is a second contour (decision 0037).
        const outline = [p.points, ...(p.contours ?? [])].map((ring) => ({ points: flattenPoints(ring as PathPoint[], true, p.smooth, TOL), closed: true }));
        item(fillOf(o), outline, stroke ? strokeLines(outline, stroke) : []);
        return;
      }
      case 'text': {
        // The box's background and border are shapes; its letters need converting first.
        if (o.fill !== 'none' || o.gradient || stroke) {
          const box = toPathObject({ type: 'rect', id: o.id, opacity: 1, x: o.x, y: o.y, width: o.width, height: o.height, rotation: o.rotation, cornerRadius: 0, fill: o.fill, stroke: null });
          const outline = [{ points: flattenPoints(box.points as PathPoint[], true, false, TOL), closed: true }];
          item(fillOf(o), outline, stroke ? strokeLines(outline, stroke) : []);
        }
        if (plainText(o.content).trim()) skipped.push({ id: o.id, type: o.type });
        return;
      }
      default:
        skipped.push({ id: o.id, type: o.type });
    }
  };
  for (const o of slideObjects(deck, slide)) visit(o);
  return { width: deck.slideSize.width, height: deck.slideSize.height, items, skipped };
}

// --- SVG ----------------------------------------------------------------------------------------

const num = (n: number, digits = 3) => String(Math.round(n * 10 ** digits) / 10 ** digits);

function lineData(lines: readonly CutLine[]): string {
  return lines.map((l) => `M${l.points.map((p) => `${num(p.x)} ${num(p.y)}`).join('L')}${l.closed ? 'Z' : ''}`).join('');
}

const escapeXml = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/**
 * The drawing as SVG at its exact size in millimetres (the coordinates stay in points: the view box
 * maps them). One `<g>` per colour, so laser programs can give each colour its own setting.
 */
export function cutSvg(d: CutDrawing, options: CutOptions, title = ''): string {
  const strokeWidth = (w: number) => num(options.hairline ? HAIRLINE_MM * PT_PER_MM : w, 4);
  const layers = new Map<string, string[]>();
  const add = (color: string, el: string) => {
    const list = layers.get(color) ?? [];
    list.push(el);
    layers.set(color, list);
  };
  for (const it of d.items) {
    const id = escapeXml(it.id);
    if (it.fill && it.area.length) {
      if (options.fills) add(it.fill, `<path data-object="${id}" d="${lineData(it.area)}" fill="${it.fill}" fill-rule="evenodd" stroke="none"/>`);
      else if (!it.stroke) add(it.fill, `<path data-object="${id}" d="${lineData(it.area)}" fill="none" stroke="${it.fill}" stroke-width="${strokeWidth(HAIRLINE_MM * PT_PER_MM)}"/>`);
    }
    if (it.stroke && it.lines.length) {
      add(it.stroke.color, `<path data-object="${id}" d="${lineData(it.lines)}" fill="none" stroke="${it.stroke.color}" stroke-width="${strokeWidth(it.stroke.width)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
  }
  const w = d.width / PT_PER_MM;
  const h = d.height / PT_PER_MM;
  const body = [...layers.entries()].map(([color, els]) => `  <g id="color-${color.slice(1)}">\n    ${els.join('\n    ')}\n  </g>`).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w, 4)}mm" height="${num(h, 4)}mm" viewBox="0 0 ${num(d.width, 4)} ${num(d.height, 4)}">`,
    `  <title>${escapeXml(title)}</title>`,
    `  <desc>Made by ComboDeck for laser cutting: ${num(w, 2)} × ${num(h, 2)} mm; one unit is one point (1/72 in).</desc>`,
    body,
    '</svg>',
    '',
  ].join('\n');
}

// --- DXF ----------------------------------------------------------------------------------------

/** AutoCAD's first colours (ACI 1–9). */
const ACI: [number, number, number, number][] = [
  [1, 255, 0, 0],
  [2, 255, 255, 0],
  [3, 0, 255, 0],
  [4, 0, 255, 255],
  [5, 0, 0, 255],
  [6, 255, 0, 255],
  [8, 128, 128, 128],
  [9, 192, 192, 192],
];

/** The nearest AutoCAD colour index; black and white are 7 (drawn black on white, white on black). */
export function aciColor(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (Math.max(r, g, b) - Math.min(r, g, b) < 24 && (r < 64 || r > 224)) return 7;
  let best = 7;
  let bestD = Infinity;
  for (const [aci, R, G, B] of ACI) {
    const dd = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2;
    if (dd < bestD) [best, bestD] = [aci, dd];
  }
  return best;
}

/**
 * The drawing as DXF (R12, ASCII: every CAD and laser program reads it) in millimetres, y up, the
 * slide's bottom-left corner at the origin. Each colour is a layer named by its hex value. A
 * filled shape without an outline is cut along its edge.
 */
export function cutDxf(d: CutDrawing): string {
  const out: string[] = [];
  const g = (code: number, value: string | number) => out.push(String(code), typeof value === 'number' ? num(value, 4) : value);
  const X = (p: Point) => p.x / PT_PER_MM;
  const Y = (p: Point) => (d.height - p.y) / PT_PER_MM;
  const paths: { layer: string; line: CutLine }[] = [];
  for (const it of d.items) {
    if (it.stroke) for (const line of it.lines) paths.push({ layer: it.stroke.color, line });
    else if (it.fill) for (const line of it.area) paths.push({ layer: it.fill, line });
  }
  const layers = [...new Set(paths.map((p) => p.layer))];
  g(0, 'SECTION');
  g(2, 'HEADER');
  g(9, '$ACADVER');
  g(1, 'AC1009');
  g(9, '$INSUNITS');
  g(70, '4');
  g(9, '$MEASUREMENT');
  g(70, '1');
  g(9, '$EXTMIN');
  g(10, 0);
  g(20, 0);
  g(30, 0);
  g(9, '$EXTMAX');
  g(10, d.width / PT_PER_MM);
  g(20, d.height / PT_PER_MM);
  g(30, 0);
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'TABLES');
  g(0, 'TABLE');
  g(2, 'LTYPE');
  g(70, '1');
  g(0, 'LTYPE');
  g(2, 'CONTINUOUS');
  g(70, '0');
  g(3, 'Solid line');
  g(72, '65');
  g(73, '0');
  g(40, 0);
  g(0, 'ENDTAB');
  g(0, 'TABLE');
  g(2, 'LAYER');
  g(70, String(layers.length));
  for (const l of layers) {
    g(0, 'LAYER');
    g(2, l.slice(1).toUpperCase());
    g(70, '0');
    g(62, String(aciColor(l)));
    g(6, 'CONTINUOUS');
  }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  g(0, 'SECTION');
  g(2, 'ENTITIES');
  for (const { layer, line } of paths) {
    const name = layer.slice(1).toUpperCase();
    g(0, 'POLYLINE');
    g(8, name);
    g(66, '1');
    g(70, line.closed ? '1' : '0');
    g(10, 0);
    g(20, 0);
    g(30, 0);
    for (const p of line.points) {
      g(0, 'VERTEX');
      g(8, name);
      g(10, X(p));
      g(20, Y(p));
      g(30, 0);
    }
    g(0, 'SEQEND');
    g(8, name);
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return `${out.join('\n')}\n`;
}

/**
 * A cut SVG (`cutSvg`) shown only over `b` (slide points), sized in points: what Copy as SVG puts on
 * the clipboard for a selection (decision 0041).
 */
export function cropCutSvg(svg: string, b: { minX: number; minY: number; maxX: number; maxY: number }): string {
  const w = Math.max(0, b.maxX - b.minX);
  const h = Math.max(0, b.maxY - b.minY);
  return svg.replace(
    /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[^"]*" height="[^"]*" viewBox="[^"]*">/,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w, 4)}pt" height="${num(h, 4)}pt" viewBox="${num(b.minX, 4)} ${num(b.minY, 4)} ${num(w, 4)} ${num(h, 4)}">`,
  );
}
