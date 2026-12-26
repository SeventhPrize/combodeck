import { SlideObjectSchema, expandShorthand, type Slide } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';

// What the panel review (decision 0039) added to drawing: fill and outline opacity, outline
// gradients, objects drawn behind the parent slide's, table cell formatting and text opacity.

const size = { width: 720, height: 405 };
const parse = (o: Record<string, unknown>) => SlideObjectSchema.parse(expandShorthand(o));
const draw = (...objects: Record<string, unknown>[]) => {
  const slide = { id: 's', objects: objects.map(parse) } as unknown as Slide;
  return renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
};
const doc = (text: string, marks?: Record<string, unknown>[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] }],
});

describe('panel review drawing', () => {
  it('draws fill and outline opacity on a shape, and leaves full opacity out', () => {
    const html = draw({ type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, fill: '#ff0000', fillOpacity: 0.4, stroke: { color: '#000000', width: 2, opacity: 0.25 } });
    expect(html).toContain('fill-opacity="0.4"');
    expect(html).toContain('stroke-opacity="0.25"');
    const solid = draw({ type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, fill: '#ff0000', fillOpacity: 1, stroke: { color: '#000000', width: 2, opacity: 1 } });
    expect(solid).not.toContain('fill-opacity');
    expect(solid).not.toContain('stroke-opacity');
  });

  it('paints an outline with its own gradient, next to the fill gradient', () => {
    const stops = [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }];
    const html = draw({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 100, height: 100, fill: '#ffffff', stroke: { color: '#000000', width: 4, gradient: { stops } } });
    const id = /<linearGradient id="(cd-sgrad-[^"]+)"/.exec(html)?.[1];
    expect(id).toBeDefined();
    expect(html).toContain(`stroke="url(#${id})"`);
    expect(html).toContain('fill="#ffffff"');
    // An outline of no width has no gradient to draw.
    const none = draw({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 100, height: 100, fill: '#ffffff', stroke: { color: '#000000', width: 0, gradient: { stops } } });
    expect(none).not.toContain('cd-sgrad');
  });

  it('fades a text box fill without fading its text', () => {
    const html = draw({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 40, fill: '#00ff00', fillOpacity: 0.5, content: doc('Hi') });
    expect(html).toContain('fill-opacity="0.5"');
    expect(html).not.toMatch(/data-object-id="t"[^>]*opacity:0.5/);
  });

  it('draws objects marked behind the parent slide beneath the inherited layer', () => {
    const box = (id: string, extra: Record<string, unknown> = {}) => parse({ type: 'rect', id, x: 0, y: 0, width: 10, height: 10, ...extra });
    const master = { id: 'm', objects: [box('frame')] } as unknown as Slide;
    const slide = { id: 's', parent: 'm', objects: [box('photo', { behindParent: true }), box('label')] } as unknown as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [master, slide] }} />);
    expect(html).toMatch(/data-object-id="photo".*class="cd-inherited".*data-object-id="frame".*data-object-id="label"/s);
  });

  it('formats a table cell: bold, italic, size and color, each overriding the table', () => {
    const html = draw({ type: 'table', id: 'tb', x: 0, y: 0, data: [['A', 'B'], ['1', '2']] });
    expect(html).toMatch(/<td data-row="1" data-col="0"[^>]*font-weight:400/);
    const t = parse({ type: 'table', id: 'tb', x: 0, y: 0, data: [['A', 'B'], ['1', '2']] }) as unknown as { rows: { cells: Record<string, unknown>[] }[] };
    Object.assign(t.rows[1]!.cells[0]!, { bold: true, italic: true, fontSize: 30, color: '#123456' });
    Object.assign(t.rows[0]!.cells[1]!, { bold: false });
    const slide = { id: 's', objects: [t] } as unknown as Slide;
    const out = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
    expect(out).toMatch(/<td data-row="1" data-col="0"[^>]*font-weight:700;font-style:italic;font-size:30pt;color:#123456/);
    // The header row is bold unless a cell says otherwise.
    expect(out).toMatch(/<td data-row="0" data-col="0"[^>]*font-weight:700/);
    expect(out).toMatch(/<td data-row="0" data-col="1"[^>]*font-weight:400/);
  });

  it('draws text opacity for a whole box and for a run', () => {
    const whole = draw({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 40, style: { colorOpacity: 0.3 }, content: doc('Hi') });
    expect(whole).toContain('opacity:0.3');
    const run = draw({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 40, content: doc('Hi', [{ type: 'textStyle', attrs: { colorOpacity: 0.6 } }]) });
    expect(run).toMatch(/<span style="[^"]*opacity:0.6[^"]*">Hi<\/span>/);
    const full = draw({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 40, style: { colorOpacity: 1 }, content: doc('Hi') });
    expect(full).not.toMatch(/[^-]opacity:1[;"]/);
  });
});

describe('per-card theme colors (decision 0040)', () => {
  const template = { id: 'card', hidden: true, objects: [parse({ type: 'rect', id: 'frame', x: 0, y: 0, width: 100, height: 40, fill: 'accent1' })] } as unknown as Slide;
  const card = (values: Record<string, string>, id = 'card-1') => ({ id, parent: 'card', mergeRow: { values, number: 1, total: 1 }, objects: [] }) as unknown as Slide;
  const drawCard = (slide: Slide, slides: Slide[] = [template, slide]) =>
    renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides }} />);

  it('draws a card in the colors its row sets: objects and background', () => {
    const html = drawCard(card({ 'theme:accent1': '#c0392b', 'theme:background': '#fdebd0' }));
    expect(html).toContain('fill="#c0392b"');
    expect(html).toMatch(/class="cd-slide"[^>]*background:#fdebd0/);
  });

  it('draws the template and a card without theme columns in the deck theme', () => {
    const plain = drawCard(card({ name: 'Ada' }));
    const tmpl = drawCard(template, [template]);
    expect(plain).not.toContain('#c0392b');
    expect(plain).toMatch(/data-object-id="frame"[\s\S]*fill="(#[0-9a-f]{6})"/);
    expect(/fill="(#[0-9a-f]{6})"/.exec(plain)?.[1]).toBe(/fill="(#[0-9a-f]{6})"/.exec(tmpl)?.[1]);
  });

  it('gives a build step of a card the card colors', () => {
    const c = card({ 'theme:accent1': '#2471a3' });
    const step = { id: 'step', parent: c.id, objects: [] } as unknown as Slide;
    expect(drawCard(step, [template, c, step])).toContain('fill="#2471a3"');
  });
});
