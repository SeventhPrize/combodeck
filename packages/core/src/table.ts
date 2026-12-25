/**
 * Tables (decision 0013): grid editing that keeps merged cells consistent, the shorthand scripts
 * and LLMs may write, and live tables (CSV/TSV → formatted rows). Pure functions, no DOM.
 */
import { docFromPlainText, plainText } from './richtext.ts';
import { markdownToDoc } from './markdown.ts';
import {
  type LiveColumn,
  type LiveTable,
  type RichDoc,
  type RichNode,
  type TableCell,
  type TableColumn,
  type TableObject,
  type TableRow,
} from './schema.ts';

/** A merged (or single) cell: anchor row/column and how many rows/columns it covers. */
export interface CellRegion {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

const emptyCellDoc = (): RichDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const emptyCell = (): TableCell => ({ content: emptyCellDoc() });

export const sumWidths = (cols: readonly TableColumn[]): number => cols.reduce((s, c) => s + c.width, 0);
export const sumHeights = (rows: readonly TableRow[]): number => rows.reduce((s, r) => s + r.height, 0);

/** Every merged cell (span > 1) of the table. */
export function mergedRegions(t: Pick<TableObject, 'rows'>): CellRegion[] {
  const out: CellRegion[] = [];
  t.rows.forEach((row, r) =>
    row.cells.forEach((cell, c) => {
      if (cell && ((cell.rowSpan ?? 1) > 1 || (cell.colSpan ?? 1) > 1)) out.push({ row: r, col: c, rowSpan: cell.rowSpan ?? 1, colSpan: cell.colSpan ?? 1 });
    }),
  );
  return out;
}

/** The cell that shows at (row, col): itself, or the merged cell covering it. */
export function cellAnchor(t: Pick<TableObject, 'rows'>, row: number, col: number): CellRegion {
  for (const m of mergedRegions(t)) {
    if (row >= m.row && row < m.row + m.rowSpan && col >= m.col && col < m.col + m.colSpan) return m;
  }
  return { row, col, rowSpan: 1, colSpan: 1 };
}

/** Rewrite spans and nulls from `regions` (cells outside every region keep their content, nulls become empty cells). */
function applyRegions(rows: TableRow[], regions: readonly CellRegion[]): TableRow[] {
  const unspanned = (c: TableCell): TableCell => {
    const { rowSpan: _r, colSpan: _c, ...rest } = c;
    return rest;
  };
  const out = rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c ? unspanned(c) : c)) }));
  const covered = new Set<string>();
  for (const m of regions) {
    for (let i = m.row; i < m.row + m.rowSpan; i++) for (let j = m.col; j < m.col + m.colSpan; j++) if (i !== m.row || j !== m.col) covered.add(`${i},${j}`);
  }
  for (let r = 0; r < out.length; r++) {
    const cells = out[r]!.cells;
    for (let c = 0; c < cells.length; c++) {
      if (covered.has(`${r},${c}`)) cells[c] = null;
      else if (cells[c] === null) cells[c] = emptyCell();
    }
  }
  for (const m of regions) {
    const cell = out[m.row]!.cells[m.col]!;
    if (m.rowSpan > 1) cell.rowSpan = m.rowSpan;
    if (m.colSpan > 1) cell.colSpan = m.colSpan;
  }
  return out;
}

function withSize(t: TableObject, columns: TableColumn[], rows: TableRow[]): TableObject {
  return { ...t, columns, rows, width: sumWidths(columns), height: sumHeights(rows) };
}

/** Insert `count` empty rows before row `at` (0…rows); merged cells spanning the gap grow. */
export function insertRows(t: TableObject, at: number, count = 1): TableObject {
  const n = t.rows.length;
  if (at < 0 || at > n) throw new Error(`row ${at} is outside the table (0–${n})`);
  const like = t.rows[Math.min(at, n - 1)]!;
  const fresh = Array.from({ length: count }, () => ({ height: like.height, cells: t.columns.map(() => emptyCell() as TableCell | null) }));
  const rows = [...t.rows.slice(0, at), ...fresh, ...t.rows.slice(at)];
  const regions = mergedRegions(t).map((m) =>
    m.row >= at ? { ...m, row: m.row + count } : m.row + m.rowSpan > at ? { ...m, rowSpan: m.rowSpan + count } : m,
  );
  return withSize(t, t.columns, applyRegions(rows, regions));
}

/** Insert `count` empty columns before column `at` (0…columns); new columns copy the width of a neighbour. */
export function insertColumns(t: TableObject, at: number, count = 1, width?: number): TableObject {
  const n = t.columns.length;
  if (at < 0 || at > n) throw new Error(`column ${at} is outside the table (0–${n})`);
  const like = t.columns[Math.min(at, n - 1)]!;
  const fresh: TableColumn[] = Array.from({ length: count }, () => ({ width: width ?? like.width, align: like.align }));
  const columns = [...t.columns.slice(0, at), ...fresh, ...t.columns.slice(at)];
  const rows = t.rows.map((r) => ({ ...r, cells: [...r.cells.slice(0, at), ...fresh.map(() => emptyCell() as TableCell | null), ...r.cells.slice(at)] }));
  const regions = mergedRegions(t).map((m) =>
    m.col >= at ? { ...m, col: m.col + count } : m.col + m.colSpan > at ? { ...m, colSpan: m.colSpan + count } : m,
  );
  return withSize(t, columns, applyRegions(rows, regions));
}

/** Delete rows (indices); a merged cell anchored in a deleted row moves its content to the next row it covers. */
export function deleteRows(t: TableObject, indices: readonly number[]): TableObject {
  const gone = new Set(indices);
  for (const i of gone) if (i < 0 || i >= t.rows.length) throw new Error(`no row ${i}`);
  if (gone.size >= t.rows.length) throw new Error('a table keeps at least one row');
  const rows = t.rows.map((r) => ({ ...r, cells: [...r.cells] }));
  const regions: CellRegion[] = [];
  for (const m of mergedRegions(t)) {
    const kept = Array.from({ length: m.rowSpan }, (_, k) => m.row + k).filter((i) => !gone.has(i));
    if (kept.length === 0) continue;
    if (gone.has(m.row)) rows[kept[0]!]!.cells[m.col] = { ...t.rows[m.row]!.cells[m.col]! }; // content moves down
    regions.push({ ...m, row: kept[0]!, rowSpan: kept.length });
  }
  const index = (i: number) => i - [...gone].filter((g) => g < i).length;
  const remaining = rows.filter((_, i) => !gone.has(i));
  return withSize(t, t.columns, applyRegions(remaining, regions.map((m) => ({ ...m, row: index(m.row) }))));
}

/** Delete columns (indices); a merged cell anchored in a deleted column moves its content right. */
export function deleteColumns(t: TableObject, indices: readonly number[]): TableObject {
  const gone = new Set(indices);
  for (const i of gone) if (i < 0 || i >= t.columns.length) throw new Error(`no column ${i}`);
  if (gone.size >= t.columns.length) throw new Error('a table keeps at least one column');
  const rows = t.rows.map((r) => ({ ...r, cells: [...r.cells] }));
  const regions: CellRegion[] = [];
  for (const m of mergedRegions(t)) {
    const kept = Array.from({ length: m.colSpan }, (_, k) => m.col + k).filter((i) => !gone.has(i));
    if (kept.length === 0) continue;
    if (gone.has(m.col)) rows[m.row]!.cells[kept[0]!] = { ...t.rows[m.row]!.cells[m.col]! };
    regions.push({ ...m, col: kept[0]!, colSpan: kept.length });
  }
  const index = (i: number) => i - [...gone].filter((g) => g < i).length;
  const columns = t.columns.filter((_, i) => !gone.has(i));
  const remaining = rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => !gone.has(i)) }));
  return withSize(t, columns, applyRegions(remaining, regions.map((m) => ({ ...m, col: index(m.col) }))));
}

/** Blocks of a cell's content, without a lone empty paragraph. */
function blocks(cell: TableCell | null | undefined): RichNode[] {
  const content = cell?.content.content ?? [];
  return content.length === 1 && content[0]!.type === 'paragraph' && !content[0]!.content?.length ? [] : content;
}

/**
 * Merge the rectangle (row, col, rowSpan × colSpan) into one cell; merged cells it touches are
 * absorbed whole. The contents of non-empty cells are kept, one after the other.
 */
export function mergeCells(t: TableObject, row: number, col: number, rowSpan: number, colSpan: number): TableObject {
  let r0 = row;
  let c0 = col;
  let r1 = row + rowSpan - 1;
  let c1 = col + colSpan - 1;
  if (r0 < 0 || c0 < 0 || r1 >= t.rows.length || c1 >= t.columns.length || rowSpan < 1 || colSpan < 1) throw new Error('the cells to merge are outside the table');
  // Grow the rectangle until no merged cell sticks out of it.
  for (let changed = true; changed; ) {
    changed = false;
    for (const m of mergedRegions(t)) {
      const overlaps = m.row <= r1 && m.row + m.rowSpan - 1 >= r0 && m.col <= c1 && m.col + m.colSpan - 1 >= c0;
      if (!overlaps) continue;
      const [a, b, c, d] = [Math.min(r0, m.row), Math.min(c0, m.col), Math.max(r1, m.row + m.rowSpan - 1), Math.max(c1, m.col + m.colSpan - 1)];
      if (a !== r0 || b !== c0 || c !== r1 || d !== c1) {
        [r0, c0, r1, c1] = [a, b, c, d];
        changed = true;
      }
    }
  }
  const parts: RichNode[] = [];
  for (let i = r0; i <= r1; i++) for (let j = c0; j <= c1; j++) parts.push(...blocks(t.rows[i]!.cells[j]));
  const rows = t.rows.map((r) => ({ ...r, cells: [...r.cells] }));
  const anchor = t.rows[r0]!.cells[c0] ?? emptyCell();
  rows[r0]!.cells[c0] = { ...anchor, content: { type: 'doc', content: parts.length ? parts : [{ type: 'paragraph' }] } };
  const regions = mergedRegions(t).filter((m) => m.row > r1 || m.row + m.rowSpan - 1 < r0 || m.col > c1 || m.col + m.colSpan - 1 < c0);
  regions.push({ row: r0, col: c0, rowSpan: r1 - r0 + 1, colSpan: c1 - c0 + 1 });
  return { ...t, rows: applyRegions(rows, regions) };
}

/** Split the merged cell at (row, col) back into single cells (the content stays in the first). */
export function splitCell(t: TableObject, row: number, col: number): TableObject {
  const a = cellAnchor(t, row, col);
  const regions = mergedRegions(t).filter((m) => m.row !== a.row || m.col !== a.col);
  return { ...t, rows: applyRegions(t.rows.map((r) => ({ ...r, cells: [...r.cells] })), regions) };
}

/** Set a cell's content (a covered position edits the merged cell that covers it). */
export function setCellContent(t: TableObject, row: number, col: number, content: RichDoc): TableObject {
  if (row < 0 || row >= t.rows.length || col < 0 || col >= t.columns.length) throw new Error(`no cell (${row}, ${col})`);
  const a = cellAnchor(t, row, col);
  const rows = t.rows.map((r, i) => (i === a.row ? { ...r, cells: r.cells.map((c, j) => (j === a.col ? { ...c!, content } : c)) } : r));
  return { ...t, rows };
}

/** Change one column's width; the table grows or shrinks with it. */
export function setColumnWidth(t: TableObject, col: number, width: number): TableObject {
  if (col < 0 || col >= t.columns.length) throw new Error(`no column ${col}`);
  const columns = t.columns.map((c, i) => (i === col ? { ...c, width } : c));
  return withSize(t, columns, t.rows);
}

// --- shorthand -----------------------------------------------------------------------------------

const DEFAULT_COLUMN_WIDTH = 120;
const DEFAULT_ROW_HEIGHT = 24;

function cellFrom(v: unknown): unknown {
  if (v === null) return null;
  if (typeof v === 'string' || typeof v === 'number') return { content: markdownToDoc(String(v)) };
  if (typeof v === 'object' && typeof (v as Record<string, unknown>)['content'] === 'string') {
    return { ...(v as object), content: markdownToDoc((v as Record<string, string>)['content']!) };
  }
  return v;
}

/**
 * Table shorthand for scripts and LLMs: `data` (rows of strings or numbers) or rows given as plain
 * lists; cells as strings (`$…$` for math); `columns` as a count or with widths left out; rows
 * without a height; `width` / `height` left out (the sums). With `width` but no column widths,
 * the columns share it equally.
 */
export function expandTableShorthand(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  // A live table may be given without rows: it gets one empty row until it is refreshed.
  if (out['live'] !== undefined && out['rows'] === undefined && out['data'] === undefined) out['data'] = [[]];
  if (Array.isArray(out['data'])) {
    out['rows'] = out['data'];
    delete out['data'];
  }
  const rawRows = Array.isArray(out['rows']) ? (out['rows'] as unknown[]) : [];
  const rows = rawRows.map((r) => {
    const row: Record<string, unknown> = Array.isArray(r) ? { cells: r } : { ...(r as Record<string, unknown>) };
    if (Array.isArray(row['cells'])) row['cells'] = (row['cells'] as unknown[]).map(cellFrom);
    if (row['height'] === undefined) row['height'] = DEFAULT_ROW_HEIGHT;
    return row;
  });
  if (rawRows.length) out['rows'] = rows;
  const ncols =
    typeof out['columns'] === 'number'
      ? out['columns']
      : Array.isArray(out['columns'])
        ? out['columns'].length
        : Math.max(1, ...rows.map((r) => (Array.isArray(r['cells']) ? (r['cells'] as unknown[]).length : 0)));
  const given: Record<string, unknown>[] = Array.isArray(out['columns']) ? (out['columns'] as Record<string, unknown>[]) : Array.from({ length: ncols }, () => ({}));
  const known = given.reduce<number>((s, c) => s + (typeof c['width'] === 'number' ? c['width'] : 0), 0);
  const unknown = given.filter((c) => typeof c['width'] !== 'number').length;
  const each = unknown === 0 ? 0 : typeof out['width'] === 'number' ? Math.max(1, (out['width'] - known) / unknown) : DEFAULT_COLUMN_WIDTH;
  out['columns'] = given.map((c) => (typeof c['width'] === 'number' ? c : { ...c, width: each }));
  // Rows given with fewer cells than columns are padded.
  for (const r of rows) {
    const cells = r['cells'];
    if (Array.isArray(cells) && cells.length < ncols) r['cells'] = [...cells, ...Array.from({ length: ncols - cells.length }, () => ({ content: emptyCellDoc() }))];
  }
  out['width'] = (out['columns'] as { width: number }[]).reduce((s, c) => s + c.width, 0);
  if (typeof out['height'] !== 'number' || rawRows.length) out['height'] = rows.reduce((s, r) => s + (r['height'] as number), 0);
  if (out['x'] === undefined) out['x'] = 0;
  if (out['y'] === undefined) out['y'] = 0;
  return out;
}

/** A new empty table of `rows` × `cols` at (x, y), `width` wide. */
export function emptyTable(x: number, y: number, width: number, rows: number, cols: number, rowHeight = DEFAULT_ROW_HEIGHT): Record<string, unknown> {
  return expandTableShorthand({
    type: 'table',
    x,
    y,
    width,
    rows: Array.from({ length: rows }, () => ({ height: rowHeight, cells: Array.from({ length: cols }, () => '') })),
  });
}

// --- live tables ---------------------------------------------------------------------------------

/** Parse CSV/TSV text (RFC 4180 quoting, CRLF or LF, a leading BOM ignored). */
export function parseDelimited(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/**
 * A data file's text as a grid whose first row names the columns (M20): CSV or TSV by `delimiter`
 * (default: tab for `.tsv`, else comma), or JSON for `.json`. `pointer` (a JSON Pointer such as
 * `/runs`) picks the table inside a JSON file.
 */
export function dataGrid(text: string, path: string, delimiter?: string, pointer?: string): string[][] {
  if (!/\.json$/i.test(path)) return parseDelimited(text, delimiter ?? (/\.tsv$/i.test(path) ? '\t' : ','));
  let data: unknown;
  try {
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) {
    throw new Error(`${path} is not valid JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  if (pointer) {
    const found = jsonPointer(data, pointer);
    if (found === undefined) throw new Error(`${path} has nothing at ${pointer}`);
    data = found;
  }
  return jsonGrid(data, `${path}${pointer ?? ''}`);
}

/** The value at JSON Pointer `pointer` (RFC 6901: `/a/0/b`, `~1` for `/`, `~0` for `~`), or undefined. */
export function jsonPointer(data: unknown, pointer: string): unknown {
  if (pointer === '' || pointer === '/') return data;
  let at: unknown = data;
  for (const raw of pointer.replace(/^\//, '').split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(at)) at = /^\d+$/.test(key) ? at[Number(key)] : undefined;
    else if (at !== null && typeof at === 'object') at = Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : undefined;
    else return undefined;
    if (at === undefined) return undefined;
  }
  return at;
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const jsonCell = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * The table shapes a JSON file may hold: a list of records (`[{"a": 1}, …]`, pandas
 * `orient="records"`), columns (`{"a": [1, 2]}`, `orient="list"`), pandas `orient="split"`
 * (`{"columns": […], "data": [[…]]}`), or a list of rows whose first row names the columns.
 */
function jsonGrid(data: unknown, where: string): string[][] {
  if (Array.isArray(data)) {
    if (data.length === 0) return [];
    if (data.every(isRecord)) {
      const columns = [...new Set(data.flatMap((r) => Object.keys(r)))];
      return [columns, ...data.map((r) => columns.map((c) => jsonCell(r[c])))];
    }
    if (data.every(Array.isArray)) return data.map((r) => r.map(jsonCell));
  } else if (isRecord(data)) {
    if (Array.isArray(data['columns']) && Array.isArray(data['data']) && data['data'].every(Array.isArray)) {
      return [data['columns'].map(jsonCell), ...data['data'].map((r) => r.map(jsonCell))];
    }
    const values = Object.values(data);
    if (values.length > 0 && values.every(Array.isArray)) {
      const columns = Object.keys(data);
      const n = Math.max(...values.map((v) => v.length));
      return [columns, ...Array.from({ length: n }, (_, i) => columns.map((c) => jsonCell((data[c] as unknown[])[i])))];
    }
  }
  throw new Error(`${where} is not a table: use a list of records, an object of columns, or {"columns": […], "data": […]}`);
}

/** The delimiter a live table uses: its own, else tab for `.tsv`, else comma. */
export function liveDelimiter(live: Pick<LiveTable, 'path' | 'delimiter'>): string {
  return live.delimiter ?? (/\.tsv$/i.test(live.path) ? '\t' : ',');
}

const MINUS = '\u2212';

function asNumber(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.trim();
  if (t === '' || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?%?$/.test(t)) return null;
  const v = Number(t.endsWith('%') ? t.slice(0, -1) : t) / (t.endsWith('%') ? 100 : 1);
  return Number.isFinite(v) ? v : null;
}

function groupThousands(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Digits after the point needed to show `v` (at most `max`). */
function decimalsNeeded(v: number, max = 3): number {
  for (let d = 0; d < max; d++) if (Math.abs(Number(v.toFixed(d)) - v) < 1e-9 * Math.max(1, Math.abs(v))) return d;
  return max;
}

interface NumberStyle {
  format: LiveColumn['format'];
  decimals: number;
  thousands: boolean;
}

/** A number as cell text (`$…$` math for scientific notation). */
export function formatNumber(v: number, s: NumberStyle): string {
  if (s.format === 'scientific') {
    if (v === 0) return (0).toFixed(s.decimals);
    const [mant, exp] = v.toExponential(s.decimals).split('e') as [string, string];
    const e = Number(exp);
    return `$${mant} \\times 10^{${e}}$`;
  }
  const scaled = s.format === 'percent' ? v * 100 : v;
  let text = Math.abs(scaled).toFixed(s.decimals);
  if (s.thousands) {
    const [int, frac] = text.split('.') as [string, string | undefined];
    text = frac === undefined ? groupThousands(int) : `${groupThousands(int)}.${frac}`;
  }
  const sign = scaled < 0 && Number(text.replace(/,/g, '')) !== 0 ? MINUS : '';
  return `${sign}${text}${s.format === 'percent' ? '%' : ''}`;
}

/** The rows of a live table after its filter, sort and limit. */
function selectRows(live: LiveTable, header: string[], body: string[][]): string[][] {
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`no column "${name}" in ${live.path} (columns: ${header.join(', ')})`);
    return i;
  };
  let rows = body;
  for (const f of live.filter ?? []) {
    const i = col(f.column);
    rows = rows.filter((r) => {
      const a = asNumber(r[i]);
      const b = typeof f.value === 'number' ? f.value : asNumber(f.value);
      const cmp = a !== null && b !== null ? a - b : (r[i] ?? '').localeCompare(String(f.value));
      switch (f.op) {
        case '==':
          return a !== null && b !== null ? a === b : (r[i] ?? '') === String(f.value);
        case '!=':
          return a !== null && b !== null ? a !== b : (r[i] ?? '') !== String(f.value);
        case '<':
          return cmp < 0;
        case '<=':
          return cmp <= 0;
        case '>':
          return cmp > 0;
        case '>=':
          return cmp >= 0;
      }
    });
  }
  if (live.sort) {
    const i = col(live.sort.column);
    const dir = live.sort.descending ? -1 : 1;
    rows = [...rows].sort((p, q) => {
      const a = asNumber(p[i]);
      const b = asNumber(q[i]);
      if (a === null && b === null) return dir * (p[i] ?? '').localeCompare(q[i] ?? '');
      if (a === null) return 1; // missing values last
      if (b === null) return -1;
      return dir * (a - b);
    });
  }
  return live.limit !== undefined ? rows.slice(0, live.limit) : rows;
}

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
function mix(low: string, high: string, t: number): string {
  const a = hexToRgb(low);
  const b = hexToRgb(high);
  return `#${a.map((x, i) => Math.round(x + (b[i]! - x) * t).toString(16).padStart(2, '0')).join('')}`;
}

function textDoc(text: string, marks?: RichNode['marks']): RichDoc {
  const doc = docFromPlainText(text);
  if (!marks?.length) return doc;
  const mark = (n: RichNode): RichNode =>
    n.type === 'text' ? { ...n, marks: [...(n.marks ?? []), ...marks] } : n.content ? { ...n, content: n.content.map(mark) } : n;
  return mark(doc) as RichDoc;
}

/**
 * Rebuild a live table's rows and columns from the file's text (SCOPE §6.9). Settings are keyed
 * by column name, so new columns in the file do not shift formatting. Throws (with a readable
 * message) when the file does not have what the settings name; the caller keeps the last good rows.
 */
export function refreshLiveTable(t: TableObject, text: string): TableObject {
  const live = t.live;
  if (!live) throw new Error('not a live table');
  const all = dataGrid(text, live.path, live.delimiter, live.pointer);
  if (all.length === 0) throw new Error(`${live.path} is empty`);
  const header = all[0]!.map((h) => h.trim());
  const body = all.slice(1);
  const specs: LiveColumn[] = live.columns ?? header.map((name) => ({ name, format: 'auto', thousands: false, second: false }));
  const index = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`no column "${name}" in ${live.path} (columns: ${header.join(', ')})`);
    return i;
  };
  const shown = selectRows(live, header, body);
  const prevWidth = new Map(t.columns.map((c, i) => [c.key ?? `#${i}`, c.width]));
  const fallbackWidth = t.width / Math.max(1, specs.length);
  const columns: TableColumn[] = [];
  const cellsByColumn: TableCell[][] = [];
  for (const spec of specs) {
    const i = index(spec.name);
    const si = spec.std !== undefined ? index(spec.std) : -1;
    const values = shown.map((r) => asNumber(r[i]));
    const stds = shown.map((r) => (si >= 0 ? asNumber(r[si]) : null));
    const numeric = values.some((v) => v !== null) && shown.every((r, k) => values[k] !== null || (r[i] ?? '').trim() === '');
    const decimals =
      spec.decimals ??
      (spec.format === 'percent'
        ? 1
        : spec.format === 'scientific'
          ? 2
          : si >= 0 && stds.some((s) => s !== null && s > 0)
            ? Math.max(0, Math.min(6, 1 - Math.floor(Math.log10(Math.max(...stds.filter((s): s is number => s !== null && s > 0))))))
            : Math.max(0, ...values.filter((v): v is number => v !== null).map((v) => decimalsNeeded(v))));
    const style: NumberStyle = { format: spec.format, decimals, thousands: spec.thousands };
    // Best and second best (by value, among distinct values).
    const distinct = [...new Set(values.filter((v): v is number => v !== null))].sort((a, b) => (spec.best === 'min' ? a - b : b - a));
    const best = spec.best ? distinct[0] : undefined;
    const second = spec.best && spec.second ? distinct[1] : undefined;
    const nums = values.filter((v): v is number => v !== null);
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    cellsByColumn.push(
      shown.map((r, k) => {
        const v = values[k] ?? null;
        const raw = (r[i] ?? '').trim();
        if (v === null && raw === '') return { content: textDoc(live.missing) };
        if (v === null || !numeric) return { content: textDoc(raw) };
        const s = stds[k];
        const text = s !== null && s !== undefined ? `${formatNumber(v, style)} \u00b1 ${formatNumber(s, style)}` : formatNumber(v, style);
        const marks = v === best ? [{ type: 'bold' }] : v === second ? [{ type: 'underline' }] : undefined;
        const cell: TableCell = { content: textDoc(text, marks) };
        if (spec.colorScale && hi > lo) cell.fill = mix(spec.colorScale.low, spec.colorScale.high, (v - lo) / (hi - lo));
        return cell;
      }),
    );
    columns.push({ width: spec.width ?? prevWidth.get(spec.name) ?? fallbackWidth, align: spec.align ?? (numeric ? 'decimal' : 'left'), key: spec.name });
  }
  const headerHeight = t.rows[0]?.height ?? DEFAULT_ROW_HEIGHT;
  const bodyHeight = t.rows[1]?.height ?? headerHeight;
  const rows: TableRow[] = [
    {
      height: headerHeight,
      cells: specs.map((s, j): TableCell => {
        const cell: TableCell = { content: textDoc(s.label ?? s.name) };
        if (columns[j]!.align === 'decimal') cell.align = 'center'; // a header does not line up on a point
        return cell;
      }),
    },
    ...shown.map((_, k) => ({ height: bodyHeight, cells: cellsByColumn.map((col) => col[k]!) as (TableCell | null)[] })),
  ];
  return withSize(t, columns, rows);
}

/** Plain text of every cell, row by row (for tests, search and export). */
export function tableText(t: Pick<TableObject, 'rows'>): string[][] {
  return t.rows.map((r) => r.cells.map((c) => (c ? plainText(c.content) : '')));
}
