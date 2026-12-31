import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { blockHeadingText, blockNumbers, codeHeight } from './blocks.ts';
import { createDeck, SlideObjectSchema, type CodeObject, type Deck, type Slide, type TextBox } from './schema.ts';

const box = (id: string, block?: Record<string, unknown>) =>
  SlideObjectSchema.parse({ type: 'text', id, x: 0, y: 0, width: 300, height: 40, content: { type: 'doc', content: [{ type: 'paragraph' }] }, ...(block ? { block } : {}) });

function deckOf(slides: Partial<Slide>[]): Deck {
  return { ...createDeck(), slides: slides.map((s) => ({ objects: [], ...s }) as Slide) };
}

describe('styled blocks', () => {
  it('numbers theorem-like blocks with one counter and algorithms with another, in slide order', () => {
    const deck = deckOf([
      { id: 'a', objects: [box('t1', { kind: 'theorem' }), box('p1', { kind: 'proof' }), box('al1', { kind: 'algorithm' })] },
      { id: 'h', hidden: true, objects: [box('t9', { kind: 'lemma' })] },
      { id: 'b', objects: [box('l1', { kind: 'lemma' }), box('d1', { kind: 'definition', numbered: false }), box('c1', { kind: 'corollary', number: '3.2' })] },
      { id: 'c', parent: 'b', objects: [box('al2', { kind: 'algorithm' })] },
    ]);
    const n = blockNumbers(deck);
    expect(Object.fromEntries(n)).toEqual({ t1: '1', al1: '1', l1: '2', c1: '3.2', al2: '2' });
  });

  it('formats headings', () => {
    expect(blockHeadingText({ kind: 'theorem', numbered: true, title: 'Cauchy–Schwarz' }, '2')).toBe('Theorem 2 (Cauchy–Schwarz).');
    expect(blockHeadingText({ kind: 'proof', numbered: true }, undefined)).toBe('Proof.');
    expect(blockHeadingText({ kind: 'theorem', numbered: true, heading: 'Conjecture' }, '4')).toBe('Conjecture 4.');
    expect(blockHeadingText({ kind: 'algorithm', numbered: true, title: 'Gradient descent' }, '1')).toBe('Algorithm 1 Gradient descent');
  });

  it('sets and clears a block with text.setBlock', () => {
    const reg = createRegistry();
    let d = deckOf([{ id: 'a', objects: [box('t')] }]);
    d = reg.run(d, 'text.setBlock', { slide: 'a', id: 't', block: { kind: 'lemma', title: 'Key' } }).deck;
    expect((d.slides[0]!.objects[0] as TextBox).block).toEqual({ kind: 'lemma', title: 'Key', numbered: true });
    d = reg.run(d, 'text.setBlock', { slide: 'a', id: 't', block: null }).deck;
    expect((d.slides[0]!.objects[0] as TextBox).block).toBeUndefined();
  });
});

describe('code listings', () => {
  it('fits the height to the lines on add and on edit', () => {
    const reg = createRegistry();
    let d = deckOf([{ id: 'a' }]);
    d = reg.run(d, 'object.add', { slide: 'a', object: { type: 'code', id: 'k', x: 0, y: 0, width: 300, source: 'a = 1\nb = 2\n', language: 'python' } }).deck;
    const code = () => d.slides[0]!.objects[0] as CodeObject;
    expect(code().height).toBeCloseTo(codeHeight({ source: 'a\nb', fontSize: 14 }));
    d = reg.run(d, 'code.set', { slide: 'a', id: 'k', source: 'a\nb\nc', fontSize: 10 }).deck;
    expect(code().height).toBeCloseTo((3 * 1.35 + 1.2) * 10);
    expect(code().fill).toBe('light');
  });
});
