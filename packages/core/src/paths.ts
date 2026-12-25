/**
 * Paths and connectors (decision 0015): SVG geometry for polygons with per-vertex corner rounding
 * and smooth freehand strokes, presets (regular polygons, block arrows), stroke simplification, and
 * connector routing. Pure: no DOM.
 */
import { boxCenter, rotatePoint, type Box, type Point } from './geometry.ts';
import { objectFrame } from './transform.ts';
import { walkObjects, type Anchor, type ConnectorObject, type Deck, type PathPoint, type SlideObject } from './schema.ts';

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
const pt = (p: Point) => `${fmt(p.x)} ${fmt(p.y)}`;

/** The SVG path data of a path object's outline. */
export function pathData(points: readonly PathPoint[], closed: boolean, smooth: boolean): string {
  if (points.length < 2) return '';
  return smooth ? smoothData(points, closed) : cornerData(points, closed);
}

/** Straight segments, each vertex rounded by its `r` (limited so neighbouring arcs never overlap). */
function cornerData(points: readonly PathPoint[], closed: boolean): string {
  const n = points.length;
  const corner = (i: number): { in: Point; out: Point; arc?: { r: number; sweep: 0 | 1 } } => {
    const c = points[i]!;
    const r = c.r ?? 0;
    const atEnd = !closed && (i === 0 || i === n - 1);
    if (r <= 0 || atEnd || n < 3) return { in: c, out: c };
    const p = points[(i - 1 + n) % n]!;
    const q = points[(i + 1) % n]!;
    const l1 = Math.hypot(p.x - c.x, p.y - c.y);
    const l2 = Math.hypot(q.x - c.x, q.y - c.y);
    if (l1 < 1e-9 || l2 < 1e-9) return { in: c, out: c };
    const u1 = { x: (p.x - c.x) / l1, y: (p.y - c.y) / l1 };
    const u2 = { x: (q.x - c.x) / l2, y: (q.y - c.y) / l2 };
    const cos = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
    const angle = Math.acos(cos); // interior angle at the vertex
    if (angle < 1e-3 || Math.PI - angle < 1e-3) return { in: c, out: c };
    const tanHalf = Math.tan(angle / 2);
    // Each neighbour gets at most half of the shared edge.
    const t = Math.min(r / tanHalf, l1 / 2, l2 / 2);
    const radius = t * tanHalf;
    const turn = (c.x - p.x) * (q.y - c.y) - (c.y - p.y) * (q.x - c.x);
    return {
      in: { x: c.x + u1.x * t, y: c.y + u1.y * t },
      out: { x: c.x + u2.x * t, y: c.y + u2.y * t },
      arc: { r: radius, sweep: turn > 0 ? 1 : 0 },
    };
  };
  const corners = points.map((_, i) => corner(i));
  const parts = [`M ${pt(corners[0]!.out)}`];
  const visit = (i: number) => {
    const k = corners[i]!;
    parts.push(`L ${pt(k.in)}`);
    if (k.arc) parts.push(`A ${fmt(k.arc.r)} ${fmt(k.arc.r)} 0 0 ${k.arc.sweep} ${pt(k.out)}`);
  };
  for (let i = 1; i < n; i++) visit(i);
  if (closed) {
    visit(0);
    parts.push('Z');
  }
  return parts.join(' ');
}

/** A Catmull–Rom curve through the points, as cubic Béziers. */
function smoothData(points: readonly Point[], closed: boolean): string {
  const n = points.length;
  const at = (i: number): Point => (closed ? points[(i + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!);
  const parts = [`M ${pt(points[0]!)}`];
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    parts.push(`C ${pt(c1)} ${pt(c2)} ${pt(p2)}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/** Ramer–Douglas–Peucker: drop points closer than `tolerance` to the simplified line. */
export function simplifyPoints(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points.map((p) => ({ x: p.x, y: p.y }));
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const pa = points[a]!;
    const pb = points[b]!;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy);
    let worst = -1;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const p = points[i]!;
      const d = len < 1e-9 ? Math.hypot(p.x - pa.x, p.y - pa.y) : Math.abs(dy * p.x - dx * p.y + pb.x * pa.y - pb.y * pa.x) / len;
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > tolerance && index > 0) {
      keep[index] = true;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => ({ x: p.x, y: p.y }));
}

/** A regular polygon with `sides` vertices inscribed in `box` (stretched to it), first vertex at the top. */
export function regularPolygon(sides: number, box: Box, radius = 0): PathPoint[] {
  const n = Math.max(3, Math.round(sides));
  const c = boxCenter(box);
  const raw = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  // Stretch the vertices to fill the box exactly (an odd polygon is not symmetric top to bottom).
  const minX = Math.min(...raw.map((p) => p.x));
  const maxX = Math.max(...raw.map((p) => p.x));
  const minY = Math.min(...raw.map((p) => p.y));
  const maxY = Math.max(...raw.map((p) => p.y));
  return raw.map((p) => ({
    x: box.x + ((p.x - minX) / (maxX - minX || 1)) * box.width,
    y: box.y + ((p.y - minY) / (maxY - minY || 1)) * box.height,
    ...(radius > 0 ? { r: radius } : {}),
  })).map((p) => (box.rotation ? { ...p, ...rotatePoint(p, c, box.rotation) } : p));
}

export const ARROW_DIRECTIONS = ['right', 'left', 'up', 'down'] as const;
export type ArrowDirection = (typeof ARROW_DIRECTIONS)[number];

/** A block arrow filling `box`, pointing `direction`: a shaft half the box thick and a head. */
export function blockArrow(box: Box, direction: ArrowDirection = 'right'): PathPoint[] {
  const horizontal = direction === 'right' || direction === 'left';
  const L = horizontal ? box.width : box.height; // along the arrow
  const T = horizontal ? box.height : box.width; // across it
  const head = Math.min(T, L * 0.45);
  const shaft = T * 0.25; // half the shaft thickness
  // Pointing right in local (along, across) coordinates, across measured from the middle.
  const local: [number, number][] = [
    [0, -shaft],
    [L - head, -shaft],
    [L - head, -T / 2],
    [L, 0],
    [L - head, T / 2],
    [L - head, shaft],
    [0, shaft],
  ];
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return local.map(([a, b]) => {
    switch (direction) {
      case 'right':
        return { x: box.x + a, y: cy + b };
      case 'left':
        return { x: box.x + box.width - a, y: cy - b };
      case 'down':
        return { x: cx - b, y: box.y + a };
      case 'up':
        return { x: cx + b, y: box.y + box.height - a };
    }
  });
}

// --- connectors --------------------------------------------------------------------------------

/** The point of `o`'s frame an anchor names (rotated with the frame), and the way out of it. */
export function connectorAnchor(o: SlideObject, anchor: Anchor): { point: Point; dir: Point | null } {
  const f = objectFrame(o);
  const c = boxCenter(f);
  const local: Record<Anchor, [Point, Point | null]> = {
    top: [{ x: c.x, y: f.y }, { x: 0, y: -1 }],
    right: [{ x: f.x + f.width, y: c.y }, { x: 1, y: 0 }],
    bottom: [{ x: c.x, y: f.y + f.height }, { x: 0, y: 1 }],
    left: [{ x: f.x, y: c.y }, { x: -1, y: 0 }],
    center: [c, null],
  };
  const [p, d] = local[anchor];
  if (!f.rotation) return { point: p, dir: d };
  const point = rotatePoint(p, c, f.rotation);
  if (!d) return { point, dir: null };
  const r = rotatePoint({ x: c.x + d.x, y: c.y + d.y }, c, f.rotation);
  // Elbow routes leave along the nearest axis.
  const v = { x: r.x - c.x, y: r.y - c.y };
  return { point, dir: Math.abs(v.x) >= Math.abs(v.y) ? { x: Math.sign(v.x), y: 0 } : { x: 0, y: Math.sign(v.y) } };
}

/** The route from `a` to `b`: straight, or elbow segments leaving along `da` and arriving along `db`. */
export function routeConnector(a: Point, da: Point | null, b: Point, db: Point | null, routing: 'straight' | 'elbow'): Point[] {
  if (routing === 'straight') return [a, b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const startH = da ? da.x !== 0 : Math.abs(dx) >= Math.abs(dy);
  // The arrival is "horizontal" when the path comes in along x.
  const endH = db ? db.x !== 0 : startH;
  let pts: Point[];
  if (startH && endH) {
    const mx = a.x + dx / 2;
    pts = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
  } else if (!startH && !endH) {
    const my = a.y + dy / 2;
    pts = [a, { x: a.x, y: my }, { x: b.x, y: my }, b];
  } else if (startH) {
    pts = [a, { x: b.x, y: a.y }, b];
  } else {
    pts = [a, { x: a.x, y: b.y }, b];
  }
  // Drop zero-length segments and collinear middles.
  const out: Point[] = [];
  for (const p of pts) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const [p, q, r] = [out[i - 1]!, out[i]!, out[i + 1]!];
    if (Math.abs((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x)) < 1e-9) out.splice(i, 1);
  }
  return out.length >= 2 ? out : [a, b];
}

function findObject(objects: readonly SlideObject[], id: string): SlideObject | undefined {
  for (const o of walkObjects(objects)) if (o.id === id) return o;
  return undefined;
}

/** The route of a connector among the slide's objects (its own points where an end is not attached). */
export function connectorRoute(c: ConnectorObject, objects: readonly SlideObject[]): Point[] {
  const first = c.points[0]!;
  const last = c.points.at(-1)!;
  const fromObj = c.from ? findObject(objects, c.from.object) : undefined;
  const toObj = c.to ? findObject(objects, c.to.object) : undefined;
  const from = fromObj && fromObj.id !== c.id ? connectorAnchor(fromObj, c.from!.anchor) : { point: first, dir: null };
  const to = toObj && toObj.id !== c.id ? connectorAnchor(toObj, c.to!.anchor) : { point: last, dir: null };
  // Arriving: the path comes in against the anchor's outward direction.
  const arrive = to.dir ? { x: -to.dir.x, y: -to.dir.y } : null;
  return routeConnector(from.point, from.dir, to.point, arrive, c.routing);
}

const samePoints = (a: readonly Point[], b: readonly Point[]) =>
  a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-6 && Math.abs(p.y - b[i]!.y) < 1e-6);

/**
 * Re-route every connector of the deck after a change (run by the command registry after every
 * command, so connectors follow the shapes they join). Mutates the deck (an Immer draft).
 */
export function rerouteConnectors(deck: Deck): void {
  for (const slide of deck.slides) {
    let any = false;
    for (const o of walkObjects(slide.objects)) if (o.type === 'connector') any = true;
    if (!any) continue;
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'connector' || (!o.from && !o.to)) continue;
      const route = connectorRoute(o, slide.objects);
      if (!samePoints(route, o.points)) o.points = route.map((p) => ({ x: p.x, y: p.y }));
    }
  }
}
