import { describe, expect, it } from 'vitest';
import { boundsContain, boundsFromPoints, boxBounds, boxCorners, rotatePoint } from './geometry.ts';

describe('geometry', () => {
  it('rotates clockwise in screen coordinates', () => {
    const p = rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
  });

  it('gives unrotated corners exactly', () => {
    expect(boxCorners({ x: 10, y: 20, width: 30, height: 40 })).toEqual([
      { x: 10, y: 20 },
      { x: 40, y: 20 },
      { x: 40, y: 60 },
      { x: 10, y: 60 },
    ]);
  });

  it('bounds a rotated box', () => {
    const b = boxBounds({ x: 0, y: 0, width: 100, height: 0, rotation: 90 });
    expect(b.minX).toBeCloseTo(50);
    expect(b.maxX).toBeCloseTo(50);
    expect(b.minY).toBeCloseTo(-50);
    expect(b.maxY).toBeCloseTo(50);
  });

  it('tests containment', () => {
    const outer = boundsFromPoints({ x: 100, y: 100 }, { x: 0, y: 0 });
    expect(boundsContain(outer, boxBounds({ x: 10, y: 10, width: 20, height: 20, rotation: 45 }))).toBe(true);
    expect(boundsContain(outer, boxBounds({ x: 90, y: 10, width: 20, height: 20 }))).toBe(false);
  });
});
