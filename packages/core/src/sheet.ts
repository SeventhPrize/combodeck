/**
 * Print sheets (decision 0024): slides laid out N-up on paper, for cards, handouts and badges made
 * with a data merge. Each slide keeps its exact size (no scaling, so a 63 × 88 mm card prints at
 * 63 × 88 mm); `bleed` extends each slide's drawing past its edges (what is beyond the edge shows,
 * on the slide's background), and crop marks show where to cut. Pure geometry.
 *
 * Crop marks (decision 0034): `edges` (short marks outside the grid, in line with every cut),
 * `corners` (short marks at every slide's corners, between the slides too), `full` (each slide's
 * outline) or `none`.
 */
import { z } from 'zod';
import { isUnit, toPt } from './units.ts';

/** Paper sizes in points, portrait. */
export const PAPER_SIZES = {
  a4: { width: 595.276, height: 841.89 },
  a3: { width: 841.89, height: 1190.551 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
  tabloid: { width: 792, height: 1224 },
} as const;
export type PaperName = keyof typeof PAPER_SIZES;

/** Crop-mark styles; `true` and `false` (the first format) read as `edges` and `none`. */
export const CROP_MARKS = ['none', 'edges', 'corners', 'full'] as const;
export type CropMarks = (typeof CROP_MARKS)[number];

const XYSchema = z.strictObject({ x: z.number().nonnegative(), y: z.number().nonnegative() });

/** A margin or gap as its horizontal and vertical parts. */
export function sheetXY(v: Sheet['margin']): { x: number; y: number } {
  return typeof v === 'number' ? { x: v, y: v } : v;
}

export const SheetSchema = z.strictObject({
  /** A paper name, or a size in points. */
  paper: z.union([z.enum(Object.keys(PAPER_SIZES) as [PaperName, ...PaperName[]]), z.strictObject({ width: z.number().positive(), height: z.number().positive() })]).default('a4'),
  landscape: z.boolean().default(false),
  /** Blank border around the grid, in points (crop marks go in it): one value, or `{ x, y }` for the sides and the top and bottom. */
  margin: z.union([z.number().nonnegative(), XYSchema]).default(18),
  /** Space between neighbouring slides' bleed edges, in points: one value, or `{ x, y }` between columns and between rows. */
  gap: z.union([z.number().nonnegative(), XYSchema]).default(0),
  /** Slides across and down each sheet; as many as fit when absent. */
  columns: z.number().int().positive().optional(),
  rows: z.number().int().positive().optional(),
  /** How far each slide's drawing extends past its edges, in points (3 mm ≈ 8.5 pt is usual). */
  bleed: z.number().nonnegative().default(0),
  /** Crop marks: `edges`, `corners`, `full` or `none` (`true` is `edges`, `false` is `none`). */
  marks: z.union([z.boolean(), z.enum(CROP_MARKS)]).default('edges'),
  /** The crop marks' colour, `#rrggbb`. */
  markColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#000000'),
});
export type Sheet = z.infer<typeof SheetSchema>;

export interface SheetLayout {
  paper: { width: number; height: number };
  columns: number;
  rows: number;
  perPage: number;
  /** Trim boxes (the slides' own edges) on a page, in reading order. */
  cells: { x: number; y: number }[];
  /** Crop-mark segments on every page: `[x1, y1, x2, y2]`. */
  marks: [number, number, number, number][];
}

/** The crop-mark style a sheet asks for. */
export function cropMarks(sheet: Pick<Sheet, 'marks'>): CropMarks {
  return sheet.marks === true ? 'edges' : sheet.marks === false ? 'none' : sheet.marks;
}

/** Length of an edge crop mark, and its distance from the bleed edge; length of a corner mark. */
const MARK = 12;
const MARK_OFFSET = 3;
const CORNER_MARK = 8;

/** What fits: the paper, the room inside the margins, one slide's cell (with bleed), and how many cells fit across and down. */
export interface SheetFit {
  paper: { width: number; height: number };
  room: { width: number; height: number };
  cell: { width: number; height: number };
  columns: number;
  rows: number;
  /** The width and height `n` cells take across and down, gaps included. */
  span: (n: number, axis: 'x' | 'y') => number;
}

export function sheetFit(slide: { width: number; height: number }, sheet: Sheet): SheetFit {
  const base = typeof sheet.paper === 'string' ? PAPER_SIZES[sheet.paper] : sheet.paper;
  const paper = sheet.landscape ? { width: Math.max(base.width, base.height), height: Math.min(base.width, base.height) } : { width: Math.min(base.width, base.height), height: Math.max(base.width, base.height) };
  const cell = { width: slide.width + 2 * sheet.bleed, height: slide.height + 2 * sheet.bleed };
  const margin = sheetXY(sheet.margin);
  const gap = sheetXY(sheet.gap);
  const room = { width: paper.width - 2 * margin.x, height: paper.height - 2 * margin.y };
  return {
    paper,
    room,
    cell,
    columns: Math.max(0, Math.floor((room.width + gap.x + 1e-6) / (cell.width + gap.x))),
    rows: Math.max(0, Math.floor((room.height + gap.y + 1e-6) / (cell.height + gap.y))),
    span: (n, axis) => (axis === 'x' ? n * cell.width + (n - 1) * gap.x : n * cell.height + (n - 1) * gap.y),
  };
}

/**
 * How `slide`-sized slides lie on the sheet's paper, centred: `columns` × `rows` of them, or as many
 * as fit. Throws if not even one fits, or if the grid asked for does not.
 */
export function sheetLayout(slide: { width: number; height: number }, sheet: Sheet): SheetLayout {
  const fit = sheetFit(slide, sheet);
  const { paper } = fit;
  const cellW = fit.cell.width;
  const cellH = fit.cell.height;
  const margin = sheetXY(sheet.margin);
  const gap = sheetXY(sheet.gap);
  if (fit.columns < 1 || fit.rows < 1) {
    throw new Error(`a ${round(slide.width)} × ${round(slide.height)} pt slide with ${round(sheet.bleed)} pt bleed does not fit on ${round(paper.width)} × ${round(paper.height)} pt paper inside ${round(margin.x)} × ${round(margin.y)} pt margins`);
  }
  if (sheet.columns !== undefined && sheet.columns > fit.columns) {
    throw new Error(`${sheet.columns} columns need ${round(fit.span(sheet.columns, 'x'))} pt across; the paper has ${round(fit.room.width)} pt inside the margins (${fit.columns} fit)`);
  }
  if (sheet.rows !== undefined && sheet.rows > fit.rows) {
    throw new Error(`${sheet.rows} rows need ${round(fit.span(sheet.rows, 'y'))} pt down; the paper has ${round(fit.room.height)} pt inside the margins (${fit.rows} fit)`);
  }
  const columns = sheet.columns ?? fit.columns;
  const rows = sheet.rows ?? fit.rows;
  const gridW = columns * cellW + (columns - 1) * gap.x;
  const gridH = rows * cellH + (rows - 1) * gap.y;
  const left = (paper.width - gridW) / 2;
  const top = (paper.height - gridH) / 2;
  const xs = Array.from({ length: columns }, (_, c) => left + c * (cellW + gap.x) + sheet.bleed);
  const ys = Array.from({ length: rows }, (_, r) => top + r * (cellH + gap.y) + sheet.bleed);
  const cells = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const marks: [number, number, number, number][] = [];
  const style = cropMarks(sheet);
  const seen = new Set<string>();
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const [a, b, c, d] = [x1, y1, x2, y2].map(round) as [number, number, number, number];
    const key = a < c || (a === c && b <= d) ? `${a},${b},${c},${d}` : `${c},${d},${a},${b}`;
    if (seen.has(key)) return;
    seen.add(key);
    marks.push([a, b, c, d]);
  };
  if (style === 'full') {
    for (const { x, y } of cells) {
      add(x, y, x + slide.width, y);
      add(x, y + slide.height, x + slide.width, y + slide.height);
      add(x, y, x, y + slide.height);
      add(x + slide.width, y, x + slide.width, y + slide.height);
    }
  } else if (style === 'corners') {
    const L = CORNER_MARK;
    for (const { x, y } of cells) {
      const r = x + slide.width;
      const b = y + slide.height;
      // Each corner: the two edges that meet there, carried on past it.
      add(x - L, y, x, y), add(x, y - L, x, y);
      add(r, y, r + L, y), add(r, y - L, r, y);
      add(x - L, b, x, b), add(x, b, x, b + L);
      add(r, b, r + L, b), add(r, b, r, b + L);
    }
  } else if (style === 'edges') {
    const out = sheet.bleed + MARK_OFFSET;
    const cutX = [...new Set(xs.flatMap((x) => [x, x + slide.width]).map(round))];
    const cutY = [...new Set(ys.flatMap((y) => [y, y + slide.height]).map(round))];
    const gridTop = top + sheet.bleed - out;
    const gridBottom = top + gridH - sheet.bleed + out;
    const gridLeft = left + sheet.bleed - out;
    const gridRight = left + gridW - sheet.bleed + out;
    for (const x of cutX) marks.push([x, gridTop - MARK, x, gridTop], [x, gridBottom, x, gridBottom + MARK]);
    for (const y of cutY) marks.push([gridLeft - MARK, y, gridLeft, y], [gridRight, y, gridRight + MARK, y]);
  }
  return { paper, columns, rows, perPage: columns * rows, cells, marks };
}

/** Read a paper: a name (`a4`, `letter`, …) or `WxH` with an optional unit (`210x297mm`, `8.5x11in`; points by default). */
export function parsePaper(text: string): Sheet['paper'] | null {
  const name = text.trim().toLowerCase();
  if (name in PAPER_SIZES) return name as PaperName;
  const m = /^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*([a-z]*)$/.exec(name);
  if (!m) return null;
  const unit = m[3] || 'pt';
  if (!isUnit(unit)) return null;
  const width = toPt(Number(m[1]), unit);
  const height = toPt(Number(m[2]), unit);
  return width > 0 && height > 0 ? { width, height } : null;
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
