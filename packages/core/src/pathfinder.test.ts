import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from 'polygon-clipping';
import { createRegistry } from './builtins.ts';
import { objectColors, recolorObject } from './colors.ts';
import { gradientCss, gradientMiddle, resolveGradient } from './gradient.ts';
import { areaToPath, combineAreas, flattenPoints, outlineStrokeArea, shapePolygons, strokeArea, svgPathToContours, type FillShape } from './pathfinder.ts';
import { compoundPathData } from './paths.ts';
import { createDeck, GradientSchema, SlideObjectSchema, type Deck, type Group, type PathObject, type SlideObject } from './schema.ts';
import { DEFAULT_THEME } from './theme.ts';
import { objectBounds, translateObject } from './transform.ts';

const obj = (o: Record<string, unknown>) => SlideObjectSchema.parse(o) as SlideObject;
const rect = (id: string, x: number, y: number, w: number, h: number, extra: Record<string, unknown> = {}) => obj({ type: 'rect', id, x, y, width: w, height: h, ...extra });
const deckWith = (...objects: SlideObject[]): Deck => ({ ...createDeck(), slides: [{ id: 's', objects }] });

/** Signed-area-free area of polygons with holes. */
function area(m: MultiPolygon): number {
  const ringArea = (r: [number, number][]) => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * y, 0)) / 2;
  return m.reduce((s, poly) => s + ringArea(poly[0]! as [number, number][]) - poly.slice(1).reduce((h, r) => h + ringArea(r as [number, number][]), 0), 0);
}

describe('flattening', () => {
  it('follows a circle to within the tolerance', () => {
    const e = obj({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 200, height: 200 }) as FillShape;
    const a = area(shapePolygons(e));
    expect(a).toBeGreaterThan(Math.PI * 100 * 100 * 0.999);
    expect(a).toBeLessThan(Math.PI * 100 * 100 * 1.001);
  });

  it('keeps straight paths as their corners', () => {
    const pts = flattenPoints([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], true, false);
    expect(pts).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
  });
});

describe('pathfinder', () => {
  const a = rect('a', 0, 0, 100, 100) as FillShape;
  const b = rect('b', 50, 0, 100, 100) as FillShape;
  const areas = [shapePolygons(a), shapePolygons(b)];

  it('unites, intersects, subtracts and excludes overlapping squares', () => {
    expect(area(combineAreas('unite', areas))).toBeCloseTo(15000, 3);
    expect(area(combineAreas('intersect', areas))).toBeCloseTo(5000, 3);
    expect(area(combineAreas('subtract', areas))).toBeCloseTo(5000, 3);
    expect(area(combineAreas('exclude', areas))).toBeCloseTo(10000, 3);
  });

  it('keeps a hole as a contour that draws even-odd', () => {
    const ring = combineAreas('subtract', [shapePolygons(rect('o', 0, 0, 100, 100) as FillShape), shapePolygons(rect('i', 25, 25, 50, 50) as FillShape)]);
    const p = areaToPath(ring)!;
    expect(p.points).toHaveLength(4);
    expect(p.contours).toHaveLength(1);
    // The path's own area comes back out the same.
    const path = obj({ type: 'path', id: 'p', ...p, closed: true }) as FillShape;
    expect(area(shapePolygons(path))).toBeCloseTo(7500, 3);
    expect(compoundPathData(path as PathObject).match(/M/g)).toHaveLength(2);
  });

  it('combines shapes with the path.combine command, styled and placed like the front one', () => {
    const deck = deckWith(rect('a', 0, 0, 100, 100, { fill: '#ff0000' }), rect('x', 300, 300, 10, 10), rect('b', 50, 0, 100, 100, { fill: '#00ff00' }));
    const r = createRegistry().run(deck, 'path.combine', { slide: 's', ids: ['a', 'b'], op: 'unite' });
    expect(r.result).toEqual({ id: 'b' });
    const objects = r.deck.slides[0]!.objects;
    expect(objects.map((o) => o.id)).toEqual(['x', 'b']);
    const p = objects[1] as PathObject;
    expect(p.type).toBe('path');
    expect(p.fill).toBe('#00ff00');
    const bx = objectBounds(p);
    expect([bx.minX, bx.minY, bx.maxX, bx.maxY].map(Math.round)).toEqual([0, 0, 150, 100]);
    // Subtract keeps the back one's style and id.
    const s = createRegistry().run(deck, 'path.combine', { slide: 's', ids: ['a', 'b'], op: 'subtract' });
    expect((s.deck.slides[0]!.objects.find((o) => o.type === 'path') as PathObject).fill).toBe('#ff0000');
    expect(s.result).toEqual({ id: 'a' });
  });

  it('refuses lines and empty intersections', () => {
    const run = (objects: SlideObject[], op: string) => () => createRegistry().run(deckWith(...objects), 'path.combine', { slide: 's', ids: objects.map((o) => o.id), op });
    expect(run([rect('a', 0, 0, 10, 10), obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 5, y2: 5 })], 'unite')).toThrow(/rectangles, ovals/);
    expect(run([rect('a', 0, 0, 10, 10), rect('b', 50, 50, 10, 10)], 'intersect')).toThrow(/do not all overlap/);
  });
});

describe('outline stroke', () => {
  it('covers a straight stroke with butt, square and round caps', () => {
    const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    expect(area(strokeArea(line, false, { width: 10, cap: 'butt', join: 'miter', dash: 'solid' }))).toBeCloseTo(1000, 3);
    expect(area(strokeArea(line, false, { width: 10, cap: 'square', join: 'miter', dash: 'solid' }))).toBeCloseTo(1100, 3);
    const round = area(strokeArea(line, false, { width: 10, cap: 'round', join: 'miter', dash: 'solid' }));
    expect(round).toBeGreaterThan(1000 + Math.PI * 25 * 0.97);
    expect(round).toBeLessThan(1000 + Math.PI * 25 * 1.01);
  });

  it('miters a square outline into a frame', () => {
    const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    // A 10-point outline on a 100-point square: 110² − 90².
    expect(area(strokeArea(sq, true, { width: 10, cap: 'butt', join: 'miter', dash: 'solid' }))).toBeCloseTo(110 * 110 - 90 * 90, 2);
  });

  it('cuts dashes', () => {
    const dashed = strokeArea([{ x: 0, y: 0 }, { x: 100, y: 0 }], false, { width: 2, cap: 'butt', join: 'miter', dash: 'dash' });
    expect(dashed.length).toBeGreaterThan(3);
    expect(area(dashed)).toBeLessThan(200);
  });

  it('includes arrowheads', () => {
    const plain = obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 100, y2: 0, stroke: { color: '#000000', width: 2 } });
    const arrow = obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 100, y2: 0, stroke: { color: '#000000', width: 2 }, endArrow: 'triangle' });
    expect(area(outlineStrokeArea(arrow)!)).toBeGreaterThan(area(outlineStrokeArea(plain)!) + 20);
    expect(outlineStrokeArea(rect('r', 0, 0, 10, 10, { stroke: null }))).toBeNull();
  });

  it('turns a filled rectangle into a group of fill and outline', () => {
    const deck = deckWith(rect('r', 0, 0, 100, 50, { fill: '#123456', stroke: { color: '#abcdef', width: 4 } }));
    const r = createRegistry().run(deck, 'path.outlineStroke', { slide: 's', ids: ['r'] });
    const g = r.deck.slides[0]!.objects[0] as Group;
    expect(g.type).toBe('group');
    expect(g.id).toBe('r');
    const [fill, outline] = g.children as PathObject[];
    expect(fill!.fill).toBe('#123456');
    expect(fill!.stroke).toBeNull();
    expect(outline!.fill).toBe('#abcdef');
    expect(outline!.contours).toHaveLength(1);
    // A line becomes one filled path.
    const l = createRegistry().run(deckWith(obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 100, y2: 0, stroke: { color: '#ff0000', width: 3 } })), 'path.outlineStroke', { slide: 's', ids: ['l'] });
    const p = l.deck.slides[0]!.objects[0] as PathObject;
    expect([p.type, p.fill, p.stroke]).toEqual(['path', '#ff0000', null]);
  });
});

describe('SVG path data', () => {
  it('reads lines, relative moves and closes', () => {
    const c = svgPathToContours('M0 0 L10 0 L10 10 Z m20 0 h5 v5 h-5 z');
    expect(c).toHaveLength(2);
    expect(c[0]!.map((p) => [p.x, p.y])).toEqual([[0, 0], [10, 0], [10, 10]]);
    expect(c[1]!.map((p) => [p.x, p.y])).toEqual([[20, 0], [25, 0], [25, 5], [20, 5]]);
  });

  it('reads curves into handles, quadratics included', () => {
    const [c] = svgPathToContours('M0 0 C0 10 10 10 10 0 Q 5 -10 0 0 Z');
    expect(c!).toHaveLength(2);
    expect(c![0]!.out).toEqual({ x: 0, y: 10 });
    expect(c![1]!.in).toEqual({ x: 10, y: 10 });
    // The quadratic's control (5, −10) becomes cubic controls two thirds of the way there.
    expect(c![1]!.out!.y).toBeCloseTo(-20 / 3, 9);
    expect(c![0]!.in!.y).toBeCloseTo(-20 / 3, 9);
  });

  it('applies a transform', () => {
    const [c] = svgPathToContours('M0 0 L1 0 L1 1 Z', (p) => ({ x: p.x * 2 + 5, y: p.y * 2 }));
    expect(c!.map((p) => [p.x, p.y])).toEqual([[5, 0], [7, 0], [7, 2]]);
  });

  it('becomes a path or a group with text.toOutlines', () => {
    const text = obj({ type: 'text', id: 't', x: 0, y: 0, width: 50, height: 20, fill: '#eeeeee', content: { type: 'doc', content: [{ type: 'paragraph' }] } });
    const r = createRegistry().run(deckWith(text), 'text.toOutlines', { slide: 's', id: 't', outlines: [{ d: 'M0 0 L10 0 L10 10 Z M2 2 L4 2 L4 4 Z', fill: '#000000' }] });
    const g = r.deck.slides[0]!.objects[0] as Group;
    expect(g.type).toBe('group');
    expect(g.children.map((c) => c.type)).toEqual(['rect', 'path']);
    expect((g.children[1] as PathObject).contours).toHaveLength(1);
    const plain = obj({ type: 'text', id: 't', x: 0, y: 0, width: 50, height: 20, content: { type: 'doc', content: [{ type: 'paragraph' }] } });
    const p = createRegistry().run(deckWith(plain), 'text.toOutlines', { slide: 's', id: 't', outlines: [{ d: 'M0 0 L10 0 L10 10 Z', fill: 'accent1' }] });
    expect(p.deck.slides[0]!.objects[0]).toMatchObject({ type: 'path', id: 't', fill: 'accent1' });
  });
});

describe('compound paths', () => {
  it('move and measure their contours with them', () => {
    const p = obj({ type: 'path', id: 'p', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], contours: [[{ x: 20, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 30 }]], closed: true }) as PathObject;
    const b = objectBounds(p);
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 0, 30, 30]);
    const moved = translateObject(p, 5, 5) as PathObject;
    expect(moved.contours![0]![0]).toEqual({ x: 25, y: 25 });
  });
});

describe('gradients', () => {
  const g = GradientSchema.parse({ stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: 'accent1', opacity: 0.5 }] });

  it('runs a linear gradient across its box to the corners', () => {
    const r = resolveGradient(g, { x: 0, y: 0, width: 100, height: 50 }, DEFAULT_THEME);
    expect([r.x1, r.y1, r.x2, r.y2]).toEqual([0, 25, 100, 25]);
    const d = resolveGradient({ ...g, angle: 90 }, { x: 0, y: 0, width: 100, height: 50 }, DEFAULT_THEME);
    expect(d.y1).toBeCloseTo(0, 9);
    expect(d.y2).toBeCloseTo(50, 9);
    expect(r.stops[1]!.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(r.stops[1]!.opacity).toBe(0.5);
  });

  it('stretches a radial gradient to its box', () => {
    const r = resolveGradient({ ...g, kind: 'radial' }, { x: 0, y: 0, width: 200, height: 100 }, DEFAULT_THEME);
    expect([r.cx, r.cy, r.r]).toEqual([100, 50, 100]);
    expect(r.transform).toContain('scale(1 0.5)');
  });

  it('writes CSS and picks a middle colour', () => {
    expect(gradientCss(g, DEFAULT_THEME)).toMatch(/^linear-gradient\(90deg, #000000 0%, rgba\(.*\) 100%\)$/);
    expect(gradientCss({ ...g, kind: 'radial' }, DEFAULT_THEME)).toMatch(/^radial-gradient\(50% 50% at 50% 50%/);
    expect(gradientMiddle(GradientSchema.parse({ stops: [{ offset: 0, color: '#000000' }, { offset: 0.4, color: '#ff0000' }, { offset: 1, color: '#ffffff' }] }))).toBe('#ff0000');
  });

  it('sets and clears a gradient with shape.setGradient, skipping lines', () => {
    const deck = deckWith(rect('r', 0, 0, 10, 10), obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 5, y2: 5 }));
    const set = createRegistry().run(deck, 'shape.setGradient', { slide: 's', ids: ['r', 'l'], gradient: g });
    expect((set.deck.slides[0]!.objects[0] as { gradient?: unknown }).gradient).toEqual(g);
    expect(set.deck.slides[0]!.objects[1]).toEqual(deck.slides[0]!.objects[1]);
    const cleared = createRegistry().run(set.deck, 'shape.setGradient', { slide: 's', ids: ['r'], gradient: null });
    expect('gradient' in cleared.deck.slides[0]!.objects[0]!).toBe(false);
  });

  it('refuses a gradient with one stop', () => {
    expect(GradientSchema.safeParse({ stops: [{ offset: 0, color: '#000000' }] }).success).toBe(false);
  });
});

describe('recolor', () => {
  it('replaces colours in fills, gradients, outlines and children', () => {
    const r = rect('r', 0, 0, 10, 10, { fill: '#FF0000', stroke: { color: 'accent1', width: 1 }, gradient: { stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#00ff00' }] } });
    const group = obj({ type: 'group', id: 'g', children: [r, rect('q', 0, 0, 5, 5, { fill: '#0000ff' })] });
    const out = recolorObject(group, { '#ff0000': '#111111', ACCENT1: '#222222' }) as Group;
    expect(objectColors(out.children[0]!)).toEqual(['#111111', '#111111', '#00ff00', '#222222']);
    expect((out.children[1] as { fill: string }).fill).toBe('#0000ff');
    const cmd = createRegistry().run(deckWith(group), 'object.recolor', { slide: 's', ids: ['g'], colors: { '#0000ff': 'accent2' } });
    expect(((cmd.deck.slides[0]!.objects[0] as Group).children[1] as { fill: string }).fill).toBe('accent2');
  });
});

describe('opacity masks', () => {
  it('makes a group a mask and back, replacing a clip', () => {
    const group = obj({ type: 'group', id: 'g', clip: true, children: [rect('a', 0, 0, 10, 10), rect('m', 0, 0, 5, 5)] });
    const r = createRegistry().run(deckWith(group), 'group.setMask', { slide: 's', id: 'g', mask: { invert: true } });
    const g = r.deck.slides[0]!.objects[0] as Group;
    expect(g.mask).toEqual({ mode: 'luminance', invert: true });
    expect(g.clip).toBeUndefined();
    // Inverted, the group shows its other objects outside the mask: they bound it.
    const b = objectBounds(g);
    expect([b.maxX - b.minX, b.maxY - b.minY]).toEqual([10, 10]);
    const off = createRegistry().run(r.deck, 'group.setMask', { slide: 's', id: 'g', mask: null });
    expect((off.deck.slides[0]!.objects[0] as Group).mask).toBeUndefined();
    const one = obj({ type: 'group', id: 'h', children: [rect('a', 0, 0, 10, 10)] });
    expect(() => createRegistry().run(deckWith(one), 'group.setMask', { slide: 's', id: 'h', mask: {} })).toThrow(/at least two/);
  });
});

describe('Boolean operations that polygon-clipping finds hard', () => {
  it("outlines the stroke of a block arrow with 0.88 pt round corners (it once blanked the ribbon)", () => {
    // The arrow from the user's deck: its tiny rounded corners made polygon-clipping throw
    // "Unable to complete output ring"; the snapped retry in clip() works it out.
    const arrow = SlideObjectSchema.parse({
      type: 'shape',
      id: 'shape-ee0ab542',
      x: 670.0553025725138,
      y: 87.01659481828383,
      width: 102.54140948722375,
      height: 53.03867403314919,
      kind: 'blockArrow',
      direction: 'right',
      cornerRadius: 0.88,
      fill: 'light',
      stroke: { color: 'accent1', width: 1, dash: 'solid', cap: 'round', join: 'round' },
    });
    let area: ReturnType<typeof outlineStrokeArea> = null;
    expect(() => (area = outlineStrokeArea(arrow))).not.toThrow();
    expect(area!.length).toBeGreaterThan(0);
  });
});
