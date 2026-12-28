/** Drawing the ribbon review's additions: flips, rings, paragraph spacing, justified columns. */
import { expandShorthand, SlideObjectSchema, type SlideObject } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PictureContext } from './image.tsx';
import { SlideContent } from './slide.tsx';

const size = { width: 960, height: 540 };
const parse = (o: Record<string, unknown>) => SlideObjectSchema.parse(expandShorthand(o)) as SlideObject;
const render = (...objects: Record<string, unknown>[]) => renderToStaticMarkup(<SlideContent size={size} slide={{ id: 's', objects: objects.map(parse) }} />);

describe('flips (decision 0038)', () => {
  it('mirrors a rectangle and an oval about their centers, after any rotation', () => {
    const html = render({ type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, rotation: 30, flipH: true }, { type: 'ellipse', id: 'e', x: 200, y: 0, width: 100, height: 100, flipV: true });
    expect(html).toContain('transform="rotate(30 50 25) translate(50 25) scale(-1 1) translate(-50 -25)"');
    expect(html).toContain('transform="translate(250 50) scale(1 -1) translate(-250 -50)"');
  });

  it('draws a flipped block arrow pointing the other way', () => {
    const right = render({ type: 'shape', id: 'a', kind: 'blockArrow', x: 0, y: 0, width: 200, height: 100 });
    const left = render({ type: 'shape', id: 'a', kind: 'blockArrow', x: 0, y: 0, width: 200, height: 100, flipH: true });
    // The arrow's points, read from its path data whatever the separators.
    const points = (html: string) => {
      const d = /<path d="([^"]+)"/.exec(html)![1]!;
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      return nums.flatMap((_, i) => (i % 2 ? [] : [{ x: nums[i]!, y: nums[i + 1]! }]));
    };
    const tip = (ps: { x: number; y: number }[], far: (a: number, b: number) => boolean) => ps.reduce((a, b) => (far(b.x, a.x) ? b : a));
    expect(tip(points(right), (a, b) => a > b)).toEqual({ x: 200, y: 50 });
    expect(tip(points(left), (a, b) => a < b)).toEqual({ x: 0, y: 50 });
  });

  it('mirrors a picture inside its box but not its badge', () => {
    const html = renderToStaticMarkup(
      <PictureContext value={() => ({ url: 'file:///p.png', badge: 'Missing' })}>
        <SlideContent size={size} slide={{ id: 's', objects: [parse({ type: 'image', id: 'i', x: 0, y: 0, width: 100, height: 80, src: 'p.png', flipH: true })] }} />
      </PictureContext>,
    );
    expect(html).toMatch(/<div style="position:absolute;inset:0;transform:scale\(-1, 1\)"><img/);
    expect(html).toMatch(/<\/div><span class="cd-picture-badge">Missing<\/span>/);
  });
});

describe('rings and slices (decision 0037)', () => {
  it('draws a ring as one even-odd path', () => {
    const html = render({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 100, height: 100, hole: 0.5 });
    expect(html).toMatch(/<path d="[^"]+Z[^"]*M[^"]+" fill-rule="evenodd"/);
    expect(html).not.toContain('<ellipse');
  });
});

describe('open arcs (decision 0037)', () => {
  it('draws the outline alone, open, with the stroke caps and no fill', () => {
    const html = render({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 100, height: 100, fill: '#ff0000', arc: true, startAngle: -60, endAngle: 60, stroke: { color: '#000000', width: 8, cap: 'round' } });
    const d = /<path d="([^"]+)" fill="none"/.exec(html)![1]!;
    expect(d).not.toMatch(/Z/i);
    expect(html).toContain('stroke-linecap="round"');
    expect(html).not.toContain('#ff0000');
  });
});

describe('paragraph spacing and justified columns (decision 0034)', () => {
  it('sets the space before and after paragraphs as CSS variables', () => {
    const html = render({ type: 'text', id: 't', x: 0, y: 0, width: 200, height: 100, style: { spaceBefore: 6, spaceAfter: 12 }, content: 'Hello' });
    expect(html).toContain('--cd-space-before:6pt');
    expect(html).toContain('--cd-space-after:12pt');
  });

  it('justifies a justified column', () => {
    const html = render({ type: 'table', id: 't', x: 0, y: 0, columns: [{ align: 'justify' }, { align: 'left' }], data: [['a', 'b']] });
    expect(html).toContain('text-align:justify');
  });
});
