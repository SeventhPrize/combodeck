import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SlideObjectSchema, type Slide } from '@combodeck/core';
import { SlideContent } from './slide.tsx';

const size = { width: 720, height: 405 };
const draw = (...objects: Record<string, unknown>[]) => {
  const slide = { id: 's', objects: objects.map((o) => SlideObjectSchema.parse(o)) } as unknown as Slide;
  return renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
};
const stops = [
  { offset: 0, color: '#ff0000' },
  { offset: 1, color: '#0000ff', opacity: 0.5 },
];

describe('M22 Illustrator depth', () => {
  it('fills a rectangle with a linear gradient across its box', () => {
    const html = draw({ type: 'rect', id: 'r', x: 0, y: 0, width: 200, height: 100, rotation: 30, gradient: { stops } });
    expect(html).toMatch(/<linearGradient id="(cd-grad-[^"]+)" gradientUnits="userSpaceOnUse" x1="0" y1="50" x2="200" y2="50"><stop offset="0" stop-color="#ff0000"><\/stop><stop offset="1" stop-color="#0000ff" stop-opacity="0.5">/);
    const id = /<linearGradient id="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`fill="url(#${id})"`);
    // The rectangle's own rotation turns the gradient; it is not rotated twice.
    expect(html).not.toContain('gradientTransform');
  });

  it('stretches a radial gradient on an oval', () => {
    const html = draw({ type: 'ellipse', id: 'e', x: 0, y: 0, width: 200, height: 100, gradient: { kind: 'radial', stops } });
    expect(html).toMatch(/<radialGradient [^>]*gradientTransform="translate\(100 50\) scale\(1 0.5\) translate\(-100 -50\)" cx="100" cy="50" r="100"/);
  });

  it('paints a text box background with a CSS gradient', () => {
    const html = draw({ type: 'text', id: 't', x: 0, y: 0, width: 200, height: 100, gradient: { angle: 90, stops }, content: { type: 'doc', content: [{ type: 'paragraph' }] } });
    expect(html).toContain('linear-gradient(180deg, #ff0000 0%, rgba(0, 0, 255, 0.5) 100%)');
  });

  it('draws a compound path even-odd, holes included', () => {
    const html = draw({
      type: 'path',
      id: 'p',
      closed: true,
      fill: '#000000',
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
      contours: [[{ x: 25, y: 25 }, { x: 75, y: 25 }, { x: 75, y: 75 }, { x: 25, y: 75 }]],
    });
    expect(html).toContain('<path d="M 0 0 L 100 0 L 100 100 L 0 100 L 0 0 Z M 25 25 L 75 25 L 75 75 L 25 75 L 25 25 Z" fill="#000000" fill-rule="evenodd"');
  });

  it('fades a group through an opacity mask, inverted through a filter', () => {
    const group = {
      type: 'group',
      id: 'g',
      mask: { invert: true },
      children: [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 300, height: 100, fill: '#ff0000' },
        { type: 'rect', id: 'm', x: 0, y: 0, width: 300, height: 100, gradient: { stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] } },
      ],
    };
    const html = draw(group);
    expect(html).toMatch(/<mask id="([^"]+)" maskUnits="userSpaceOnUse"[^>]*style="mask-type:luminance"/);
    const id = /<mask id="([^"]+)"/.exec(html)![1]!;
    expect(html).toContain(`<g mask="url(#${id})" data-mask="m" class="cd-masked">`);
    expect(html).toContain(`filter="url(#${id}-inv)"`);
    // The masked rectangle is drawn once, outside the mask.
    expect(html.split('#ff0000').length - 1).toBe(1);
  });
});
