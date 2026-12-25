import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SlideObjectSchema, type Slide } from '@combodeck/core';
import { SlideContent } from './slide.tsx';
import { PictureContext } from './image.tsx';

const size = { width: 720, height: 405 };
const parse = (o: Record<string, unknown>) => SlideObjectSchema.parse(o);

describe('M10 drawing', () => {
  it('draws a cropped picture scaled so the kept part fills the box', () => {
    const pic = parse({ type: 'image', id: 'p', src: 'assets/a.png', x: 0, y: 0, width: 100, height: 50, crop: { left: 0.5, top: 0, right: 0, bottom: 0 } });
    const slide = { id: 's', objects: [pic] } as unknown as Slide;
    const html = renderToStaticMarkup(
      <PictureContext.Provider value={() => ({ url: 'x.png' })}>
        <SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />
      </PictureContext.Provider>,
    );
    expect(html).toContain('overflow:hidden');
    expect(html).toContain('left:-100%');
    expect(html).toContain('width:200%');
  });

  it('clips a clipping-mask group to its topmost child, which is not drawn', () => {
    const group = parse({
      type: 'group',
      id: 'g',
      clip: true,
      children: [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 300, height: 100, fill: '#ff0000' },
        { type: 'ellipse', id: 'm', x: 50, y: 0, width: 100, height: 100, fill: '#00ff00' },
      ],
    });
    const slide = { id: 's', objects: [group] } as unknown as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
    expect(html).toMatch(/<clipPath id="cd-clip-[^"]+" clipPathUnits="userSpaceOnUse"><ellipse cx="100" cy="50" rx="50" ry="50"/);
    expect(html).toContain('data-clip="m"');
    expect(html).not.toContain('#00ff00');
  });

  it('draws hidden objects nowhere, also inside groups', () => {
    const shown = parse({ type: 'rect', id: 'shown', x: 0, y: 0, width: 10, height: 10 });
    const gone = parse({ type: 'rect', id: 'gone', x: 0, y: 0, width: 10, height: 10, hidden: true });
    const group = parse({ type: 'group', id: 'g', children: [{ type: 'rect', id: 'c1', x: 0, y: 0, width: 5, height: 5 }, { type: 'rect', id: 'c2', x: 0, y: 0, width: 5, height: 5, hidden: true }] });
    const slide = { id: 's', objects: [shown, gone, group] } as unknown as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
    expect(html).toContain('data-object-id="shown"');
    expect(html).toContain('data-object-id="c1"');
    expect(html).not.toContain('data-object-id="gone"');
    expect(html).not.toContain('data-object-id="c2"');
  });

  it('draws paths with rounded corners and connectors with arrowheads', () => {
    const path = parse({ type: 'path', id: 'q', points: [{ x: 0, y: 0 }, { x: 100, y: 0, r: 10 }, { x: 100, y: 100 }] });
    const conn = parse({ type: 'connector', id: 'c', points: [{ x: 0, y: 200 }, { x: 100, y: 200 }] });
    const slide = { id: 's', objects: [path, conn] } as unknown as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
    expect(html).toContain('A 10 10 0 0 1 100 10');
    expect(html).toContain('<polyline');
    expect(html).toContain('<polygon');
  });
});
