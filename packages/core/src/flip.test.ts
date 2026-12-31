/** Flips as a setting (decision 0038). */
import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { boxToSlide, slideToBox } from './geometry.ts';
import { adjustShape, dragEllipseHandle, ellipseHandles, shapeHandles, shapePoints, toPathObject } from './paths.ts';
import { createDeck, SlideObjectSchema, type ConnectorObject, type Deck, type Ellipse, type Group, type Line, type Rect, type ShapeObject, type SlideObject, type TextBox } from './schema.ts';
import { flipObject } from './transform.ts';

const parse = <T extends SlideObject>(o: Record<string, unknown>): T => SlideObjectSchema.parse(o) as T;
const rect = (o: Record<string, unknown> = {}) => parse<Rect>({ type: 'rect', id: 'r', x: 100, y: 100, width: 200, height: 100, ...o });
const arrow = (o: Record<string, unknown> = {}) => parse<ShapeObject>({ type: 'shape', id: 'a', kind: 'blockArrow', x: 0, y: 0, width: 200, height: 100, ...o });
const c = { x: 400, y: 300 };

describe('flipObject', () => {
  it('mirrors a rectangle across the line, toggles flipH and reverses the rotation', () => {
    const once = flipObject(rect({ rotation: 30 }), c, 'horizontal');
    expect(once.x).toBe(500);
    expect(once.y).toBe(100);
    expect(once.rotation).toBe(-30);
    expect(once.flipH).toBe(true);
    const twice = flipObject(once, c, 'horizontal');
    expect(twice).toEqual(rect({ rotation: 30 }));
    expect('flipH' in twice).toBe(false);
  });

  it('toggles flipV for a vertical flip', () => {
    const r = flipObject(rect(), c, 'vertical');
    expect(r.y).toBe(400);
    expect(r.flipV).toBe(true);
    expect(r.flipH).toBeUndefined();
  });

  it('only moves a text box, so its text stays readable', () => {
    const t = parse<TextBox>({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 50, rotation: 10 });
    const f = flipObject(t, c, 'horizontal');
    expect(f.x).toBe(700);
    expect(f.rotation).toBe(-10);
    expect('flipH' in f).toBe(false);
    expect(() => SlideObjectSchema.parse(f)).not.toThrow();
  });

  it('mirrors the points of a line', () => {
    const l = parse<Line>({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 100, y2: 50 });
    expect(flipObject(l, c, 'horizontal')).toMatchObject({ x1: 800, y1: 0, x2: 700, y2: 50 });
  });

  it("swaps a connector's attached anchors with the objects it holds", () => {
    const k = parse<ConnectorObject>({ type: 'connector', id: 'k', from: { object: 'a', anchor: 'right' }, to: { object: 'b', anchor: 'top' }, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] });
    const h = flipObject(k, c, 'horizontal');
    expect(h.from?.anchor).toBe('left');
    expect(h.to?.anchor).toBe('top');
    const v = flipObject(k, c, 'vertical');
    expect(v.from?.anchor).toBe('right');
    expect(v.to?.anchor).toBe('bottom');
  });

  it("passes a group's flip to its children", () => {
    const g = parse<Group>({ type: 'group', id: 'g', children: [{ type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10 }, { type: 'line', id: 'b', x1: 0, y1: 0, x2: 10, y2: 0 }] });
    const f = flipObject(g, { x: 50, y: 0 }, 'horizontal');
    expect(f.children[0]).toMatchObject({ x: 90, flipH: true });
    expect(f.children[1]).toMatchObject({ x1: 100, x2: 90 });
  });
});

describe('flipped geometry', () => {
  it('maps between the box and the slide both ways, rotation and flips included', () => {
    const box = { x: 10, y: 20, width: 100, height: 60, rotation: 37, flipH: true, flipV: true };
    const p = { x: 33, y: 41 };
    const q = slideToBox(box, boxToSlide(box, p));
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.y).toBeCloseTo(p.y, 9);
  });

  it('points a flipped right arrow to the left', () => {
    const tip = (s: ShapeObject) => shapePoints(s).reduce((a, b) => (b.x > a.x ? b : a));
    expect(tip(arrow())).toMatchObject({ x: 200, y: 50 });
    const flipped = shapePoints(arrow({ flipH: true }));
    expect(flipped.reduce((a, b) => (b.x < a.x ? b : a))).toMatchObject({ x: 0, y: 50 });
  });

  it('converts a flipped shape to a path with the flipped outline', () => {
    const s = arrow({ flipH: true });
    expect(toPathObject(s).points).toEqual(shapePoints(s));
    const xs = toPathObject(s).points.map((p) => p.x);
    expect(Math.min(...xs)).toBe(0);
  });

  it("mirrors a shape's yellow handles, and dragging one to its own spot keeps the shape", () => {
    const plain = arrow();
    const s = arrow({ flipH: true, shaft: 0.4, head: 0.7 });
    const before = shapeHandles(plain).find((h) => h.id === 'shaft')!.point;
    const after = shapeHandles(arrow({ flipH: true })).find((h) => h.id === 'shaft')!.point;
    expect(after.x).toBeCloseTo(200 - before.x, 9);
    for (const h of shapeHandles(s)) {
      if (h.id === 'shaft') expect(adjustShape(s, 'shaft', h.point).shaft).toBeCloseTo(0.4, 3);
      if (h.id === 'head') expect(adjustShape(s, 'head', h.point).head).toBeCloseTo(0.7, 3);
    }
  });

  it("keeps an oval's handles on its flipped slice", () => {
    const o = parse<Ellipse>({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 200, height: 200, startAngle: 0, endAngle: 90, hole: 0.5, flipV: true });
    const end = ellipseHandles(o).find((h) => h.id === 'end')!.point;
    // The end at 90° (bottom) shows at the top once flipped vertically.
    expect(end.x).toBeCloseTo(100, 6);
    expect(end.y).toBeCloseTo(0, 6);
    expect(dragEllipseHandle(o, 'end', end)).toEqual({ startAngle: 0, endAngle: 90 });
  });
});

describe('object.flip', () => {
  const deckWith = (objects: Record<string, unknown>[]): Deck => ({ ...createDeck(), slides: [{ id: 's', objects: objects.map((o) => SlideObjectSchema.parse(o)) }] });

  it('mirrors the selection across the center of its bounds', () => {
    const deck = deckWith([
      { type: 'rect', id: 'a', x: 0, y: 0, width: 100, height: 100 },
      { type: 'ellipse', id: 'b', x: 300, y: 0, width: 100, height: 100 },
    ]);
    const r = createRegistry().run(deck, 'object.flip', { slide: 's', ids: ['a', 'b'], axis: 'horizontal' });
    const [a, b] = r.deck.slides[0]!.objects as [Rect, Ellipse];
    expect(a).toMatchObject({ x: 300, flipH: true });
    expect(b).toMatchObject({ x: 0, flipH: true });
    for (const o of r.deck.slides[0]!.objects) expect(() => SlideObjectSchema.parse(o)).not.toThrow();
  });
});
