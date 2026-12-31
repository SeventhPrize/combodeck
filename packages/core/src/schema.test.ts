import { describe, expect, it } from 'vitest';
import { DeckSchema, SLIDE_SIZE_PRESETS, SlideObjectSchema, createDeck } from './schema.ts';

describe('deck schema', () => {
  it('accepts a newly created deck', () => {
    const deck = createDeck('Test talk');
    expect(DeckSchema.parse(deck)).toEqual(deck);
    expect(deck.slides).toHaveLength(1);
    expect(deck.slideSize).toEqual(SLIDE_SIZE_PRESETS['16:9']);
  });

  it('gives each slide a distinct id', () => {
    const ids = new Set(Array.from({ length: 50 }, () => createDeck().slides[0]?.id));
    expect(ids.size).toBe(50);
  });

  it('rejects a non-positive slide size', () => {
    const deck = { ...createDeck(), slideSize: { width: 0, height: 540 } };
    expect(DeckSchema.safeParse(deck).success).toBe(false);
  });

  it('rejects an unknown unit', () => {
    const deck = { ...createDeck(), units: 'furlong' };
    expect(DeckSchema.safeParse(deck).success).toBe(false);
  });

  it("opens an older deck's live script and drops it (scripts were removed in the v1 review)", () => {
    const o = SlideObjectSchema.parse({ type: 'image', id: 'fig', x: 0, y: 0, width: 100, height: 50, live: { path: '../fig.svg', script: { command: 'python plot.py' } } });
    expect(o.type === 'image' && o.live).toEqual({ path: '../fig.svg', frozen: false });
  });
});
