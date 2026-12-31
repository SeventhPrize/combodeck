/**
 * Table editing for the ribbon, keys and canvas (decision 0013). Every change is a core `table.*`
 * command; the cell cursor (`state.cell`) says which cell, row or column they act on.
 */
import { cellAnchor, emptyTable, type ColumnAlign, type ColumnRule, type TableBorders, type TableObject, type TableVerticals } from '@combodeck/core';
import { dispatch, notify, select, selectCell, startEditing, useEditor, type EditorState } from './store.ts';
import { applyTableText, refreshLiveTable } from '../table/liveTables.ts';

const state = () => useEditor.getState();

/** The selected table, if exactly one table is selected. */
export function selectedTable(s: EditorState = state()): TableObject | null {
  if (s.selection.length !== 1) return null;
  const o = s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects.find((x) => x.id === s.selection[0]);
  return o?.type === 'table' ? o : null;
}

export const hasTable = (s: EditorState) => selectedTable(s) !== null;

/** The cell range the cursor covers (rows r0…r1, columns c0…c1), default the first cell. */
export function cellRange(s: EditorState = state()): { r0: number; c0: number; r1: number; c1: number } {
  const c = s.cell ?? { row: 0, col: 0, row2: 0, col2: 0 };
  return { r0: Math.min(c.row, c.row2), c0: Math.min(c.col, c.col2), r1: Math.max(c.row, c.row2), c1: Math.max(c.col, c.col2) };
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function run(id: string, args: Record<string, unknown>, label?: string): void {
  const s = state();
  const t = selectedTable(s);
  if (t && s.currentSlideId) dispatch(id, { slide: s.currentSlideId, id: t.id, ...args }, label ? { label } : {});
}

/** Insert an empty `rows` × `cols` table in the middle of the slide and select it. */
export function insertTable(rows = 3, cols = 3): void {
  const s = state();
  if (!s.currentSlideId) return;
  const { width: W, height: H } = s.deck.slideSize;
  const width = Math.min(W * 0.7, 140 * cols);
  const height = 24 * rows;
  const object = emptyTable((W - width) / 2, Math.max(0, (H - height) / 2), width, rows, cols);
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert Table' });
  if (r) {
    select([r.id]);
    selectCell(0, 0);
  }
}

/** Insert a live table that follows a CSV/TSV file (SCOPE §6.9). */
export async function insertLiveTable(absPath?: string): Promise<void> {
  const s = state();
  if (!s.currentSlideId) return;
  const bridge = window.combodeck.table;
  try {
    const path = absPath ?? (await bridge.choose());
    if (!path) return;
    const file = await bridge.read(path);
    const { width: W } = s.deck.slideSize;
    const width = W * 0.7;
    const object = { ...emptyTable((W - width) / 2, 120, width, 1, 1), live: { path: file.path }, style: { borders: 'booktabs' } };
    const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert Live Table' });
    if (!r) return;
    applyTableText(r.id, file.text); // rows at once; the watcher keeps them up to date
    select([r.id]);
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e), 'error');
  }
}

/** Start typing in cell (row, col) of the selected table. */
export function editCell(row: number, col: number, caret: { x: number; y: number } | null = null): void {
  const t = selectedTable();
  if (!t) return;
  const a = cellAnchor(t, row, col);
  selectCell(a.row, a.col);
  startEditing(t.id, caret);
}

/** Move the cell cursor to the next (or previous) cell in reading order; Tab past the last cell adds a row. */
export function moveCell(direction: 1 | -1): void {
  const s = state();
  const t = selectedTable(s);
  if (!t) return;
  const anchors: [number, number][] = [];
  t.rows.forEach((row, r) => row.cells.forEach((cell, c) => cell && anchors.push([r, c])));
  const here = cellAnchor(t, s.cell?.row ?? 0, s.cell?.col ?? 0);
  const i = anchors.findIndex(([r, c]) => r === here.row && c === here.col);
  const next = anchors[i + direction];
  if (next) {
    selectCell(next[0], next[1]);
    return;
  }
  if (direction === 1) {
    run('table.insertRows', { at: t.rows.length });
    selectCell(t.rows.length, 0);
  }
}

export function insertRow(below: boolean): void {
  const { r0, r1 } = cellRange();
  const cell = state().cell;
  run('table.insertRows', { at: below ? r1 + 1 : r0 }, below ? 'Insert Row Below' : 'Insert Row Above');
  if (!below && cell) selectCell(cell.row + 1, cell.col); // the cursor stays on its cell
}

export function insertColumn(right: boolean): void {
  const { c0, c1 } = cellRange();
  run('table.insertColumns', { at: right ? c1 + 1 : c0 }, right ? 'Insert Column Right' : 'Insert Column Left');
}

export function deleteRows(): void {
  const t = selectedTable();
  if (!t) return;
  const { r0, r1 } = cellRange();
  if (r1 - r0 + 1 >= t.rows.length) {
    // Deleting every row deletes the table, as in PowerPoint.
    dispatch('object.delete', { slide: state().currentSlideId, ids: [t.id] }, { label: 'Delete Table' });
    return;
  }
  run('table.deleteRows', { rows: range(r0, r1) }, 'Delete Rows');
  selectCell(Math.min(r0, t.rows.length - (r1 - r0 + 1) - 1), state().cell?.col ?? 0);
}

export function deleteColumns(): void {
  const t = selectedTable();
  if (!t) return;
  const { c0, c1 } = cellRange();
  if (c1 - c0 + 1 >= t.columns.length) {
    dispatch('object.delete', { slide: state().currentSlideId, ids: [t.id] }, { label: 'Delete Table' });
    return;
  }
  run('table.deleteColumns', { columns: range(c0, c1) }, 'Delete Columns');
  selectCell(state().cell?.row ?? 0, Math.min(c0, t.columns.length - (c1 - c0 + 1) - 1));
}

export function mergeCells(): void {
  const { r0, c0, r1, c1 } = cellRange();
  run('table.merge', { row: r0, col: c0, rowSpan: r1 - r0 + 1, colSpan: c1 - c0 + 1 });
  selectCell(r0, c0);
}

export function splitCell(): void {
  const { r0, c0 } = cellRange();
  run('table.split', { row: r0, col: c0 });
}

/** Can the cursor's range be merged (more than one cell)? Can its cell be split (a merged cell)? */
export const canMerge = (s: EditorState) => {
  if (!hasTable(s) || !s.cell) return false;
  const { r0, c0, r1, c1 } = cellRange(s);
  return r1 > r0 || c1 > c0;
};
export const canSplit = (s: EditorState) => {
  const t = selectedTable(s);
  if (!t || !s.cell) return false;
  const a = cellAnchor(t, s.cell.row, s.cell.col);
  return a.rowSpan > 1 || a.colSpan > 1;
};

export function toggleStyle(key: 'headerRow' | 'firstColumn' | 'bandedRows'): void {
  const s = state();
  const t = selectedTable(s);
  if (!t || !s.currentSlideId) return;
  dispatch('table.setStyle', { slide: s.currentSlideId, ids: [t.id], [key]: !t.style[key] });
}

export function setBorders(borders: TableBorders): void {
  const s = state();
  const t = selectedTable(s);
  if (!t || !s.currentSlideId) return;
  dispatch('table.setStyle', { slide: s.currentSlideId, ids: [t.id], borders });
}

/** Vertical lines of the selected table; null follows the border preset. */
export function setVerticals(verticals: TableVerticals | null): void {
  const s = state();
  const t = selectedTable(s);
  if (!t || !s.currentSlideId) return;
  dispatch('table.setStyle', { slide: s.currentSlideId, ids: [t.id], verticals }, { label: 'Vertical Lines' });
}

/** A vertical line beside the cursor's columns (null: none of their own). */
export function setColumnRule(rule: ColumnRule | null): void {
  const { c0, c1 } = cellRange();
  run('table.setColumns', { columns: range(c0, c1), rule }, 'Column Lines');
}

/** Align the cursor's columns. */
export function alignColumns(align: ColumnAlign): void {
  const { c0, c1 } = cellRange();
  run('table.setColumns', { columns: range(c0, c1), align }, 'Align Column');
}

/** The type of the selected cells (panel review): size, color, bold, italic; null follows the table style. */
export function formatCells(patch: { fontSize?: number | null; color?: string | null; bold?: boolean | null; italic?: boolean | null; fill?: string | null }, label: string): void {
  const { r0, c0, r1, c1 } = cellRange();
  const cells = range(r0, r1).flatMap((row) => range(c0, c1).map((col) => ({ row, col })));
  run('table.setCells', { cells, ...patch }, label);
}

/** The height of the selected cells' rows, in points. */
export function setRowHeights(height: number): void {
  const { r0, r1 } = cellRange();
  run('table.setRows', { rows: range(r0, r1), height }, 'Row height');
}

/** The width of the selected cells' columns, in points. */
export function setColumnWidths(width: number): void {
  const { c0, c1 } = cellRange();
  run('table.setColumns', { columns: range(c0, c1), width }, 'Column width');
}

/** Where the text sits in the selected cells (decision 0034): top, middle or bottom. */
export function valignCells(valign: 'top' | 'middle' | 'bottom'): void {
  const { r0, c0, r1, c1 } = cellRange();
  const cells = range(r0, r1).flatMap((row) => range(c0, c1).map((col) => ({ row, col })));
  run('table.setCells', { cells, valign }, 'Vertical alignment');
}

export function refreshSelectedTable(): void {
  const t = selectedTable();
  if (t?.live) refreshLiveTable(t.id);
}

export function freezeSelectedTable(frozen: boolean): void {
  const s = state();
  const t = selectedTable(s);
  if (!t?.live || !s.currentSlideId) return;
  dispatch('object.update', { slide: s.currentSlideId, id: t.id, props: { live: { ...t.live, frozen } } }, { label: frozen ? 'Freeze' : 'Follow file' });
}

/** Point the selected live table at another CSV or TSV file and read its rows now. */
export async function changeTableSource(): Promise<void> {
  const s = state();
  const t = selectedTable(s);
  if (!t?.live || !s.currentSlideId) return;
  try {
    const path = await window.combodeck.table.choose();
    if (!path) return;
    const file = await window.combodeck.table.read(path);
    dispatch('object.update', { slide: s.currentSlideId, id: t.id, props: { live: { ...t.live, path: file.path } } }, { label: 'Change Source' });
    applyTableText(t.id, file.text);
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e), 'error');
  }
}

/** Stop following the file; the table keeps its rows and becomes an ordinary table. */
export function makeTableStatic(): void {
  const s = state();
  const t = selectedTable(s);
  if (!t?.live || !s.currentSlideId) return;
  dispatch('object.update', { slide: s.currentSlideId, id: t.id, props: { live: undefined } }, { label: 'Convert to Static' });
}
