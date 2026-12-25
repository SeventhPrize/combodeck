import { SlideObjectSchema, expandShorthand, type TableObject } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';
import { cellBorders, splitAtDecimal } from './table.tsx';

function table(raw: Record<string, unknown>): TableObject {
  return SlideObjectSchema.parse(expandShorthand({ type: 'table', id: 't', x: 10, y: 20, ...raw })) as TableObject;
}
const render = (t: TableObject) => renderToStaticMarkup(<SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [t] }} />);

describe('TableView', () => {
  it('lays out fixed columns in points, merged cells as spans, the header bold', () => {
    const t = table({ data: [['A', 'B', 'C'], ['1', '2', '3']] });
    t.rows[0]!.cells[0]!.colSpan = 2;
    t.rows[0]!.cells[1] = null;
    const html = render(t);
    expect(html).toContain('data-object-type="table"');
    expect(html).toContain('<col style="width:120pt"/>');
    expect(html).toMatch(/<td data-row="0" data-col="0" colSpan="2"[^>]*font-weight:700/);
    expect(html).not.toContain('data-row="0" data-col="1"');
    expect(html).toContain('translate(10pt, 20pt)');
  });

  it('draws booktabs rules: heavy top and bottom, a light rule under the header, no verticals', () => {
    const t = table({ data: [['a', 'b'], ['1', '2'], ['3', '4']], style: { borders: 'booktabs', borderWidth: 1 } });
    expect(cellBorders(t, 0, 0, 0, 0)).toEqual({ top: { width: 1.5 }, bottom: { width: 0.75 } });
    expect(cellBorders(t, 1, 1, 1, 1)).toEqual({});
    expect(cellBorders(t, 2, 0, 2, 0)).toEqual({ bottom: { width: 1.5 } });
    const outer = { ...t, style: { ...t.style, borders: 'outer' as const } };
    expect(cellBorders(outer, 1, 1, 1, 1)).toEqual({ right: { width: 1 } });
  });

  it('lines up a decimal column on the point, keeping marks', () => {
    const s = splitAtDecimal([{ type: 'text', text: '93.4% \u00b1 1.2%', marks: [{ type: 'bold' }] }]);
    expect(s).toMatchObject({ leftLength: 2, rightLength: 10 });
    expect(s!.left).toEqual([{ type: 'text', text: '93', marks: [{ type: 'bold' }] }]);
    expect(splitAtDecimal([{ type: 'text', text: '1,235' }])).toMatchObject({ leftLength: 5, rightLength: 0 });
    expect(splitAtDecimal([{ type: 'text', text: 'n/a' }])).toBeNull();
    const t = table({ data: [['x'], ['1.5'], ['22.25']], columns: [{ align: 'decimal' }] });
    const html = render(t);
    expect(html).toContain('<span class="cd-dec"><span style="min-width:2ch;text-align:right">22</span><span style="min-width:3ch;text-align:left">.25</span></span>');
  });
});
