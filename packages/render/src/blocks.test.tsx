import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SlideObjectSchema, type CodeObject, type Slide } from '@combodeck/core';
import { SlideContent } from './slide.tsx';
import { CodeView, highlightCode } from './code.tsx';

const para = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }] };
const box = (id: string, block: Record<string, unknown>) => SlideObjectSchema.parse({ type: 'text', id, x: 0, y: 0, width: 300, height: 40, content: para, block });
const size = { width: 720, height: 405 };

describe('styled blocks', () => {
  it('shows numbered headings from the deck and a QED mark on proofs', () => {
    const s1 = { id: 's1', objects: [box('a', { kind: 'theorem', title: 'Main' }), box('p', { kind: 'proof' })] } as unknown as Slide;
    const s2 = { id: 's2', objects: [box('b', { kind: 'lemma' }), box('g', { kind: 'algorithm', title: 'SGD' })] } as unknown as Slide;
    const deck = { title: 'T', slides: [s1, s2] };
    const h1 = renderToStaticMarkup(<SlideContent slide={s1} size={size} deck={deck} />);
    expect(h1).toContain('<b>Theorem 1</b> (Main)<b>.</b>');
    expect(h1).toContain('<i>Proof.</i>');
    expect(h1).toContain('cd-qed');
    const h2 = renderToStaticMarkup(<SlideContent slide={s2} size={size} deck={deck} />);
    expect(h2).toContain('<b>Lemma 2</b>');
    expect(h2).toContain('<b>Algorithm 1</b> SGD');
  });
});

describe('code listings', () => {
  it('highlights known languages and escapes everything', () => {
    expect(highlightCode('def f(x):\n    return x < 1\n', 'python')).toContain('<span class="hljs-keyword">def</span>');
    expect(highlightCode('a < b', 'nonsense')).toBe('a &lt; b');
    const o = SlideObjectSchema.parse({ type: 'code', id: 'c', x: 0, y: 0, width: 200, height: 50, source: 'x = 1\ny = 2', language: 'python', lineNumbers: true }) as CodeObject;
    const html = renderToStaticMarkup(<CodeView object={o} />);
    expect(html).toContain('cd-code-gutter');
    expect(html).toContain('1\n2');
  });
});
