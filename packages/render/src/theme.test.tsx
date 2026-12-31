import { docFromPlainText, resolveTheme, type SlideObject } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';
import { ThemeContext } from './theme.tsx';

const theme = resolveTheme({ colors: { accent1: '#112233', background: '#fafafa' }, fonts: { body: 'Fira Sans' } });

function render(objects: SlideObject[]): string {
  return renderToStaticMarkup(
    <ThemeContext value={theme}>
      <SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's1', objects }} />
    </ThemeContext>,
  );
}

const text = {
  content: docFromPlainText('Hello $x$'),
  style: { fontFamily: 'body', fontSize: 20, color: 'accent1', bold: false, italic: false, align: 'center', lineHeight: 1.2 },
  verticalAlign: 'middle',
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
} as const;

describe('themes in rendering', () => {
  it('resolves colour names and font roles, and themes the slide', () => {
    const html = render([
      { type: 'rect', id: 'r', opacity: 1, x: 0, y: 0, width: 100, height: 50, rotation: 0, cornerRadius: 0, fill: 'accent1', stroke: { color: 'nosuch', width: 1, dash: 'solid', cap: 'butt', join: 'miter' } },
    ]);
    expect(html).toContain('fill="#112233"');
    expect(html).toContain('stroke="#ff00ff"'); // unknown names show, rather than vanish
    expect(html).toContain('background:#fafafa');
    expect(html).toContain('--cd-color-accent1:#112233');
  });

  it('draws text inside rectangles and in the inscribed rectangle of ovals', () => {
    const html = render([
      { type: 'rect', id: 'r', opacity: 1, x: 10, y: 20, width: 100, height: 50, rotation: 0, cornerRadius: 0, fill: 'none', stroke: null, text },
      { type: 'ellipse', id: 'e', opacity: 1, x: 0, y: 0, width: 200, height: 100, rotation: 0, fill: 'light', stroke: null, text },
    ]);
    expect(html).toContain('data-text-of="r"');
    expect(html).toContain('width:100pt;height:50pt;transform:translate(10pt, 20pt)');
    expect(html).toMatch(/data-text-of="e"[^>]*width:141\.42\d*pt/);
    expect(html).toContain("font-family:&#x27;Fira Sans&#x27;");
    expect(html).toContain('color:#112233');
    expect(html).toContain('cd-text v-middle');
  });
});
