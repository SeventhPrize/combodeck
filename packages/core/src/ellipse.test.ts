/** Rings, pie slices and thick arcs from an oval (decision 0037). */
import { describe, expect, it } from 'vitest';
import { dragEllipseHandle, ellipseHandles, ellipseOutline, ellipseSweep, isPlainEllipse, toPathObject } from './paths.ts';
import { EllipseSchema, type Ellipse } from './schema.ts';

const oval = (o: Partial<Ellipse> = {}): Ellipse => EllipseSchema.parse({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 200, height: 200, ...o });
const handle = (o: Ellipse, id: string) => ellipseHandles(o).find((h) => h.id === id)!.point;

describe('ellipse rings and slices', () => {
  it('is plain without a hole or a slice', () => {
    expect(isPlainEllipse(oval())).toBe(true);
    expect(isPlainEllipse(oval({ hole: 0.5 }))).toBe(false);
    expect(isPlainEllipse(oval({ startAngle: 0, endAngle: 90 }))).toBe(false);
  });

  it('measures the slice clockwise from start to end, wrapping past the right', () => {
    expect(ellipseSweep(oval({ startAngle: 0, endAngle: 270 }))).toEqual([0, 270]);
    expect(ellipseSweep(oval({ startAngle: 5, endAngle: -45 }))).toEqual([5, 310]);
    expect(ellipseSweep(oval())).toBeNull();
  });

  it('closes a pie slice through the center and starts it on the edge', () => {
    const { points, contours } = ellipseOutline(oval({ startAngle: 0, endAngle: 90 }));
    expect(contours).toBeUndefined();
    expect(points[0]!.x).toBeCloseTo(200, 6);
    expect(points[0]!.y).toBeCloseTo(100, 6);
    expect(points.at(-1)).toEqual({ x: 100, y: 100 });
  });

  it('makes a ring an even-odd path with the hole as a second contour', () => {
    const p = toPathObject(oval({ hole: 0.5 }));
    expect(p.fillRule).toBe('evenodd');
    expect(p.contours).toHaveLength(1);
    for (const q of p.contours![0]!) expect(Math.hypot(q.x - 100, q.y - 100)).toBeCloseTo(50, 6);
  });

  it('makes a thick arc from a slice with a hole: outer arc, then the inner arc back', () => {
    const { points } = ellipseOutline(oval({ hole: 0.5, startAngle: 0, endAngle: 180 }));
    expect(Math.hypot(points[0]!.x - 100, points[0]!.y - 100)).toBeCloseTo(100, 6);
    expect(Math.hypot(points.at(-1)!.x - 100, points.at(-1)!.y - 100)).toBeCloseTo(50, 6);
  });

  it('sets the hole from the handle and drops it near the center', () => {
    expect(dragEllipseHandle(oval(), 'hole', { x: 150, y: 100 })).toEqual({ hole: 0.5 });
    expect(dragEllipseHandle(oval(), 'hole', { x: 100, y: 100 })).toEqual({ hole: undefined });
    // Within `closeWithin` points of the center it snaps shut, even well above the 3% floor.
    expect(dragEllipseHandle(oval({ hole: 0.4 }), 'hole', { x: 108, y: 100 }, false, 12)).toEqual({ hole: undefined });
    expect(dragEllipseHandle(oval({ hole: 0.4 }), 'hole', { x: 108, y: 100 }, false, 0)).toEqual({ hole: 0.08 });
    // Never more than 0.95.
    expect(dragEllipseHandle(oval(), 'hole', { x: 400, y: 100 })).toEqual({ hole: 0.95 });
  });

  it('cuts a slice from a whole oval and snaps a slice shut when its ends meet', () => {
    const cut = dragEllipseHandle(oval(), 'start', { x: 200, y: 100 });
    expect(cut).toEqual({ startAngle: 0, endAngle: -45 });
    // The end dragged to within 12 points of the start, along the edge: a whole oval again.
    const slice = oval({ startAngle: 0, endAngle: 270 });
    const near = { x: 100 + 100 * Math.cos(-0.08), y: 100 + 100 * Math.sin(-0.08) };
    expect(dragEllipseHandle(slice, 'end', near, false, 12)).toEqual({ startAngle: undefined, endAngle: undefined });
    expect(dragEllipseHandle(slice, 'end', near, false, 0)).toEqual({ startAngle: 0, endAngle: -4.6 });
  });

  it('snaps angles to 15° with Shift', () => {
    const p = { x: 100 + 100 * Math.cos((50 * Math.PI) / 180), y: 100 + 100 * Math.sin((50 * Math.PI) / 180) };
    expect(dragEllipseHandle(oval({ startAngle: 0, endAngle: 90 }), 'end', p, true)).toEqual({ startAngle: 0, endAngle: 45 });
  });

  it('puts each handle where dragging it to that spot keeps the shape', () => {
    const o = oval({ hole: 0.4, startAngle: 10, endAngle: 200, rotation: 30 });
    expect(dragEllipseHandle(o, 'hole', handle(o, 'hole')).hole).toBeCloseTo(0.4, 3);
    expect(dragEllipseHandle(o, 'end', handle(o, 'end'))).toEqual({ startAngle: 10, endAngle: -160 });
  });

  it('draws an open arc as the outer edge of the slice alone, not closed', () => {
    const arc = oval({ startAngle: -45, endAngle: 45, arc: true, hole: 0.5, fill: '#ff0000', stroke: { color: '#000000', width: 6, dash: 'solid', cap: 'round', join: 'round' } });
    expect(isPlainEllipse(arc)).toBe(false);
    const { points, contours, closed } = ellipseOutline(arc);
    expect(closed).toBe(false);
    expect(contours).toBeUndefined(); // the hole is kept but not drawn
    expect(points[0]!.x).toBeCloseTo(100 + 100 * Math.SQRT1_2, 6);
    expect(points[0]!.y).toBeCloseTo(100 - 100 * Math.SQRT1_2, 6);
    expect(points.at(-1)!.y).toBeCloseTo(100 + 100 * Math.SQRT1_2, 6);
    expect(points.every((p) => Math.hypot(p.x - 100, p.y - 100) > 99.9)).toBe(true); // no center point
    // Without a slice it is the whole outline.
    expect(ellipseOutline(oval({ arc: true })).closed).toBe(true);
  });

  it('converts an open arc to an open path with no fill, and has no hole handle', () => {
    const arc = oval({ startAngle: 0, endAngle: 180, arc: true, fill: '#ff0000' });
    const p = toPathObject(arc);
    expect(p.closed).toBe(false);
    expect(p.fill).toBe('none');
    expect(ellipseHandles(arc).map((h) => h.id)).toEqual(['start', 'end']);
    expect(ellipseHandles(oval({ arc: true })).map((h) => h.id)).toEqual(['start']);
  });

  it('refuses a hole above 0.95', () => {
    expect(() => oval({ hole: 0.96 })).toThrow();
  });
});
