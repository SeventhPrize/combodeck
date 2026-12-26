import { describe, expect, it } from 'vitest';
import type { Box } from './geometry.ts';
import { SlideObjectSchema, type Group, type Line, type Rect, type SlideObject } from './schema.ts';
import {
  CENTER,
  anchorPoint,
  mapObject,
  moveAnchorTo,
  normalizeAngle,
  objectBounds,
  objectFrame,
  resizeAbout,
  rotateAbout,
  rotateObject,
  setObjectFrame,
  translateObject,
} from './transform.ts';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);
const rect = (o: Partial<Rect> = {}): Rect => ({
  type: 'rect',
  id: 'r',
  opacity: 1,
  x: 100,
  y: 100,
  width: 200,
  height: 100,
  rotation: 0,
  cornerRadius: 0,
  fill: '#ffffff',
  stroke: null,
  ...o,
});
const line: Line = {
  type: 'line',
  id: 'l',
  opacity: 1,
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 50,
  stroke: { color: '#000000', width: 1, dash: 'solid', cap: 'butt', join: 'miter' },
  startArrow: 'none',
  endArrow: 'triangle',
};

describe('9-point reference', () => {
  const b: Box = { x: 100, y: 100, width: 200, height: 100, rotation: 90 };

  it('locates anchors on a rotated box', () => {
    const c = anchorPoint(b, CENTER);
    close(c.x, 200);
    close(c.y, 150);
    // Rotated 90° clockwise about (200, 150), the top-left corner goes to the top-right.
    const tl = anchorPoint(b, { u: 0, v: 0 });
    close(tl.x, 250);
    close(tl.y, 50);
  });

  it('resizes keeping the reference point fixed', () => {
    for (const ref of [{ u: 0, v: 0 }, CENTER, { u: 1, v: 0.5 }]) {
      const before = anchorPoint(b, ref);
      const r = resizeAbout(b, ref, 80, 40);
      expect(r.width).toBe(80);
      const after = anchorPoint(r, ref);
      close(after.x, before.x);
      close(after.y, before.y);
    }
  });

  it('rotates keeping the reference point fixed', () => {
    const ref = { u: 1, v: 1 };
    const before = anchorPoint(b, ref);
    const r = rotateAbout(b, ref, 30);
    expect(r.rotation).toBe(30);
    close(anchorPoint(r, ref).x, before.x);
    close(anchorPoint(r, ref).y, before.y);
  });

  it('moves an anchor to an exact point', () => {
    const r = moveAnchorTo(b, { u: 0, v: 1 }, { x: 10, y: 20 });
    close(anchorPoint(r, { u: 0, v: 1 }).x, 10);
    close(anchorPoint(r, { u: 0, v: 1 }).y, 20);
  });

  it('normalizes angles', () => {
    expect(normalizeAngle(190)).toBe(-170);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(720)).toBe(0);
  });
});

describe('object transforms', () => {
  it('frames lines and groups by their bounds', () => {
    expect(objectFrame(line)).toEqual({ x: 0, y: 0, width: 100, height: 50, rotation: 0 });
    const g: Group = { type: 'group', id: 'g', opacity: 1, children: [rect(), line] };
    expect(objectBounds(g)).toEqual({ minX: 0, minY: 0, maxX: 300, maxY: 200 });
  });

  it('bounds a mask group by what it shows: inside the mask, or outside it when inverted', () => {
    const overlay = rect({ id: 'dark', x: 0, y: 0, width: 300, height: 200 });
    const hole = rect({ id: 'hole', x: 100, y: 50, width: 100, height: 100 });
    const g: Group = { type: 'group', id: 'g', opacity: 1, mask: { mode: 'luminance', invert: false }, children: [overlay, hole] };
    expect(objectBounds(g)).toEqual({ minX: 100, minY: 50, maxX: 200, maxY: 150 });
    expect(objectBounds({ ...g, mask: { mode: 'luminance', invert: true } })).toEqual({ minX: 0, minY: 0, maxX: 300, maxY: 200 });
    expect(objectBounds({ ...g, mask: undefined, clip: true })).toEqual({ minX: 100, minY: 50, maxX: 200, maxY: 150 });
  });

  it('translates every kind of object', () => {
    const g: Group = { type: 'group', id: 'g', opacity: 1, children: [rect(), line] };
    const t = translateObject(g, 5, -5);
    expect((t.children[0] as Rect).x).toBe(105);
    expect((t.children[1] as Line).y2).toBe(45);
  });

  it('rotates a box about an outside point and accumulates rotation', () => {
    const r = rotateObject(rect({ rotation: 170 }), { x: 0, y: 0 }, 90);
    expect(r.rotation).toBe(-100);
    close(r.x + r.width / 2, -150);
    close(r.y + r.height / 2, 200);
  });

  it('maps boxes and lines between frames exactly', () => {
    const from = { x: 0, y: 0, width: 300, height: 200 };
    const to = { x: 10, y: 10, width: 600, height: 100 };
    const r = mapObject(rect(), from, to);
    expect([r.x, r.y, r.width, r.height]).toEqual([210, 60, 400, 50]);
    const l = mapObject(line, from, to);
    expect([l.x1, l.y1, l.x2, l.y2]).toEqual([10, 10, 210, 35]);
  });

  it('scales a right-angle-rotated box along its own axes', () => {
    const r = mapObject(rect({ rotation: 90 }), { x: 0, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: 200, height: 100 });
    // Rotated 90°, the box's width runs vertically, so horizontal scaling stretches its height.
    close(r.width, 200);
    close(r.height, 200);
  });

  it('sets a line frame and rotation', () => {
    const l = setObjectFrame(line, { x: 0, y: 0, width: 200, height: 100, rotation: 0 });
    expect([l.x2, l.y2]).toEqual([200, 100]);
    const v = setObjectFrame({ ...line, x2: 100, y2: 0 }, { x: 0, y: 0, width: 100, height: 0, rotation: 90 });
    close(v.x1, 50);
    close(v.y1, -50);
    close(v.x2, 50);
    close(v.y2, 50);
  });
});

describe('every box object moves and rotates', () => {
  // A regression guard: tables, code, LaTeX boxes and references once stayed put on a drag
  // because these switches only listed the original object types.
  const box = { x: 100, y: 100, width: 200, height: 100 };
  const doc = { type: 'doc', content: [{ type: 'paragraph' }] };
  const samples: SlideObject[] = [
    { type: 'table', id: 't', ...box, columns: [{ width: 200 }], rows: [{ height: 100, cells: [{ content: doc }] }] },
    { type: 'latex', id: 'x', ...box, source: 'x' },
    { type: 'code', id: 'c', ...box, source: 'x = 1' },
    { type: 'references', id: 'f', ...box },
    { type: 'text', id: 'b', ...box, content: doc },
    { type: 'image', id: 'i', ...box, src: 'assets/a.png' },
  ].map((o) => SlideObjectSchema.parse(o));
  for (const o of samples) {
    it(o.type, () => {
      const b = objectBounds(translateObject(o, 10, -20));
      close(b.minX, 110);
      close(b.minY, 80);
      const r = rotateObject(o, { x: 0, y: 0 }, 90);
      close(objectFrame(r).rotation ?? 0, 90);
      close(boxCenterOf(r).x, -150);
      close(boxCenterOf(r).y, 200);
    });
  }
});

function boxCenterOf(o: SlideObject): { x: number; y: number } {
  const f = objectFrame(o);
  return { x: f.x + f.width / 2, y: f.y + f.height / 2 };
}
