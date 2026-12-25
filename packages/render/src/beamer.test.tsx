import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SlideObjectSchema, markdownToDoc, type Slide } from '@combodeck/core';
import { SlideContent } from './slide.tsx';

const text = (id: string, md: string, extra: Record<string, unknown> = {}) =>
  SlideObjectSchema.parse({ type: 'text', id, x: 0, y: 0, width: 300, height: 60, content: markdownToDoc(md), ...extra });
const size = { width: 720, height: 405 };
const html = (deck: { title: string; slides: Slide[] }, id: string) =>
  renderToStaticMarkup(<SlideContent slide={deck.slides.find((s) => s.id === id)!} size={size} deck={deck} />);

describe('build steps, sections and equation numbers (decision 0021)', () => {
  const deck = {
    title: 'T',
    slides: [
      { id: 'a', section: 'Intro', objects: [text('t1', 'A \\alert<2>{key} term'), text('t2', 'Plain', { alert: false })] },
      { id: 'a2', parent: 'a', restyle: { t2: { alert: true } }, objects: [] },
      { id: 'b', section: 'Method', objects: [text('t3', '{agenda}'), text('t4', 'In {section}')] },
      { id: 'c', objects: [text('t5', '$$E = mc^2 \\label{eq:e}$$\n\nBy \\eqref{eq:e} and \\ref{eq:x}.')] },
    ] as unknown as Slide[],
  };

  it('alerts a term from its build step on', () => {
    expect(html(deck, 'a')).toMatch(/<span class="cd-alert" data-from="2">key<\/span>/);
    expect(html(deck, 'a2')).toMatch(/<span class="cd-alert on" data-from="2" style="color:#d55e00">key<\/span>/);
  });

  it('alerts a restyled inherited object on the next step', () => {
    expect(html(deck, 'a')).not.toContain('color:#d55e00;font-weight');
    expect(html(deck, 'a2')).toContain('color:#d55e00;font-weight');
  });

  it('lists sections with the current one stressed', () => {
    const h = html(deck, 'b');
    expect(h).toContain('<ol class="cd-agenda" style="--cd-indent:1.2em;--cd-hanging:1.2em"><li class="other">Intro</li><li class="current">Method</li></ol>');
    expect(h).toContain('data-field="section">Method</span>');
  });

  it('shows equation numbers and references', () => {
    // MathView gets the TeX with the label as a tag (SourceMath shows it as text here).
    const h = html(deck, 'c');
    expect(h).toContain('E = mc^2 \\tag{1}');
    expect(h).toContain('<span class="cd-ref" data-ref="eq:e">(1)</span>');
    expect(h).toContain('<span class="cd-ref" data-ref="eq:x">??</span>');
  });
});
