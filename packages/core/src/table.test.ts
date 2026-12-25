import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { parseBundle, serializeDeck } from './bundle.ts';
import { createDeck, type Deck, type TableObject } from './schema.ts';
import { DocumentSession } from './session.ts';
import { dataGrid, formatNumber, jsonPointer, parseDelimited, refreshLiveTable, tableText } from './table.ts';

function session(): DocumentSession {
  const s = new DocumentSession({ ...createDeck(), slides: [] } as Deck, createRegistry());
  s.execute('slide.add', { id: 's' });
  return s;
}
const table = (s: DocumentSession, id = 't') => s.deck.slides[0]!.objects.find((o) => o.id === id) as TableObject;

describe('tables', () => {
  it('accepts shorthand: data rows of strings and numbers, math in cells, sizes from the parts', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', x: 10, y: 20, width: 300, data: [['Method', '$\\alpha$'], ['SGD', 0.1], ['Adam']] } });
    const t = table(s);
    expect(t.columns.map((c) => c.width)).toEqual([150, 150]);
    expect(t.width).toBe(300);
    expect(t.height).toBe(3 * 24);
    expect(t.rows[0]!.cells[1]!.content.content[0]!.content![0]!.type).toBe('inlineMath');
    expect(tableText(t)).toEqual([
      ['Method', '$\\alpha$'],
      ['SGD', '0.1'],
      ['Adam', ''],
    ]);
    expect(t.style.borders).toBe('horizontal');
    // A bad grid is refused.
    expect(() => s.execute('object.update', { slide: 's', id: 't', props: { rows: [{ height: 20, cells: [null, null] }] } })).toThrow(/null but no merged cell/);
  });

  it('merges and splits cells, keeping both texts; editing a covered position edits the merged cell', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', data: [['a', 'b', 'c'], ['d', 'e', 'f']] } });
    s.execute('table.merge', { slide: 's', id: 't', row: 0, col: 0, rowSpan: 1, colSpan: 2 });
    let t = table(s);
    expect(t.rows[0]!.cells[0]).toMatchObject({ colSpan: 2 });
    expect(t.rows[0]!.cells[1]).toBeNull();
    expect(tableText(t)[0]).toEqual(['a\nb', '', 'c']);
    // Merging an overlapping rectangle absorbs the merged cell whole.
    s.execute('table.merge', { slide: 's', id: 't', row: 0, col: 1, rowSpan: 2, colSpan: 1 });
    t = table(s);
    expect(t.rows[0]!.cells[0]).toMatchObject({ colSpan: 2, rowSpan: 2 });
    expect(t.rows[1]!.cells.slice(0, 2)).toEqual([null, null]);
    s.execute('table.setCell', { slide: 's', id: 't', row: 1, col: 1, content: 'merged' });
    expect(tableText(table(s))[0]![0]).toBe('merged');
    s.execute('table.split', { slide: 's', id: 't', row: 1, col: 1 });
    t = table(s);
    expect(t.rows.flatMap((r) => r.cells).every((c) => c !== null && c.colSpan === undefined && c.rowSpan === undefined)).toBe(true);
    expect(tableText(t)).toEqual([
      ['merged', '', 'c'],
      ['', '', 'f'],
    ]);
  });

  it('inserts and deletes rows and columns around merged cells; the table resizes', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', data: [['a', 'b'], ['c', 'd'], ['e', 'f']] } });
    s.execute('table.merge', { slide: 's', id: 't', row: 0, col: 0, rowSpan: 2, colSpan: 1 });
    s.execute('table.insertRows', { slide: 's', id: 't', at: 1 });
    let t = table(s);
    expect(t.rows).toHaveLength(4);
    expect(t.rows[0]!.cells[0]).toMatchObject({ rowSpan: 3 });
    expect(t.height).toBe(4 * 24);
    // Deleting the anchor row moves the merged cell's content down.
    s.execute('table.deleteRows', { slide: 's', id: 't', rows: [0] });
    t = table(s);
    expect(t.rows[0]!.cells[0]).toMatchObject({ rowSpan: 2 });
    expect(tableText(t)[0]![0]).toBe('a\nc');
    s.execute('table.insertColumns', { slide: 's', id: 't', at: 2, width: 50 });
    t = table(s);
    expect(t.columns.map((c) => c.width)).toEqual([120, 120, 50]);
    expect(t.width).toBe(290);
    s.execute('table.deleteColumns', { slide: 's', id: 't', columns: [0] });
    t = table(s);
    expect(tableText(t)).toEqual([
      ['', ''],
      ['d', ''],
      ['f', ''],
    ]);
    expect(() => s.execute('table.deleteColumns', { slide: 's', id: 't', columns: [0, 1] })).toThrow(/at least one column/);
    // Resizing the frame scales the columns.
    s.execute('object.setFrame', { slide: 's', id: 't', width: 340 });
    expect(table(s).columns.map((c) => c.width)).toEqual([240, 100]);
  });

  it('sets column alignment, cell fills and style; round-trips through the bundle', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', data: [['x', 'y'], ['1.5', '22.25']] } });
    s.execute('table.setColumns', { slide: 's', id: 't', columns: [1], align: 'decimal', width: 80 });
    s.execute('table.setCells', { slide: 's', id: 't', cells: [{ row: 1, col: 0 }], fill: 'accent1' });
    s.execute('table.setStyle', { slide: 's', ids: ['t'], borders: 'booktabs', bandedRows: true });
    const t = table(s);
    expect(t.columns[1]).toMatchObject({ align: 'decimal', width: 80 });
    expect(t.width).toBe(200);
    expect(t.rows[1]!.cells[0]!.fill).toBe('accent1');
    expect(t.style).toMatchObject({ borders: 'booktabs', bandedRows: true, headerRow: true });
    const back = parseBundle(serializeDeck(s.deck));
    expect(back.ok && back.deck.slides[0]!.objects[0]).toEqual(t);
  });
});

describe('live tables', () => {
  const CSV = [
    'method,acc_mean,acc_std,loss,note',
    'SGD,0.912,0.021,1234.5,"plain, baseline"',
    'Adam,0.934,0.012,987.25,',
    'Lion,0.921,0.018,,new',
    'RMSprop,0.889,0.030,1500,',
  ].join('\r\n');

  function liveTable(live: Record<string, unknown>): TableObject {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', width: 400, data: [['…']], live: { path: 'results.csv', ...live } } });
    s.execute('table.refresh', { slide: 's', id: 't', text: CSV });
    return table(s);
  }

  it('parses CSV with quotes, CRLF and a BOM', () => {
    expect(parseDelimited('\ufeffa,b\r\n"x, ""y""",2\n')).toEqual([
      ['a', 'b'],
      ['x, "y"', '2'],
    ]);
    expect(parseDelimited('a\tb\n1\t2', '\t')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('formats numbers: fixed, percent, scientific, thousands, minus signs', () => {
    expect(formatNumber(-0.5, { format: 'auto', decimals: 2, thousands: false })).toBe('\u22120.50');
    expect(formatNumber(0.1234, { format: 'percent', decimals: 1, thousands: false })).toBe('12.3%');
    expect(formatNumber(1234567.891, { format: 'fixed', decimals: 1, thousands: true })).toBe('1,234,567.9');
    expect(formatNumber(0.000123, { format: 'scientific', decimals: 2, thousands: false })).toBe('$1.23 \\times 10^{-4}$');
  });

  it('shows every column by default, numbers decimal-aligned, missing values marked', () => {
    const t = liveTable({});
    expect(tableText(t)[0]).toEqual(['method', 'acc_mean', 'acc_std', 'loss', 'note']);
    expect(tableText(t)[1]).toEqual(['SGD', '0.912', '0.021', '1234.50', 'plain, baseline']); // one precision per column
    expect(tableText(t)[3]![3]).toBe('\u2014');
    expect(t.columns.map((c) => c.align)).toEqual(['left', 'decimal', 'decimal', 'decimal', 'left']);
    expect(t.columns.map((c) => c.key)).toEqual(['method', 'acc_mean', 'acc_std', 'loss', 'note']);
    expect(t.width).toBeCloseTo(400);
  });

  it('merges mean ± std at the std precision, bolds the best, underlines the second, sorts and keeps the top k', () => {
    const t = liveTable({
      columns: [
        { name: 'method', label: 'Method' },
        { name: 'acc_mean', label: 'Accuracy $\\uparrow$', std: 'acc_std', best: 'max', second: true, format: 'percent', decimals: 1 },
        { name: 'loss', best: 'min', thousands: true, decimals: 0 },
      ],
      sort: { column: 'acc_mean', descending: true },
      limit: 3,
    });
    expect(tableText(t)).toEqual([
      ['Method', 'Accuracy $\\uparrow$', 'loss'],
      ['Adam', '93.4% \u00b1 1.2%', '987'],
      ['Lion', '92.1% \u00b1 1.8%', '\u2014'],
      ['SGD', '91.2% \u00b1 2.1%', '1,235'],
    ]);
    const marks = (r: number, c: number) => t.rows[r]!.cells[c]!.content.content[0]!.content![0]!.marks?.map((m) => m.type);
    expect(marks(1, 1)).toEqual(['bold']);
    expect(marks(2, 1)).toEqual(['underline']);
    expect(marks(1, 2)).toEqual(['bold']); // lowest loss
    expect(t.rows[0]!.cells[1]!.align).toBe('center');
    // mean ± std precision follows the std when no decimals are given: two significant digits.
    const auto = liveTable({ columns: [{ name: 'acc_mean', std: 'acc_std' }] });
    expect(tableText(auto)[1]).toEqual(['0.912 \u00b1 0.021']);
    // One column, one precision: that of the largest std, so a tiny std does not add digits.
    const mixed = refreshLiveTable(auto, 'acc_mean,acc_std\n0.912,0.013\n0.934,0.009\n');
    expect(tableText(mixed).slice(1)).toEqual([['0.912 \u00b1 0.013'], ['0.934 \u00b1 0.009']]);
  });

  it('filters rows, colours by value, and keeps widths by column name when the file changes', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', width: 300, data: [['…']], live: { path: 'r.csv', columns: [{ name: 'method' }, { name: 'acc_mean', colorScale: { low: '#ffffff', high: '#000000' } }], filter: [{ column: 'acc_mean', op: '>=', value: 0.9 }] } } });
    s.execute('table.refresh', { slide: 's', id: 't', text: CSV });
    let t = table(s);
    expect(tableText(t).map((r) => r[0])).toEqual(['method', 'SGD', 'Adam', 'Lion']);
    expect(t.rows[2]!.cells[1]!.fill).toBe('#000000'); // Adam is the highest
    expect(t.rows[1]!.cells[1]!.fill).toBe('#ffffff');
    s.execute('table.setColumns', { slide: 's', id: 't', columns: [1], width: 60 });
    // The file gains a column in front: settings and widths follow the names.
    s.execute('table.refresh', { slide: 's', id: 't', text: CSV.replace(/^method/m, 'seed,method').replace(/\r\n(\w)/g, '\r\n1,$1') });
    t = table(s);
    expect(t.columns.map((c) => [c.key, c.width])).toEqual([
      ['method', 150],
      ['acc_mean', 60],
    ]);
    // A column that is gone is an error; the last good rows stay.
    expect(() => s.execute('table.refresh', { slide: 's', id: 't', text: 'method,other\nA,1\n' })).toThrow(/no column "acc_mean"/);
    expect(tableText(table(s))[1]![0]).toBe('SGD');
  });
});

describe('JSON data (M20)', () => {
  const grid = [['m', 'acc'], ['SGD', '0.9'], ['Adam', '0.95']];
  it('reads records, columns, pandas split and rows', () => {
    expect(dataGrid('[{"m":"SGD","acc":0.9},{"m":"Adam","acc":0.95}]', 'r.json')).toEqual(grid);
    expect(dataGrid('{"m":["SGD","Adam"],"acc":[0.9,0.95]}', 'r.json')).toEqual(grid);
    expect(dataGrid('{"columns":["m","acc"],"data":[["SGD",0.9],["Adam",0.95]]}', 'r.json')).toEqual(grid);
    expect(dataGrid('[["m","acc"],["SGD",0.9],["Adam",0.95]]', 'r.json')).toEqual(grid);
    expect(dataGrid('{"runs":[{"m":"SGD","acc":0.9},{"m":"Adam","acc":0.95}]}', 'r.json', undefined, '/runs')).toEqual(grid);
    expect(dataGrid('m\tacc\nSGD\t0.9\nAdam\t0.95\n', 'r.tsv')).toEqual(grid);
  });
  it('explains what it cannot read', () => {
    expect(() => dataGrid('{oops', 'r.json')).toThrow(/r\.json is not valid JSON/);
    expect(() => dataGrid('{"a":1}', 'r.json')).toThrow(/is not a table/);
    expect(() => dataGrid('{"a":[]}', 'r.json', undefined, '/b')).toThrow(/nothing at \/b/);
  });
  it('follows JSON Pointers', () => {
    expect(jsonPointer({ a: [{ 'b/c': 1 }] }, '/a/0/b~1c')).toBe(1);
    expect(jsonPointer({ a: 1 }, '/a/b')).toBeUndefined();
  });
});
