import type { SlideObject } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';

const stroke = { color: '#000000', width: 0.5, dash: 'solid', cap: 'butt', join: 'miter' } as const;

function render(objects: SlideObject[]): string {
  return renderToStaticMarkup(<SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's1', objects }} />);
}

describe('SlideContent', () => {
  it('renders each object as a slide-sized layer in z-order, geometry in points', () => {
    const html = render([
      { type: 'rect', id: 'a', opacity: 1, x: 72, y: 36, width: 144, height: 72, rotation: 30, cornerRadius: 0, fill: '#ff0000', stroke: null },
      { type: 'rect', id: 'b', opacity: 0.5, x: 0, y: 0, width: 10, height: 10, rotation: 0, cornerRadius: 50, fill: 'none', stroke },
    ]);
    expect(html).toContain('width:960pt;height:540pt');
    expect(html.match(/class="cd-layer" width="960pt" height="540pt" viewBox="0 0 960 540"/g)).toHaveLength(2);
    expect(html.indexOf('data-object-id="a"')).toBeLessThan(html.indexOf('data-object-id="b"'));
    expect(html).toContain('transform="rotate(30 144 72)"');
    expect(html).toContain('<rect x="72" y="36" width="144" height="72" fill="#ff0000" stroke="none"');
    expect(html).toContain('stroke-width="0.5"');
    expect(html).toContain('opacity="0.5"');
    expect(html).toContain('rx="5"'); // radius clamped to half the shorter side
    expect(html).toContain('class="cd-hit"'); // unfilled shapes get a hit outline
  });

  it('renders ellipses, dashed lines with arrowheads, and groups', () => {
    const html = render([
      { type: 'ellipse', id: 'e', opacity: 1, x: 0, y: 0, width: 20, height: 10, rotation: 0, fill: '#00ff00', stroke: null },
      {
        type: 'group',
        id: 'g',
        opacity: 0.25,
        children: [
          {
            type: 'line',
            id: 'l',
            opacity: 1,
            x1: 100,
            y1: 50,
            x2: 0,
            y2: 50,
            stroke: { ...stroke, width: 2, dash: 'dash' },
            startArrow: 'none',
            endArrow: 'triangle',
          },
        ],
      },
    ]);
    expect(html).toContain('<ellipse cx="10" cy="5" rx="10" ry="5"');
    expect(html).toContain('stroke-dasharray="8 6"');
    expect(html).toContain('<polygon points="0,50');
    expect(html).toMatch(/data-object-id="g"[^>]*opacity="0.25".*data-object-id="l"/s);
  });
});
