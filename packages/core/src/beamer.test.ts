import { describe, expect, it } from 'vitest';
import { DocumentSession } from './session.ts';
import { createRegistry } from './builtins.ts';
import { inheritedObjects, slideNumbers, slideSections } from './inherit.ts';
import { markdownToDoc } from './markdown.ts';
import { plainText } from './richtext.ts';
import { DeckSchema, createDeck, type Deck } from './schema.ts';

const createSession = (d: Deck) => {
  const s = new DocumentSession(d, createRegistry());
  return Object.assign(s, { run: (id: string, args: unknown) => s.execute(id, args) });
};

const text = (id: string, md: string) => ({ id, type: 'text', x: 0, y: 0, width: 100, height: 40, content: markdownToDoc(md) });

function deck(): Deck {
  return DeckSchema.parse({
    ...createDeck(),
    title: 'T',
    slides: [
      { id: 'm', hidden: true, section: 'Ignored', objects: [text('foot', '{section}')] },
      { id: 'a', parent: 'm', section: 'Intro', objects: [text('t1', 'One'), text('t2', 'Two')] },
      { id: 'a2', parent: 'a', restyle: { t1: { opacity: 0.3 } }, objects: [] },
      { id: 'a3', parent: 'a2', restyle: { t2: { alert: true } }, objects: [] },
      { id: 'b', section: 'Method', objects: [] },
      { id: 'c', objects: [] },
    ],
  });
}

describe('build steps (decision 0021)', () => {
  it('restyles inherited objects and passes the change on', () => {
    const d = deck();
    const a3 = d.slides.find((s) => s.id === 'a3')!;
    const shown = Object.fromEntries(inheritedObjects(d, a3).map((o) => [o.id, o]));
    expect(shown['t1']!.opacity).toBe(0.3);
    expect((shown['t2'] as { alert?: boolean }).alert).toBe(true);
    // The parent itself is unchanged.
    expect((inheritedObjects(d, d.slides.find((s) => s.id === 'a2')!).find((o) => o.id === 't2') as { alert?: boolean }).alert).toBeUndefined();
  });

  it('ignores a restyle that does not fit the object', () => {
    const d = deck();
    const a2 = { ...d.slides.find((s) => s.id === 'a2')!, restyle: { t1: { opacity: 7 } } };
    expect(inheritedObjects(d, a2).find((o) => o.id === 't1')!.opacity).toBe(1);
  });

  it('counts build steps within a frame', () => {
    const n = slideNumbers(deck());
    expect([n.get('a'), n.get('a2'), n.get('a3'), n.get('b')].map((x) => `${x!.number}.${x!.step}`)).toEqual(['1.1', '1.2', '1.3', '2.1']);
  });

  it('slide.restyle merges, clears and checks properties', () => {
    const s = createSession(deck());
    s.run('slide.restyle', { slide: 'a2', ids: ['t2'], props: { alert: true } });
    expect(s.deck.slides.find((x) => x.id === 'a2')!.restyle).toEqual({ t1: { opacity: 0.3 }, t2: { alert: true } });
    s.run('slide.restyle', { slide: 'a2', ids: ['t1'], props: { opacity: null } });
    s.run('slide.restyle', { slide: 'a2', ids: ['t2'], props: null });
    expect(s.deck.slides.find((x) => x.id === 'a2')!.restyle).toBeUndefined();
    expect(() => s.run('slide.restyle', { slide: 'a2', ids: ['t1'], props: { opacity: 'x' } })).toThrow();
    expect(() => s.run('slide.restyle', { slide: 'a2', ids: ['nope'], props: { opacity: 0.5 } })).toThrow(/does not inherit/);
    s.undo();
    s.undo();
    expect(s.deck.slides.find((x) => x.id === 'a2')!.restyle).toEqual({ t1: { opacity: 0.3 }, t2: { alert: true } });
  });

  it('bolds an inherited text box by merging into its text style', () => {
    const s = createSession(deck());
    s.run('slide.restyle', { slide: 'a2', ids: ['t2'], props: { style: { bold: true } } });
    const a2 = s.deck.slides.find((x) => x.id === 'a2')!;
    const t2 = inheritedObjects(s.deck, a2).find((o) => o.id === 't2') as Extract<Deck['slides'][number]['objects'][number], { type: 'text' }>;
    const parent = s.deck.slides.find((x) => x.id === 'a')!.objects.find((o) => o.id === 't2') as typeof t2;
    expect(t2.style).toEqual({ ...parent.style, bold: true });
  });

  it('reads alerts from Markdown', () => {
    const marks = (md: string) => markdownToDoc(md).content![0]!.content!.map((n) => [n.text, n.marks ?? []]);
    expect(marks('a \\alert{b} c')).toEqual([['a ', []], ['b', [{ type: 'alert' }]], [' c', []]]);
    expect(marks('\\alert<2->{b}')).toEqual([['b', [{ type: 'alert', attrs: { from: 2 } }]]]);
    expect(marks('[b]{alert=3 color=accent1}')).toEqual([['b', [{ type: 'alert', attrs: { from: 3 } }, { type: 'textStyle', attrs: { color: 'accent1' } }]]]);
    expect(marks('[b]{.alert}')).toEqual([['b', [{ type: 'alert' }]]]);
  });
});

describe('sections (decision 0021)', () => {
  it('lists shown sections and the section of each slide', () => {
    const { titles, of } = slideSections(deck());
    expect(titles).toEqual(['Intro', 'Method']);
    expect([of.get('m'), of.get('a'), of.get('a3'), of.get('b'), of.get('c')]).toEqual([undefined, 0, 0, 1, 1]);
  });

  it('slide.setSection sets and clears a title', () => {
    const s = createSession(deck());
    s.run('slide.setSection', { id: 'c', section: '  Results ' });
    expect(s.deck.slides.at(-1)!.section).toBe('Results');
    s.run('slide.setSection', { id: 'c', section: null });
    expect(s.deck.slides.at(-1)!.section).toBeUndefined();
  });

  it('reads an agenda line from Markdown', () => {
    const doc = markdownToDoc('# Plan\n{agenda}');
    expect(doc.content![1]).toEqual({ type: 'agenda' });
    expect(plainText(doc)).toBe('Plan\n{agenda}');
  });
});
