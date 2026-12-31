import { describe, expect, it } from 'vitest';
import { UNITS, convert, fromPt, isUnit, toPt } from './units.ts';

describe('units', () => {
  it('converts exact reference lengths to points', () => {
    expect(toPt(1, 'in')).toBe(72);
    expect(toPt(25.4, 'mm')).toBeCloseTo(72, 12);
    expect(toPt(2.54, 'cm')).toBeCloseTo(72, 12);
    expect(toPt(96, 'px')).toBe(72);
  });

  it('round-trips every unit to within 0.001 mm', () => {
    const tolerancePt = toPt(0.001, 'mm');
    for (const unit of UNITS) {
      for (const value of [0, 0.1, 1, 13.333, 841]) {
        expect(Math.abs(toPt(fromPt(toPt(value, unit), unit), unit) - toPt(value, unit))).toBeLessThan(
          tolerancePt,
        );
      }
    }
  });

  it('converts between non-point units', () => {
    expect(convert(1, 'in', 'mm')).toBeCloseTo(25.4, 12);
    expect(convert(10, 'mm', 'cm')).toBeCloseTo(1, 12);
    expect(convert(5, 'pt', 'pt')).toBe(5);
  });

  it('recognises unit names', () => {
    expect(isUnit('mm')).toBe(true);
    expect(isUnit('furlong')).toBe(false);
  });
});
