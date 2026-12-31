import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { pathBounds, rotatePoint } from './geometry.ts';
import { adjustShape, keptAspect, regularAspect, cornerHandle, cornerPathPoint, cornerRadiusAt, movePathControl, movePathPoint, pathData, shapeHandles, shapePoints, smoothPathPoint, toPathObject } from './paths.ts';
import { createDeck, SlideObjectSchema, type Deck, type PathObject, type ShapeObject, type SlideObject } from './schema.ts';
import { mapObject, objectBounds, rotateObject, translateObject } from './transform.ts';
import { canHoldText, textArea } from './textHost.ts';

const shape = (props: Record<string, unknown>): ShapeObject =>
  SlideObjectSchema.parse({ type: 'shape', id: 's', x: 0, y: 0, width: 300, height: 100, ...props }) as ShapeObject;

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('preset shapes', () => {
  it('draws a block arrow whose head keeps its length when the arrow gets longer', () => {
    const short = shapePoints(shape({ kind: 'blockArrow', width: 200 }));
    const long = shapePoints(shape({ kind: 'blockArrow', width: 600 }));
    // The head is half the thickness (100) long by default, and the shaft is half as thick.
    expect(short[3]).toEqual({ x: 200, y: 50 });
    expect(short[2]).toEqual({ x: 150, y: 0 });
    expect(long[2]).toEqual({ x: 550, y: 0 });
    expect(short[0]).toEqual({ x: 0, y: 25 });
    // A head longer than the arrow takes the whole length.
    const stub = shapePoints(shape({ kind: 'blockArrow', width: 40, head: 2 }));
    expect(stub[2]!.x).toBe(0);
  });

  it('points a block arrow in each direction', () => {
    const tip = (direction: string) => shapePoints(shape({ kind: 'blockArrow', direction, width: 100, height: 200 }))[3];
    expect(tip('up')).toEqual({ x: 50, y: 0 });
    expect(tip('down')).toEqual({ x: 50, y: 200 });
    expect(tip('left')).toEqual({ x: 0, y: 100 });
  });

  it('draws polygons and stars that fill their box, rotated with it', () => {
    const hex = shape({ kind: 'polygon', width: 100, height: 80 });
    expect(shapePoints(hex)).toHaveLength(6);
    const star = shape({ kind: 'star', sides: 5, width: 100, height: 100 });
    const pts = shapePoints(star);
    expect(pts).toHaveLength(10);
    const b = objectBounds({ type: 'path', id: 'p', opacity: 1, points: pts, closed: true, smooth: false, fill: 'none', stroke: null, startArrow: 'none', endArrow: 'none' });
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v) => Math.round(v))).toEqual([0, 0, 100, 100]);
    const turned = shapePoints({ ...star, rotation: 90 });
    close(turned[0]!, rotatePoint(pts[0]!, { x: 50, y: 50 }, 90));
  });

  it('rounds every corner by the corner radius', () => {
    const pts = shapePoints(shape({ kind: 'polygon', sides: 4, cornerRadius: 6 }));
    expect(pts.every((p) => p.r === 6)).toBe(true);
    expect(pathData(pts, true, false)).toContain('A 6 6');
  });

  it('moves each adjustment handle to where it is dragged', () => {
    const arrow = shape({ kind: 'blockArrow', rotation: 30 });
    const handles = shapeHandles(arrow);
    expect(handles.map((h) => h.id)).toEqual(['shaft', 'head', 'radius']);
    // Drag each handle somewhere, read the setting back, and the handle is there.
    const c = { x: 150, y: 50 };
    const shaftAt = rotatePoint({ x: 0, y: 30 }, c, 30);
    const next = { ...arrow, ...adjustShape(arrow, 'shaft', shaftAt) };
    expect(next.shaft).toBeCloseTo(0.4, 3);
    const headAt = rotatePoint({ x: 220, y: 0 }, c, 30);
    const next2 = { ...next, ...adjustShape(next, 'head', headAt) };
    expect(next2.head).toBeCloseTo(0.8, 3);
    close(shapeHandles(next2).find((h) => h.id === 'head')!.point, headAt);

    const star = shape({ kind: 'star', width: 100, height: 100 });
    const inner = shapeHandles(star).find((h) => h.id === 'inner')!;
    expect({ ...star, ...adjustShape(star, 'inner', inner.point) }.inner).toBeCloseTo(0.5, 3);
  });

  it('sets the corner radius from the radius handle', () => {
    const square = shape({ kind: 'polygon', sides: 4, width: 100, height: 100 });
    // Vertex 0 of a 4-gon is the top; its edge runs down to the right at 45 degrees, a right angle.
    const h = shapeHandles(square).find((x) => x.id === 'radius')!;
    close(h.point, shapePoints(square)[0]!);
    const along = h.along!;
    const r = adjustShape(square, 'radius', { x: h.point.x + along.x * 10, y: h.point.y + along.y * 10 }).cornerRadius!;
    expect(r).toBeCloseTo(10, 2);
    const rounded = { ...square, cornerRadius: r };
    const moved = shapeHandles(rounded).find((x) => x.id === 'radius')!;
    expect(Math.hypot(moved.point.x - h.point.x, moved.point.y - h.point.y)).toBeCloseTo(10, 2);

    // A block arrow rounds the tail's lower corner (vertex 6, whose edge runs to vertex 5).
    const arrow = shape({ kind: 'blockArrow' });
    const ah = shapeHandles(arrow).find((x) => x.id === 'radius')!;
    const ar = adjustShape(arrow, 'radius', { x: ah.point.x + ah.along!.x * 10, y: ah.point.y + ah.along!.y * 10 }).cornerRadius!;
    expect(ar).toBeCloseTo(10, 2);
    const arMoved = shapeHandles({ ...arrow, cornerRadius: ar }).find((x) => x.id === 'radius')!;
    expect(Math.hypot(arMoved.point.x - ah.point.x, arMoved.point.y - ah.point.y)).toBeCloseTo(10, 2);
  });

  it('rounds only the two butt corners of a block arrow', () => {
    const pts = shapePoints(shape({ kind: 'blockArrow', cornerRadius: 8 }));
    expect(pts.map((p, i) => (p.r ? i : -1)).filter((i) => i >= 0)).toEqual([0, 6]);
    expect(shapePoints(shape({ kind: 'polygon', cornerRadius: 8 })).every((p) => p.r === 8)).toBe(true);
  });

  it('holds text in its box and moves, rotates and scales as a box', () => {
    const s = shape({ kind: 'blockArrow', cornerRadius: 4, text: { content: { type: 'doc', content: [{ type: 'paragraph' }] } } });
    expect(canHoldText(s)).toBe(true);
    expect(textArea(s)).toEqual({ x: 0, y: 0, width: 300, height: 100, rotation: 0 });
    expect(translateObject(s, 10, 5)).toMatchObject({ x: 10, y: 5 });
    expect(rotateObject(s, { x: 150, y: 50 }, 45)).toMatchObject({ x: 0, y: 0, rotation: 45 });
    const half = mapObject(s, { x: 0, y: 0, width: 300, height: 100, rotation: 0 }, { x: 0, y: 0, width: 150, height: 50, rotation: 0 });
    expect(half).toMatchObject({ width: 150, height: 50, cornerRadius: 2 });
  });
});

describe('Bézier paths', () => {
  const curve: PathObject['points'] = [
    { x: 0, y: 100, out: { x: 0, y: 0 } },
    { x: 100, y: 100, in: { x: 100, y: 0 } },
  ];

  it('draws a segment as a cubic curve when either end has a control point', () => {
    expect(pathData(curve, false, false)).toBe('M 0 100 C 0 0 100 0 100 100');
    // Straight neighbours keep their rounding; vertices next to a curve do not round.
    const mixed = [{ x: 0, y: 0 }, { x: 100, y: 0, r: 10 }, { x: 100, y: 100, r: 10, out: { x: 50, y: 150 } }, { x: 0, y: 100 }];
    const d = pathData(mixed, true, false);
    expect(d.match(/A /g)).toHaveLength(1);
    expect(d).toContain('C 50 150 0 100 0 100');
  });

  it('includes the bulge of a curve in its bounds', () => {
    const b = pathBounds(curve, false);
    // The curve's top is at t = 1/2: y = 100 - 75 = 25.
    expect(b.minY).toBeCloseTo(25, 6);
    expect(b.maxY).toBe(100);
  });

  it('moves, rotates and scales the control points with the path', () => {
    const p: PathObject = { type: 'path', id: 'p', opacity: 1, points: curve, closed: false, smooth: false, fill: 'none', stroke: null, startArrow: 'none', endArrow: 'none' };
    expect(translateObject(p, 10, 0).points[0]!.out).toEqual({ x: 10, y: 0 });
    close(rotateObject(p, { x: 0, y: 100 }, 90).points[0]!.out!, { x: 100, y: 100 });
    const scaled = mapObject(p, { x: 0, y: 25, width: 100, height: 75, rotation: 0 }, { x: 0, y: 25, width: 200, height: 75, rotation: 0 });
    expect(scaled.points[1]!.in).toEqual({ x: 200, y: 0 });
  });

  it('accepts control points in the file format', () => {
    const r = SlideObjectSchema.safeParse({ type: 'path', id: 'p', points: curve });
    expect(r.success).toBe(true);
  });
});

describe('editing points', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];

  it('moves a point with its control points', () => {
    const pts = movePathPoint([{ x: 0, y: 0, out: { x: 10, y: 0 } }, { x: 50, y: 50 }], 0, { x: 5, y: 5 });
    expect(pts[0]).toEqual({ x: 5, y: 5, out: { x: 15, y: 5 } });
  });

  it('makes a point smooth or a corner, and keeps a smooth point smooth while its handle turns', () => {
    const smooth = smoothPathPoint(square, 1, true);
    const k = (100 / 3) * Math.SQRT1_2;
    close(smooth[1]!.in!, { x: 100 - k, y: -k });
    close(smooth[1]!.out!, { x: 100 + k, y: k });
    expect(smooth[1]!.r).toBeUndefined();
    const turned = movePathControl(smooth, 1, 'out', { x: 100, y: 40 }, true);
    // The in handle now points straight up, at its old length.
    expect(turned[1]!.in!.x).toBeCloseTo(100, 9);
    expect(turned[1]!.in!.y).toBeCloseTo(-100 / 3, 9);
    const loose = movePathControl(smooth, 1, 'out', { x: 100, y: 40 }, false);
    expect(loose[1]!.in).toEqual(smooth[1]!.in);
    expect(cornerPathPoint(smooth, 1)[1]).toEqual({ x: 100, y: 0 });
    // An open path's end gets only the control point it can use.
    expect(Object.keys(smoothPathPoint(square, 0, false)[0]!).sort()).toEqual(['out', 'x', 'y']);
  });

  it('rounds a corner from its handle on the inward bisector', () => {
    const h = cornerHandle(square, 1, true, 10)!;
    // A sharp corner: the handle is 10 in from the vertex, towards the inside.
    expect(h.x).toBeCloseTo(100 - 10 * Math.SQRT1_2, 9);
    expect(h.y).toBeCloseTo(10 * Math.SQRT1_2, 9);
    const r = cornerRadiusAt(square, 1, true, 10, { x: h.x - 5, y: h.y + 5 })!;
    const rounded = square.map((p, i) => (i === 1 ? { ...p, r } : p));
    const back = cornerHandle(rounded, 1, true, 10)!;
    expect(r).toBeCloseTo(5 * Math.SQRT2 / (Math.SQRT2 - 1), 1);
    expect(back.x).toBeCloseTo(h.x - 5, 1);
    expect(back.y).toBeCloseTo(h.y + 5, 1);
    // Open ends, curved neighbours and straight runs have no handle.
    expect(cornerHandle(square, 0, false, 10)).toBeNull();
    expect(cornerHandle(smoothPathPoint(square, 2, true), 1, true, 10)).toBeNull();
    expect(cornerHandle([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], 1, true, 10)).toBeNull();
  });
});

describe('convert to path', () => {
  const deckWith = (o: Record<string, unknown>): Deck => ({ ...createDeck(), slides: [{ id: 's', objects: [SlideObjectSchema.parse(o) as SlideObject] }] });

  it('turns a shape into a path with the same outline, look and text', () => {
    const text = { content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Go' }] }] } };
    const deck = deckWith({ type: 'shape', id: 'a', kind: 'star', x: 10, y: 10, width: 100, height: 100, fill: 'accent1', cornerRadius: 3, text });
    const s = deck.slides[0]!;
    const before = shapePoints(s.objects[0] as ShapeObject);
    const r = createRegistry().run(deck, 'object.convertToPath', { slide: s.id, ids: ['a'] });
    const p = r.deck.slides[0]!.objects[0] as PathObject;
    expect(p.type).toBe('path');
    expect(p.id).toBe('a');
    expect(p.points).toEqual(before);
    expect(p.fill).toBe('accent1');
    expect(JSON.stringify(p.text)).toContain('Go');
  });

  it('turns an oval into four curved points and a rectangle into four corners', () => {
    const oval = toPathObject(SlideObjectSchema.parse({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 200, height: 100 }) as never);
    expect(oval.points).toHaveLength(4);
    const b = pathBounds(oval.points, true);
    expect([b.minX, b.minY, b.maxX, b.maxY].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, 200, 100]);
    const rect = toPathObject(SlideObjectSchema.parse({ type: 'rect', id: 'r', x: 0, y: 0, width: 50, height: 20, cornerRadius: 4 }) as never);
    expect(rect.points.map((p) => [p.x, p.y, p.r])).toEqual([[0, 0, 4], [50, 0, 4], [50, 20, 4], [0, 20, 4]]);
  });

  it('refuses objects that are not shapes', () => {
    const deck = deckWith({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 1, y2: 1 });
    expect(() => createRegistry().run(deck, 'object.convertToPath', { slide: deck.slides[0]!.id, ids: ['l'] })).toThrow(/not a shape/);
  });
});

describe('adding points', () => {
  it('splits a curve where the point is added, keeping its shape', async () => {
    const { insertPathPoint } = await import('./paths.ts');
    const curve = [
      { x: 0, y: 100, out: { x: 0, y: 0 } },
      { x: 100, y: 100, in: { x: 100, y: 0 } },
    ];
    const r = insertPathPoint(curve, false, { x: 50, y: 20 })!;
    expect(r.index).toBe(1);
    // The top of this symmetric curve is (50, 25), at t = 1/2.
    expect(r.points[1]!.x).toBeCloseTo(50, 4);
    expect(r.points[1]!.y).toBeCloseTo(25, 4);
    expect(r.points[0]!.out).toEqual({ x: 0, y: 50 });
    expect(r.points[2]!.in).toEqual({ x: 100, y: 50 });
    const straight = insertPathPoint([{ x: 0, y: 0 }, { x: 100, y: 0 }], false, { x: 30, y: 5 })!;
    expect(straight.points[1]).toEqual({ x: 30, y: 0 });
  });
});

describe('measuring', () => {
  it('snaps to the key points of objects and measures between two points', async () => {
    const { keyPoints, measureBetween } = await import('./transform.ts');
    const box = SlideObjectSchema.parse({ type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50 }) as SlideObject;
    const pts = keyPoints(box);
    expect(pts).toHaveLength(9);
    expect(pts).toContainEqual({ x: 50, y: 25 });
    expect(pts).toContainEqual({ x: 100, y: 25 });
    const m = measureBetween({ x: 0, y: 0 }, { x: 30, y: -40 });
    expect(m.length).toBe(50);
    expect(m.angle).toBeCloseTo(53.13, 2);
    expect(measureBetween({ x: 0, y: 0 }, { x: -10, y: 0 }).angle).toBe(180);
  });
});

describe('regular polygons and stars (M24)', () => {
  it('knows the natural proportions of a regular polygon', () => {
    expect(regularAspect(4)).toBeCloseTo(1, 9);
    expect(regularAspect(6)).toBeCloseTo(Math.sqrt(3) / 2, 9);
    // A pentagon, point up: width 2 sin 72°, height 1 + cos 36°.
    expect(regularAspect(5)).toBeCloseTo((2 * Math.sin((72 * Math.PI) / 180)) / (1 + Math.cos((36 * Math.PI) / 180)), 9);
  });
  it('keeps the proportions of regular polygons and stars only', () => {
    const shape = (p: Partial<ShapeObject>) => SlideObjectSchema.parse({ type: 'shape', id: 's', x: 0, y: 0, width: 10, height: 10, kind: 'polygon', ...p });
    expect(keptAspect(shape({}))).toBeCloseTo(Math.sqrt(3) / 2, 9);
    expect(keptAspect(shape({ kind: 'star' }))).toBeCloseTo(regularAspect(5), 9);
    expect(keptAspect(shape({ regular: false }))).toBeNull();
    expect(keptAspect(shape({ kind: 'blockArrow' }))).toBeNull();
  });
  it('fills the box of its natural proportions with equal sides', () => {
    const h = 100 / regularAspect(6);
    const pts = shapePoints(SlideObjectSchema.parse({ type: 'shape', id: 's', x: 0, y: 0, width: 100, height: h, kind: 'polygon' }) as ShapeObject);
    const sides = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length]!.x - p.x, pts[(i + 1) % pts.length]!.y - p.y));
    for (const s of sides) expect(s).toBeCloseTo(sides[0]!, 9);
  });
});
