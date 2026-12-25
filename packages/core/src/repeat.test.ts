import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { createDeck, type ConnectorObject, type Deck, type Rect } from './schema.ts';

const reg = createRegistry();
const start = (): Deck => {
  let d: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
  d = reg.run(d, 'object.add', { slide: 's', object: { type: 'rect', id: 'a', x: 0, y: 0, width: 50, height: 20 } }).deck;
  d = reg.run(d, 'object.add', { slide: 's', object: { type: 'rect', id: 'b', x: 200, y: 0, width: 50, height: 20 } }).deck;
  d = reg.run(d, 'object.add', { slide: 's', object: { type: 'connector', id: 'c', from: { object: 'a', anchor: 'right' }, to: { object: 'b', anchor: 'left' }, points: [{ x: 50, y: 10 }, { x: 200, y: 10 }] } }).deck;
  return d;
};

describe('duplicate and repeat', () => {
  it('duplicates objects with new ids, moved, in front; connectors join the copies', () => {
    const r = reg.run(start(), 'object.duplicate', { slide: 's', ids: ['a', 'b', 'c'], dx: 0, dy: 100 });
    const ids = (r.result as { ids: string[] }).ids;
    expect(ids).toHaveLength(3);
    const objects = r.deck.slides[0]!.objects;
    expect(objects.map((o) => o.id).slice(3)).toEqual(ids);
    expect((objects[3] as Rect).y).toBe(100);
    const c = objects[5] as ConnectorObject;
    expect(c.from?.object).toBe(ids[0]);
    expect(c.to?.object).toBe(ids[1]);
    expect(c.points[0]).toEqual({ x: 50, y: 110 });
  });

  it('a connector copied without its ends keeps them', () => {
    const r = reg.run(start(), 'object.duplicate', { slide: 's', ids: ['c'] });
    const c = r.deck.slides[0]!.objects.at(-1) as ConnectorObject;
    expect([c.from?.object, c.to?.object]).toEqual(['a', 'b']);
  });

  it('repeats objects in a grid with gaps', () => {
    const r = reg.run(start(), 'object.repeat', { slide: 's', ids: ['a'], rows: 2, columns: 3, gapX: 10, gapY: 5 });
    const ids = (r.result as { ids: string[] }).ids;
    expect(ids).toHaveLength(5);
    const at = r.deck.slides[0]!.objects.filter((o) => ids.includes(o.id)).map((o) => [(o as Rect).x, (o as Rect).y]);
    expect(at).toEqual([[60, 0], [120, 0], [0, 25], [60, 25], [120, 25]]);
    expect(() => reg.run(start(), 'object.repeat', { slide: 's', ids: ['a'], rows: 100, columns: 100 })).toThrow(/at most 1000/);
  });

  it('duplicating a slide reattaches its connectors to the copies', () => {
    const r = reg.run(start(), 'slide.duplicate', { id: 's' });
    const copy = r.deck.slides[1]!;
    const c = copy.objects.find((o) => o.type === 'connector') as ConnectorObject;
    expect(copy.objects.map((o) => o.id)).toContain(c.from?.object);
    expect(copy.objects.map((o) => o.id)).toContain(c.to?.object);
  });
});

describe('commands inside a group', () => {
  const grouped = (): Deck => reg.run(start(), 'object.group', { slide: 's', ids: ['a', 'b'], id: 'g' }).deck;
  const group = (d: Deck) => d.slides[0]!.objects.find((o) => o.id === 'g') as Extract<Deck['slides'][number]['objects'][number], { type: 'group' }>;

  it('moves, rotates, orders and duplicates children in place', () => {
    let d = reg.run(grouped(), 'object.move', { slide: 's', ids: ['a'], dx: 5, dy: 0 }).deck;
    expect((group(d).children[0] as Rect).x).toBe(5);
    d = reg.run(d, 'object.order', { slide: 's', ids: ['a'], to: 'front' }).deck;
    expect(group(d).children.map((o) => o.id)).toEqual(['b', 'a']);
    const r = reg.run(d, 'object.duplicate', { slide: 's', ids: ['b'], dx: 0, dy: 30 });
    expect(group(r.deck).children).toHaveLength(3);
    d = reg.run(d, 'object.setFrame', { slide: 's', id: 'b', rotation: 90 }).deck;
    expect((group(d).children[0] as Rect).rotation).toBe(90);
  });

  it('deletes children, and the group when it is left empty', () => {
    let d = reg.run(grouped(), 'object.delete', { slide: 's', ids: ['a'] }).deck;
    expect(group(d).children.map((o) => o.id)).toEqual(['b']);
    d = reg.run(d, 'object.delete', { slide: 's', ids: ['b'] }).deck;
    expect(group(d)).toBeUndefined();
  });

  it('refuses objects from different places in one command', () => {
    expect(() => reg.run(grouped(), 'object.move', { slide: 's', ids: ['a', 'c'], dx: 1, dy: 1 })).toThrow(/not side by side/);
  });
});
