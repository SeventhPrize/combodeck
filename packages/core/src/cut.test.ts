import { describe, expect, it } from 'vitest';
import { aciColor, cropCutSvg, cutDrawing, cutDxf, cutSvg, HAIRLINE_MM, PT_PER_MM } from './cut.ts';
import { createDeck, SlideObjectSchema, type Deck, type SlideObject } from './schema.ts';
import { DEFAULT_THEME, resolveColor } from './theme.ts';

const obj = (o: Record<string, unknown>) => SlideObjectSchema.parse(o) as SlideObject;
const deckWith = (...objects: SlideObject[]): Deck => ({ ...createDeck(), slideSize: { width: 288, height: 144 }, slides: [{ id: 's', objects }] });
const drawing = (...objects: SlideObject[]) => {
  const deck = deckWith(...objects);
  return cutDrawing(deck, deck.slides[0]!, DEFAULT_THEME);
};

describe('cut drawing', () => {
  it('outlines shapes with their colours, rotated', () => {
    const d = drawing(obj({ type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, rotation: 90, fill: '#ff0000', stroke: { color: 'accent1', width: 2 } }));
    const [it] = d.items;
    expect(it!.fill).toBe('#ff0000');
    expect(it!.stroke).toEqual({ color: resolveColor(DEFAULT_THEME, 'accent1'), width: 2 });
    // Turned a quarter about its centre (50, 25): x from 25 to 75.
    const xs = it!.lines[0]!.points.map((p) => Math.round(p.x));
    expect(Math.min(...xs)).toBe(25);
    expect(Math.max(...xs)).toBe(75);
  });

  it('follows curves to within 0.01 mm', () => {
    const d = drawing(obj({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 100, height: 100, fill: 'none', stroke: { color: '#000000', width: 1 } }));
    const pts = d.items[0]!.lines[0]!.points;
    expect(pts.length).toBeGreaterThan(60);
    for (const p of pts) expect(Math.abs(Math.hypot(p.x - 50, p.y - 50) - 50)).toBeLessThan(0.01 * PT_PER_MM);
  });

  it('cuts dashes into pieces and outlines arrowheads, the line pulled in under them', () => {
    const d = drawing(obj({ type: 'line', id: 'l', x1: 0, y1: 0, x2: 100, y2: 0, stroke: { color: '#000000', width: 2, dash: 'dash' }, endArrow: 'triangle' }));
    const lines = d.items[0]!.lines;
    const triangle = lines.find((l) => l.closed)!;
    expect(triangle.points[0]).toEqual({ x: 100, y: 0 });
    const pieces = lines.filter((l) => !l.closed);
    expect(pieces.length).toBeGreaterThan(3);
    expect(Math.max(...pieces.flatMap((l) => l.points.map((p) => p.x)))).toBeLessThan(95);
  });

  it('leaves out mask shapes, hidden objects and pictures, and reports what it cannot cut', () => {
    const group = obj({
      type: 'group',
      id: 'g',
      clip: true,
      children: [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10, stroke: { color: '#000000', width: 1 } },
        { type: 'rect', id: 'm', x: 0, y: 0, width: 5, height: 5 },
      ],
    });
    const d = drawing(group, obj({ type: 'rect', id: 'h', x: 0, y: 0, width: 5, height: 5, hidden: true }), obj({ type: 'image', id: 'p', x: 0, y: 0, width: 5, height: 5, src: 'assets/a.png' }), obj({ type: 'text', id: 't', x: 0, y: 0, width: 50, height: 20, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] } }));
    expect(d.items.map((i) => i.id)).toEqual(['a']);
    expect(d.skipped).toEqual([{ id: 'p', type: 'image' }, { id: 't', type: 'text' }]);
  });
});

describe('cut files', () => {
  const d = drawing(
    obj({ type: 'rect', id: 'r', x: 72, y: 36, width: 72, height: 36, fill: 'none', stroke: { color: '#ff0000', width: 2 } }),
    obj({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 36, height: 36, fill: '#0000ff', stroke: null }),
  );

  it('writes SVG at its size in millimetres, one group per colour', () => {
    const svg = cutSvg(d, { hairline: false, fills: true }, 'Test');
    expect(svg).toContain('width="101.6mm" height="50.8mm" viewBox="0 0 288 144"');
    expect(svg).toContain('<g id="color-ff0000">');
    expect(svg).toMatch(/<path data-object="r" d="M72 36L144 36L144 72L72 72Z" fill="none" stroke="#ff0000" stroke-width="2"/);
    expect(svg).toMatch(/<path data-object="e" d="M[^"]+Z" fill="#0000ff" fill-rule="evenodd" stroke="none"/);
    const hair = cutSvg(d, { hairline: true, fills: false });
    expect(hair).toContain(`stroke-width="${Math.round(HAIRLINE_MM * PT_PER_MM * 10000) / 10000}"`);
    // Without fills, the filled oval is cut along its edge in its colour.
    expect(hair).toMatch(/data-object="e" d="M[^"]+Z" fill="none" stroke="#0000ff"/);
  });

  it('cuts an open arc as a line, with no area', () => {
    const d = drawing(obj({ type: 'ellipse', id: 'a', x: 0, y: 0, width: 100, height: 100, fill: '#0000ff', arc: true, startAngle: 0, endAngle: 90, stroke: { color: '#ff0000', width: 1 } }));
    const it = d.items[0]!;
    expect(it.fill).toBeNull();
    expect(it.area).toEqual([]);
    expect(it.lines.length).toBeGreaterThan(0);
    expect(it.lines.every((l) => !l.closed)).toBe(true);
  });

  it('crops SVG to a part of the slide, sized in points', () => {
    const svg = cropCutSvg(cutSvg(d, { hairline: false, fills: true }), { minX: 71, minY: 35, maxX: 145, maxY: 73 });
    expect(svg).toContain('width="74pt" height="38pt" viewBox="71 35 74 38"');
    expect(svg).toContain('<g id="color-ff0000">');
  });

  it('writes DXF R12 in millimetres, y up, a layer per colour', () => {
    const dxf = cutDxf(d).split('\n');
    const at = (code: string, value: string) => dxf.some((v, i) => i % 2 === 0 && v === code && dxf[i + 1] === value);
    expect(at('1', 'AC1009')).toBe(true);
    expect(at('2', 'FF0000')).toBe(true);
    expect(at('2', '0000FF')).toBe(true);
    expect(dxf.filter((v, i) => i % 2 === 1 && v === 'POLYLINE')).toHaveLength(2);
    // The rectangle's top-left corner (72, 36) pt is (25.4, 38.1) mm from the bottom-left.
    const i = dxf.findIndex((v, k) => k % 2 === 1 && v === 'VERTEX');
    expect(dxf.slice(i + 3, i + 7)).toEqual(['10', '25.4', '20', '38.1']);
    expect(dxf.at(-2)).toBe('EOF');
  });

  it('picks AutoCAD colours', () => {
    expect([aciColor('#ff0000'), aciColor('#0000fe'), aciColor('#000000'), aciColor('#ffffff'), aciColor('#808080')]).toEqual([1, 5, 7, 7, 8]);
  });
});
