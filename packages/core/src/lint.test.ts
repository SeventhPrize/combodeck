/// <reference types="node" />
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseBundle } from './bundle.ts';
import { contrast, lintDeck } from './lint.ts';
import { readBundleFiles } from './node/index.ts';
import { createDeck, SlideObjectSchema, type Deck } from './schema.ts';
import { DEFAULT_THEME } from './theme.ts';
import { expandShorthand } from './textHost.ts';

const text = (o: Record<string, unknown>) => SlideObjectSchema.parse(expandShorthand({ type: 'text', x: 40, y: 40, width: 400, height: 60, ...o }));
const deckWith = (objects: unknown[]): Deck => ({ ...createDeck(), slides: [{ id: 's', objects: objects as Deck['slides'][0]['objects'] }] });
const rules = (d: Deck) => lintDeck(d, DEFAULT_THEME).map((f) => `${f.rule}:${f.object ?? ''}`);

describe('lint', () => {
  it('finds nothing to say about the demo deck', async () => {
    const parsed = parseBundle(await readBundleFiles(fileURLToPath(new URL('../../../examples/demo.combodeck/', import.meta.url))));
    if (!parsed.ok) throw new Error('demo deck invalid');
    expect(lintDeck(parsed.deck, DEFAULT_THEME)).toEqual([]);
  });

  it('flags objects off the slide', () => {
    expect(rules(deckWith([text({ id: 'a', x: 2000, content: 'x' }), text({ id: 'b', x: 800, content: 'x' })]))).toEqual(['off-slide:a', 'off-slide:b']);
  });

  it('flags small text, scaled for posters, but not sub/superscripts', () => {
    expect(rules(deckWith([text({ id: 'a', content: 'tiny', style: { fontSize: 9 } }), text({ id: 'b', content: 'x^2^ fine' })]))).toEqual(['small-text:a']);
    const poster = { ...deckWith([text({ id: 'a', content: 'body', style: { fontSize: 20 } })]), slideSize: { width: 2384, height: 3370 } };
    expect(rules(poster)).toEqual(['small-text:a']);
  });

  it('flags mixed fonts and low contrast', () => {
    const d = deckWith([
      text({ id: 'a', content: 'one', style: { fontFamily: 'Georgia' } }),
      text({ id: 'b', y: 120, content: 'two', style: { fontFamily: 'Arial' } }),
      text({ id: 'c', y: 200, content: 'three [x]{font=Courier} pale', style: { color: '#dddddd' } }),
    ]);
    expect(rules(d)).toEqual(['low-contrast:c', 'mixed-fonts:']);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
  });

  it('flags text that likely overflows a fixed box', () => {
    const long = 'word '.repeat(200);
    expect(rules(deckWith([text({ id: 'a', content: long, autoHeight: false }), text({ id: 'b', content: 'short', autoHeight: false })]))).toEqual(['overflow:a']);
  });
});

describe('outline', () => {
  it('outlines the demo deck', async () => {
    const { outlineDeck } = await import('./outline.ts');
    const loaded = parseBundle(await readBundleFiles(fileURLToPath(new URL('../../../examples/demo.combodeck/', import.meta.url))));
    if (!loaded.ok) throw new Error('demo deck invalid');
    const outline = outlineDeck(loaded.deck);
    expect(outline.length).toBe(loaded.deck.slides.length);
    expect(outline[0]!.index).toBe(1);
    expect(outline.some((s) => s.title.length > 0)).toBe(true);
    for (const s of outline) for (const o of s.objects) expect(o.box.width).toBeGreaterThanOrEqual(0);
  });
});
