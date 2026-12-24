import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';

describe('SlideContent', () => {
  it('renders objects in z-order, sized in points', () => {
    const html = renderToStaticMarkup(
      <SlideContent
        size={{ width: 960, height: 540 }}
        slide={{
          id: 's1',
          objects: [
            { type: 'rect', id: 'a', x: 72, y: 36, width: 144, height: 72, rotation: 30, fill: '#ff0000', stroke: null },
            { type: 'rect', id: 'b', x: 0, y: 0, width: 10, height: 10, rotation: 0, fill: 'none', stroke: { color: '#000000', width: 0.5 } },
          ],
        }}
      />,
    );
    expect(html).toContain('width:960pt;height:540pt');
    expect(html.indexOf('data-object-id="a"')).toBeLessThan(html.indexOf('data-object-id="b"'));
    expect(html).toContain('left:72pt;top:36pt;width:144pt;height:72pt;transform:rotate(30deg)');
    expect(html).toContain('stroke-width="0.5"');
    expect(html).toContain('fill="none"');
  });
});
