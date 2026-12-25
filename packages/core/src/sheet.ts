/**
 * Print sheets (decision 0024): slides laid out N-up on paper, for cards, handouts and badges made
 * with a data merge. Each slide keeps its exact size (no scaling, so a 63 × 88 mm card prints at
 * 63 × 88 mm); `bleed` extends each slide's drawing past its edges (what is beyond the edge shows,
 * on the slide's background), and crop marks outside the grid show where to cut. Pure geometry.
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

export const SheetSchema = z.strictObject({
  /** A paper name, or a size in points. */
  paper: z.union([z.enum(Object.keys(PAPER_SIZES) as [PaperName, ...PaperName[]]), z.strictObject({ width: z.number().positive(), height: z.number().positive() })]).default('a4'),
  landscape: z.boolean().default(false),
  /** Blank border around the grid, in points (crop marks go in it). */
  margin: z.number().nonnegative().default(36),
  /** Space between neighbouring slides' bleed edges, in points. */
  gap: z.number().nonnegative().default(0),
  /** How far each slide's drawing extends past its edges, in points (3 mm ≈ 8.5 pt is usual). */
  bleed: z.number().nonnegative().default(0),
  /** Crop marks at the slide edges, outside the grid. */
  marks: z.boolean().default(true),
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

/** Length of a crop mark, and its distance from the bleed edge. */
const MARK = 12;
const MARK_OFFSET = 3;

/** How `slide`-sized slides lie on the sheet's paper, centred; throws if not even one fits. */
export function sheetLayout(slide: { width: number; height: number }, sheet: Sheet): SheetLayout {
  const base = typeof sheet.paper === 'string' ? PAPER_SIZES[sheet.paper] : sheet.paper;
  const paper = sheet.landscape ? { width: Math.max(base.width, base.height), height: Math.min(base.width, base.height) } : { width: Math.min(base.width, base.height), height: Math.max(base.width, base.height) };
  const cellW = slide.width + 2 * sheet.bleed;
  const cellH = slide.height + 2 * sheet.bleed;
  const availW = paper.width - 2 * sheet.margin;
  const availH = paper.height - 2 * sheet.margin;
  const columns = Math.floor((availW + sheet.gap + 1e-6) / (cellW + sheet.gap));
  const rows = Math.floor((availH + sheet.gap + 1e-6) / (cellH + sheet.gap));
  if (columns < 1 || rows < 1) {
    throw new Error(`a ${round(slide.width)} × ${round(slide.height)} pt slide with ${round(sheet.bleed)} pt bleed does not fit on ${round(paper.width)} × ${round(paper.height)} pt paper inside ${round(sheet.margin)} pt margins`);
  }
  const gridW = columns * cellW + (columns - 1) * sheet.gap;
  const gridH = rows * cellH + (rows - 1) * sheet.gap;
  const left = (paper.width - gridW) / 2;
  const top = (paper.height - gridH) / 2;
  const xs = Array.from({ length: columns }, (_, c) => left + c * (cellW + sheet.gap) + sheet.bleed);
  const ys = Array.from({ length: rows }, (_, r) => top + r * (cellH + sheet.gap) + sheet.bleed);
  const cells = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const marks: [number, number, number, number][] = [];
  if (sheet.marks) {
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
