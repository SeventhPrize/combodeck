/**
 * Length units. Geometry is stored canonically in points (1/72 in) as float64;
 * the UI converts to and from the document unit at the edges.
 */
export const UNITS = ['pt', 'mm', 'cm', 'in', 'px'] as const;
export type Unit = (typeof UNITS)[number];

/** Points per one of each unit. `px` is the CSS pixel: 1/96 in. */
const PT_PER_UNIT: Readonly<Record<Unit, number>> = {
  pt: 1,
  in: 72,
  mm: 72 / 25.4,
  cm: 720 / 25.4,
  px: 72 / 96,
};

export function isUnit(value: string): value is Unit {
  return (UNITS as readonly string[]).includes(value);
}

/** Convert a length in `unit` to points. */
export function toPt(value: number, unit: Unit): number {
  return value * PT_PER_UNIT[unit];
}

/** Convert a length in points to `unit`. */
export function fromPt(pt: number, unit: Unit): number {
  return pt / PT_PER_UNIT[unit];
}

/** Convert a length between two units. */
export function convert(value: number, from: Unit, to: Unit): number {
  return from === to ? value : fromPt(toPt(value, from), to);
}

/** Read a length such as `9`, `3mm`, `0.5 in` or `12pt` (no unit means points); null if not one. */
export function parseLength(text: string): number | null {
  const m = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*([a-z]*)\s*$/i.exec(text);
  if (!m) return null;
  const unit = (m[2] || 'pt').toLowerCase();
  return isUnit(unit) ? toPt(Number(m[1]), unit) : null;
}
