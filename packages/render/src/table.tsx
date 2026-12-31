/**
 * Tables (decision 0013) as an HTML `<table>` positioned like a text box: fixed column widths in
 * points, rows at least their stored height, cells holding rich text (math included). Borders come
 * from the style's preset; `decimal` columns line numbers up on their decimal point.
 */
import { alertColor, resolveColor, type TableVerticals, type ColumnAlign, type RichNode, type TableCell, type TableObject, type Theme } from '@combodeck/core';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { RichContent, RichNodes, fontStack } from './text.tsx';
import { useTheme } from './theme.tsx';

export const TABLE_CSS = `
.cd-table table { border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
.cd-table td { overflow: hidden; vertical-align: middle; box-sizing: border-box; }
.cd-table td p, .cd-table td h1, .cd-table td h2, .cd-table td h3 { margin: 0; }
.cd-table td ul, .cd-table td ol { margin: 0; padding-left: 1.1em; }
.cd-table td .cd-display-math { display: block; text-align: center; }
.cd-table .cd-dec { display: inline-block; white-space: nowrap; text-align: left; }
.cd-table .cd-dec > span { display: inline-block; }
`;

interface Edge {
  width: number;
}
interface CellBorders {
  top?: Edge;
  bottom?: Edge;
  left?: Edge;
  right?: Edge;
}

/** The vertical lines a border preset brings (`verticals` overrides them). */
function presetVerticals(borders: TableObject['style']['borders']): TableVerticals {
  return borders === 'all' ? 'all' : borders === 'outer' ? 'outer' : 'none';
}

/**
 * Which edges of the cell spanning rows r0…r1, columns c0…c1 carry a rule, and how heavy. Horizontal
 * rules come from the `borders` preset; vertical ones from `verticals` (else the preset) plus each
 * column's own `rule`.
 */
export function cellBorders(t: Pick<TableObject, 'style' | 'rows' | 'columns'>, r0: number, c0: number, r1: number, c1: number): CellBorders {
  const w = t.style.borderWidth;
  const R = t.rows.length - 1;
  const C = t.columns.length - 1;
  const rule = { width: w };
  const out: CellBorders = {};
  switch (t.style.borders) {
    case 'all':
    case 'horizontal':
      out.top = rule;
      out.bottom = rule;
      break;
    case 'outer':
      if (r0 === 0) out.top = rule;
      if (r1 === R) out.bottom = rule;
      break;
    case 'booktabs':
      if (r0 === 0) out.top = { width: w * 1.5 };
      if (r1 === R) out.bottom = { width: w * 1.5 };
      else if (t.style.headerRow && r1 === 0) out.bottom = { width: w * 0.75 };
      break;
    case 'none':
      break;
  }
  const v = t.style.verticals ?? presetVerticals(t.style.borders);
  const has = (c: number, side: 'left' | 'right') => {
    const r = t.columns[c]?.rule;
    return r === side || r === 'both';
  };
  const edgeLeft = c0 === 0 ? v === 'all' || v === 'outer' : v === 'all' || v === 'inner';
  const edgeRight = c1 === C ? v === 'all' || v === 'outer' : v === 'all' || v === 'inner';
  if (edgeLeft || has(c0, 'left') || (c0 > 0 && has(c0 - 1, 'right'))) out.left = rule;
  if (edgeRight || has(c1, 'right') || (c1 < C && has(c1 + 1, 'left'))) out.right = rule;
  return out;
}

function borderCss(b: CellBorders, color: string): CSSProperties {
  const side = (e: Edge | undefined) => (e && e.width > 0 ? `${e.width}pt solid ${color}` : 'none');
  return { borderTop: side(b.top), borderBottom: side(b.bottom), borderLeft: side(b.left), borderRight: side(b.right) };
}

/** Split inline nodes at the decimal point of their first number (marks kept); null if there is no number or there is math. */
export function splitAtDecimal(nodes: readonly RichNode[]): { left: RichNode[]; right: RichNode[]; leftLength: number; rightLength: number } | null {
  if (nodes.some((n) => n.type !== 'text')) return null;
  const text = nodes.map((n) => n.text ?? '').join('');
  const m = /[-+\u2212]?\d[\d,]*(\.\d*)?/.exec(text);
  if (!m) return null;
  const at = m[1] !== undefined ? m.index + m[0].length - m[1].length : m.index + m[0].length;
  const left: RichNode[] = [];
  const right: RichNode[] = [];
  let pos = 0;
  for (const n of nodes) {
    const s = n.text ?? '';
    const cut = Math.max(0, Math.min(s.length, at - pos));
    if (cut > 0) left.push({ ...n, text: s.slice(0, cut) });
    if (cut < s.length) right.push({ ...n, text: s.slice(cut) });
    pos += s.length;
  }
  return { left, right, leftLength: at, rightLength: text.length - at };
}

/** The inline nodes of a cell that is a single paragraph, else null. */
function singleParagraph(cell: TableCell): RichNode[] | null {
  const blocks = cell.content.content;
  if (blocks.length !== 1 || blocks[0]!.type !== 'paragraph') return null;
  return blocks[0]!.content ?? [];
}

/** Per decimal column: widths (in characters) of the integer and fractional parts. */
function decimalWidths(t: TableObject): Map<number, { left: number; right: number }> {
  const out = new Map<number, { left: number; right: number }>();
  t.columns.forEach((col, c) => {
    if (col.align !== 'decimal') return;
    let left = 0;
    let right = 0;
    for (const row of t.rows) {
      const cell = row.cells[c];
      if (!cell || (cell.colSpan ?? 1) > 1 || (cell.align && cell.align !== 'decimal')) continue;
      const nodes = singleParagraph(cell);
      const split = nodes && splitAtDecimal(nodes);
      if (!split) continue;
      left = Math.max(left, split.leftLength);
      right = Math.max(right, split.rightLength);
    }
    out.set(c, { left, right });
  });
  return out;
}

function cssAlign(a: ColumnAlign): CSSProperties['textAlign'] {
  return a === 'decimal' ? 'center' : a;
}

function cellFill(t: TableObject, cell: TableCell, r: number, theme: Theme): string | undefined {
  const s = t.style;
  const fill = cell.fill ?? (s.headerRow && r === 0 ? s.headerFill : s.bandedRows && (r - (s.headerRow ? 1 : 0)) % 2 === 1 ? s.bandFill : 'none');
  return fill === 'none' ? undefined : resolveColor(theme, fill);
}

export interface TableViewProps {
  object: TableObject;
  /** Draw a cell's content differently (the app swaps in an editor for the cell being edited). */
  renderCell?: (row: number, col: number, cell: TableCell) => ReactNode | undefined;
  /** Extra class on the cell (the app marks selected cells). */
  cellClass?: (row: number, col: number) => string | undefined;
  /** Short badge (a live table that is stale or missing; canvas only) and its tooltip. */
  badge?: string | undefined;
  title?: string | undefined;
}

export function TableView({ object: t, renderCell, cellClass, badge, title }: TableViewProps): ReactElement {
  const theme = useTheme();
  const s = t.style;
  const color = resolveColor(theme, s.borderColor);
  const decimals = decimalWidths(t);
  return (
    <div
      className="cd-object cd-table"
      data-object-id={t.id}
      data-object-type="table"
      {...(title ? { title } : {})}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${t.width}pt`,
        transform: `translate(${t.x}pt, ${t.y}pt)${t.rotation ? ` rotate(${t.rotation}deg)` : ''}`,
        transformOrigin: `${t.width / 2}pt ${t.height / 2}pt`,
        ...(t.opacity !== 1 ? { opacity: t.opacity } : {}),
      }}
    >
      <table
        style={{
          width: `${t.width}pt`,
          fontFamily: fontStack(theme, s.fontFamily),
          fontSize: `${s.fontSize}pt`,
          lineHeight: s.lineHeight,
          color: t.alert ? alertColor(theme) : resolveColor(theme, s.color),
        }}
      >
        <colgroup>
          {t.columns.map((c, i) => (
            <col key={i} style={{ width: `${c.width}pt` }} />
          ))}
        </colgroup>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r} style={{ height: `${row.height}pt` }}>
              {row.cells.map((cell, c) => {
                if (!cell) return null;
                const rs = cell.rowSpan ?? 1;
                const cs = cell.colSpan ?? 1;
                const align = cell.align ?? t.columns[c]!.align;
                const bold = (s.headerRow && r === 0) || (s.firstColumn && c === 0);
                const custom = renderCell?.(r, c, cell);
                const nodes = align === 'decimal' && cs === 1 ? singleParagraph(cell) : null;
                const split = nodes && splitAtDecimal(nodes);
                const widths = decimals.get(c);
                const fill = cellFill(t, cell, r, theme);
                return (
                  <td
                    key={c}
                    data-row={r}
                    data-col={c}
                    className={cellClass?.(r, c)}
                    {...(rs > 1 ? { rowSpan: rs } : {})}
                    {...(cs > 1 ? { colSpan: cs } : {})}
                    style={{
                      padding: `${s.padding.top}pt ${s.padding.right}pt ${s.padding.bottom}pt ${s.padding.left}pt`,
                      textAlign: cssAlign(align),
                      ...(cell.valign ? { verticalAlign: cell.valign } : {}),
                      fontWeight: (cell.bold ?? bold) ? 700 : 400,
                      ...(cell.italic ? { fontStyle: 'italic' } : {}),
                      ...(cell.fontSize ? { fontSize: `${cell.fontSize}pt` } : {}),
                      ...(cell.color && !t.alert ? { color: resolveColor(theme, cell.color) } : {}),
                      ...(fill ? { background: fill } : {}),
                      ...borderCss(cellBorders(t, r, c, r + rs - 1, c + cs - 1), color),
                    }}
                  >
                    {custom !== undefined ? (
                      custom
                    ) : split && widths ? (
                      <span className="cd-dec">
                        <span style={{ minWidth: `${widths.left}ch`, textAlign: 'right' }}>
                          <RichNodes nodes={split.left} />
                        </span>
                        <span style={{ minWidth: `${widths.right}ch`, textAlign: 'left' }}>
                          <RichNodes nodes={split.right} />
                        </span>
                      </span>
                    ) : (
                      <RichContent doc={cell.content} cell />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {badge && <span className="cd-picture-badge">{badge}</span>}
    </div>
  );
}
