import { markdownToDoc, resolveTheme, SlideObjectSchema, type Slide, type SymbolDef } from '@combodeck/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SlideContent } from './slide.tsx';
import { ThemeContext } from './theme.tsx';

const size = { width: 720, height: 405 };
const def: SymbolDef = {
  id: 'symbol-card',
  name: 'Card',
  objects: [
    SlideObjectSchema.parse({ type: 'rect', id: 'card', x: 100, y: 100, width: 200, height: 100 }),
    SlideObjectSchema.parse({ type: 'text', id: 'label', x: 110, y: 110, width: 180, height: 30, content: markdownToDoc('Label') }),
  ],
};
const instance = (id: string, extra: Record<string, unknown> = {}) => SlideObjectSchema.parse({ type: 'symbol', id, symbol: 'symbol-card', x: 0, y: 0, width: 400, height: 200, ...extra });

describe('symbols (decision 0023)', () => {
  it('draws the symbol scaled into each instance, with replaced text', () => {
    const slide = { id: 's1', objects: [instance('a'), instance('b', { x: 400, text: { label: markdownToDoc('Other') } })] } as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide], symbols: [def] }} />);
    expect(html).toContain('translate(0 0) scale(2 2) translate(-100 -100)');
    expect(html).toContain('translate(400 0) scale(2 2) translate(-100 -100)');
    expect(html).toContain('Label');
    expect(html).toContain('Other');
    expect(html.match(/data-object-type="symbol"/g)).toHaveLength(2);
  });

  it('marks an instance whose symbol is missing instead of drawing nothing', () => {
    const slide = { id: 's1', objects: [instance('a')] } as Slide;
    const html = renderToStaticMarkup(<SlideContent slide={slide} size={size} deck={{ title: 'T', slides: [slide] }} />);
    expect(html).toContain('Missing symbol &quot;symbol-card&quot;');
  });
});

describe('theme colours of code and blocks (decision 0023)', () => {
  it('gives code tokens and block headings the theme colours', () => {
    const theme = resolveTheme({ colors: { accent2: '#aa0000' }, code: { keyword: 'accent2' }, blocks: { theorem: '#00aa00' } });
    const code = SlideObjectSchema.parse({ type: 'code', id: 'c', x: 0, y: 0, width: 200, height: 50, source: 'def f(): pass', language: 'python' });
    const thm = SlideObjectSchema.parse({ type: 'text', id: 't', x: 0, y: 100, width: 300, height: 40, content: markdownToDoc('Body'), block: { kind: 'theorem' } });
    const slide = { id: 's1', objects: [code, thm] } as Slide;
    const html = renderToStaticMarkup(
      <ThemeContext value={theme}>
        <SlideContent slide={slide} size={size} />
      </ThemeContext>,
    );
    expect(html).toContain('--cd-code-keyword:#aa0000');
    expect(html).toMatch(/data-block-head="theorem"[^>]*color:#00aa00/);
  });
});
