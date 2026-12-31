import { describe, expect, it } from 'vitest';
import { measureObject, polylineLength } from './measure.ts';
import { SlideObjectSchema, type SlideObject } from './schema.ts';

const obj = (o: Record<string, unknown>): SlideObject => SlideObjectSchema.parse({ id: 'o', ...o });

describe('measureObject (M24)', () => {
  it('gives a rectangle its area and perimeter', () => {
    const m = measureObject(obj({ type: 'rect', x: 10, y: 20, width: 100, height: 50 }));
    expect(m).toEqual({ kind: 'closed', area: expect.closeTo(5000, 6), perimeter: expect.closeTo(300, 6) });
  });
  it('measures a rotated rectangle the same', () => {
    const m = measureObject(obj({ type: 'rect', x: 10, y: 20, width: 100, height: 50, rotation: 30 }));
    expect(m?.kind === 'closed' && m.area).toBeCloseTo(5000, 6);
  });
  it('measures the true ellipse', () => {
    const m = measureObject(obj({ type: 'ellipse', x: 0, y: 0, width: 200, height: 200 }));
    if (m?.kind !== 'closed') throw new Error('closed');
    expect(m.area).toBeCloseTo(Math.PI * 100 * 100, 6);
    expect(Math.abs(m.perimeter - 2 * Math.PI * 100)).toBeLessThan(1e-6);
    // An ellipse with semi-axes 100 and 50 (perimeter from the series, to 1e-9).
    const e = measureObject(obj({ type: 'ellipse', x: 0, y: 0, width: 200, height: 100 }));
    expect(e?.kind === 'closed' && e.perimeter).toBeCloseTo(484.4224110273838, 4);
  });
  it('takes a hole out of the area and adds its outline to the perimeter', () => {
    const square = (x: number, y: number, s: number) => [
      { x, y },
      { x: x + s, y },
      { x: x + s, y: y + s },
      { x, y: y + s },
    ];
    const m = measureObject(obj({ type: 'path', closed: true, points: square(0, 0, 100), contours: [square(25, 25, 50)] }));
    expect(m).toEqual({ kind: 'closed', area: expect.closeTo(7500, 6), perimeter: expect.closeTo(600, 6) });
  });
  it('gives lines, connectors and open paths a length', () => {
    expect(measureObject(obj({ type: 'line', x1: 0, y1: 0, x2: 30, y2: 40 }))).toEqual({ kind: 'open', length: 50 });
    expect(measureObject(obj({ type: 'connector', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }))).toEqual({ kind: 'open', length: 20 });
    const open = measureObject(obj({ type: 'path', closed: false, points: [{ x: 0, y: 0 }, { x: 0, y: 30 }, { x: 40, y: 30 }] }));
    expect(open).toEqual({ kind: 'open', length: expect.closeTo(70, 9) });
  });
  it('follows a smooth open curve', () => {
    // A smooth curve through three points is longer than the straight segments between them.
    const m = measureObject(obj({ type: 'path', closed: false, smooth: true, points: [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }] }));
    if (m?.kind !== 'open') throw new Error('open');
    expect(m.length).toBeGreaterThan(polylineLength([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }]) - 1e-9);
  });
  it('does not measure text', () => {
    expect(measureObject(obj({ type: 'text', x: 0, y: 0, width: 10, height: 10 }))).toBeNull();
  });
});
