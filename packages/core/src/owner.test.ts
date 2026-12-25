import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { runScript } from './script.ts';
import { createDeck, SlideObjectSchema, type Deck, type SlideObject } from './schema.ts';

const rect = (id: string, x: number, extra: Record<string, unknown> = {}) => SlideObjectSchema.parse({ type: 'rect', id, x, y: 0, width: 50, height: 50, ...extra });
const deckWith = (objects: SlideObject[]): Deck => ({ ...createDeck(), slides: [{ id: 's', objects }] });

describe('layers and locks', () => {
  const reg = createRegistry();

  it('sets and clears flags, inside groups too', () => {
    let d = deckWith([rect('a', 0), rect('b', 100)]);
    d = reg.run(d, 'object.setFlags', { slide: 's', ids: ['a'], hidden: true, locked: true, owner: 'human' }).deck;
    expect(d.slides[0]!.objects[0]).toMatchObject({ hidden: true, locked: true, owner: 'human' });
    d = reg.run(d, 'object.setFlags', { slide: 's', ids: ['a'], hidden: false, owner: null }).deck;
    const a = d.slides[0]!.objects[0]!;
    expect(a.hidden).toBeUndefined();
    expect(a.owner).toBeUndefined();
    expect(a.locked).toBe(true);
  });

  it('reorders a top-level object', () => {
    let d = deckWith([rect('a', 0), rect('b', 100), rect('c', 200)]);
    d = reg.run(d, 'object.reorder', { slide: 's', id: 'c', index: 0 }).deck;
    expect(d.slides[0]!.objects.map((o) => o.id)).toEqual(['c', 'a', 'b']);
  });

  it('refuses agent changes to human-owned objects, and allows the user', () => {
    const d = deckWith([rect('mine', 0, { owner: 'human' }), rect('free', 100)]);
    const agent = { actor: 'agent' as const };
    expect(() => reg.run(d, 'object.move', { slide: 's', ids: ['mine'], dx: 5, dy: 0 }, agent)).toThrow(/human-owned/);
    expect(() => reg.run(d, 'object.delete', { slide: 's', ids: ['mine'] }, agent)).toThrow(/human-owned/);
    expect(() => reg.run(d, 'object.setFlags', { slide: 's', ids: ['mine'], owner: null }, agent)).toThrow(/human-owned/);
    expect(() => reg.run(d, 'slide.delete', { ids: ['s'] }, agent)).toThrow();
    // Other objects, and z-order changes around it, are fine.
    expect(reg.run(d, 'object.move', { slide: 's', ids: ['free'], dx: 5, dy: 0 }, agent).deck.slides[0]!.objects[1]).toMatchObject({ x: 105 });
    expect(() => reg.run(d, 'object.order', { slide: 's', ids: ['free'], to: 'back' }, agent)).not.toThrow();
    // The user can.
    expect(reg.run(d, 'object.move', { slide: 's', ids: ['mine'], dx: 5, dy: 0 }).deck.slides[0]!.objects[0]).toMatchObject({ x: 5 });
    // Grouping leaves it as it was, but moving the group then changes it.
    const grouped = reg.run(d, 'object.group', { slide: 's', ids: ['mine', 'free'], id: 'g' }, agent).deck;
    expect(() => reg.run(grouped, 'object.move', { slide: 's', ids: ['g'], dx: 5, dy: 0 }, agent)).toThrow(/"mine" is human-owned/);
    // Scripts run as agents name the failing step.
    expect(() => runScript(d, reg, [{ command: 'object.update', args: { slide: 's', id: 'mine', props: { fill: '#000000' } } }], agent)).toThrow(/step 1.*human-owned/);
  });

  it('lets a human-owned connector follow a shape an agent moves', () => {
    const conn = SlideObjectSchema.parse({ type: 'connector', id: 'c', owner: 'human', from: { object: 'a', anchor: 'right' }, to: { object: 'b', anchor: 'left' }, points: [{ x: 50, y: 25 }, { x: 100, y: 25 }] });
    const d = deckWith([rect('a', 0), rect('b', 100), conn]);
    const next = reg.run(d, 'object.move', { slide: 's', ids: ['b'], dx: 50, dy: 0 }, { actor: 'agent' }).deck;
    expect((next.slides[0]!.objects[2] as { points: { x: number }[] }).points.at(-1)!.x).toBe(150);
  });
});
