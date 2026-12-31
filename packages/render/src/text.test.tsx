import type { TextBox } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';
import { MathContext } from './text.tsx';

const box: TextBox = {
  type: 'text',
  id: 't',
  opacity: 1,
  x: 72,
  y: 36,
  width: 288,
  height: 100,
  rotation: 0,
  autoHeight: false,
  verticalAlign: 'middle',
  padding: { top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 },
  fill: 'none',
  stroke: null,
  style: { fontFamily: 'Source Sans 3', fontSize: 20, color: '#1f2328', bold: false, italic: false, align: 'left', lineHeight: 1.2 },
  content: {
    type: 'doc',
    content: [
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Bold', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#ff0000' } }] },
                  { type: 'text', text: ' and ' },
                  { type: 'inlineMath', attrs: { latex: 'x^2' } },
                ],
              },
            ],
          },
        ],
      },
      { type: 'displayMath', attrs: { latex: '\\int f' } },
      { type: 'paragraph', attrs: { textAlign: 'center' } },
    ],
  },
};

describe('TextBoxView', () => {
  it('positions the box with a pt translate and renders rich text', () => {
    const html = renderToStaticMarkup(<SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [box] }} />);
    expect(html).toContain('transform:translate(72pt, 36pt)');
    expect(html).toContain('width:288pt;height:100pt');
    expect(html).toContain('class="cd-text v-middle"');
    expect(html).toContain('<ul><li><p><strong><span style="color:#ff0000">Bold</span></strong> and ');
    expect(html).toContain('<code class="cd-math-source">x^2</code>');
    expect(html).toContain('<div class="cd-display-math"><code class="cd-math-source display">\\int f</code></div>');
    expect(html).toContain('<p style="text-align:center"><br/></p>');
  });

  it('draws math with the provided component', () => {
    const html = renderToStaticMarkup(
      <MathContext value={({ latex }) => <svg data-tex={latex} />}>
        <SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [box] }} />
      </MathContext>,
    );
    expect(html).toContain('<svg data-tex="x^2">');
  });
});

describe('fitting and display equations (decision 0020)', () => {
  const html = (o: Partial<TextBox>) =>
    renderToStaticMarkup(
      <MathContext value={({ latex, display }) => <svg data-tex={latex} data-display={String(display)} />}>
        <SlideContent size={{ width: 960, height: 540 }} slide={{ id: 's', objects: [{ ...box, ...o }] }} />
      </MathContext>,
    );

  it('fitted text is zoomed by its stored scale, the insets unchanged', () => {
    const out = html({ autofit: 'shrink', fontScale: 0.5 });
    expect(out).toContain('zoom:0.5');
    expect(out).toContain('padding:7.2pt 14.4pt 7.2pt 14.4pt');
    expect(html({ fontScale: 0.5 })).not.toContain('zoom');
  });

  it('an equation alone in its paragraph is drawn as display math, unless kept inline', () => {
    const doc = (attrs: Record<string, unknown>) => ({ type: 'doc' as const, content: [{ type: 'paragraph', content: [{ type: 'inlineMath', attrs: { latex: 'e^x', ...attrs } }] }] });
    expect(html({ content: doc({}) })).toMatch(/<p class="cd-auto-display"[^>]*><svg data-tex="e\^x" data-display="true"/);
    expect(html({ content: doc({ inline: true }) })).toContain('data-display="false"');
  });
});
