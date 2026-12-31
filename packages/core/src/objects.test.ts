import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { createDeck, type Deck, type Ellipse, type Group, type Line, type Rect } from './schema.ts';
import { DocumentSession } from './session.ts';
import { objectBounds } from './transform.ts';

function session(): DocumentSession {
  const deck: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
  return new DocumentSession(deck, createRegistry());
}
const add = (s: DocumentSession, object: Record<string, unknown>) =>
  s.execute<{ id: string }>('object.add', { slide: 's', object }).id;
const objects = (s: DocumentSession) => s.deck.slides[0]!.objects;
const ids = (s: DocumentSession) => objects(s).map((o) => o.id);

describe('shape objects', () => {
  it('adds every shape with defaults', () => {
    const s = session();
    add(s, { type: 'rect', x: 0, y: 0, width: 10, height: 10, cornerRadius: 3 });
    add(s, { type: 'ellipse', x: 0, y: 0, width: 10, height: 20 });
    add(s, { type: 'line', x1: 0, y1: 0, x2: 10, y2: 10, endArrow: 'triangle' });
    const [r, e, l] = objects(s) as [Rect, Ellipse, Line];
    expect(r).toMatchObject({ cornerRadius: 3, opacity: 1, rotation: 0 });
    expect(e.type).toBe('ellipse');
    expect(l).toMatchObject({ startArrow: 'none', endArrow: 'triangle', stroke: { width: 1.5, dash: 'solid' } });
  });

  it('adds a group with children and checks ids deck-wide', () => {
    const s = session();
    const g = add(s, {
      type: 'group',
      children: [
        { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
        { type: 'ellipse', id: 'e1', x: 20, y: 0, width: 10, height: 10 },
      ],
    });
    expect((objects(s)[0] as Group).children.map((c) => c.id)).toContain('e1');
    expect(() => add(s, { type: 'rect', id: 'e1', x: 0, y: 0, width: 1, height: 1 })).toThrow(/already used/);
    expect(() => add(s, { type: 'group', children: [] })).toThrow();
    expect(ids(s)).toEqual([g]);
  });

  it('updates stroke styles and rejects bad values', () => {
    const s = session();
    const r = add(s, { type: 'rect', x: 0, y: 0, width: 10, height: 10 });
    s.execute('object.update', {
      slide: 's',
      ids: [r],
      props: { stroke: { color: '#000000', width: 0.5, dash: [2, 1], cap: 'round', join: 'bevel' }, opacity: 0.5 },
    });
    expect(objects(s)[0]).toMatchObject({ opacity: 0.5, stroke: { dash: [2, 1], cap: 'round' } });
    expect(() => s.execute('object.update', { slide: 's', id: r, props: { opacity: 2 } })).toThrow();
    expect(() => s.execute('object.update', { slide: 's', id: r, ids: [r], props: {} })).toThrow(/exactly one/);
  });
});

describe('arranging', () => {
  function three(): DocumentSession {
    const s = session();
    for (const id of ['a', 'b', 'c', 'd']) add(s, { type: 'rect', id, x: 0, y: 0, width: 10, height: 10 });
    return s;
  }

  it('changes z-order', () => {
    const s = three();
    s.execute('object.order', { slide: 's', ids: ['a'], to: 'front' });
    expect(ids(s)).toEqual(['b', 'c', 'd', 'a']);
    s.execute('object.order', { slide: 's', ids: ['a'], to: 'back' });
    s.execute('object.order', { slide: 's', ids: ['a', 'b'], to: 'forward' });
    expect(ids(s)).toEqual(['c', 'a', 'b', 'd']);
    s.execute('object.order', { slide: 's', ids: ['d'], to: 'backward' });
    expect(ids(s)).toEqual(['c', 'a', 'd', 'b']);
    const label = s.undoLabel;
    s.execute('object.order', { slide: 's', ids: ['c'], to: 'back' });
    expect(s.undoLabel).toBe(label); // already at the back: no change, no undo step
  });

  it('groups and ungroups in place', () => {
    const s = three();
    const { id } = s.execute<{ id: string }>('object.group', { slide: 's', ids: ['c', 'a'] });
    expect(ids(s)).toEqual(['b', id, 'd']);
    expect((objects(s)[1] as Group).children.map((c) => c.id)).toEqual(['a', 'c']);
    s.execute('object.update', { slide: 's', id, props: { opacity: 0.5 } });
    const { ids: freed } = s.execute<{ ids: string[] }>('object.ungroup', { slide: 's', ids: [id] });
    expect(freed).toEqual(['a', 'c']);
    expect(ids(s)).toEqual(['b', 'a', 'c', 'd']);
    expect(objects(s)[1]!.opacity).toBe(0.5);
  });

  it('moves, scales and rotates groups as a whole', () => {
    const s = session();
    add(s, { type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 100 });
    add(s, { type: 'line', id: 'l', x1: 100, y1: 100, x2: 200, y2: 200 });
    const { id } = s.execute<{ id: string }>('object.group', { slide: 's', ids: ['r', 'l'] });
    s.execute('object.move', { slide: 's', ids: [id], dx: 10, dy: 20 });
    expect(objectBounds(objects(s)[0]!)).toEqual({ minX: 10, minY: 20, maxX: 210, maxY: 220 });
    s.execute('object.setFrame', { slide: 's', id, width: 100, height: 100 });
    expect(objectBounds(objects(s)[0]!)).toEqual({ minX: 10, minY: 20, maxX: 110, maxY: 120 });
    s.execute('object.rotate', { slide: 's', ids: [id], angle: 90 });
    const g = objects(s)[0] as Group;
    expect((g.children[0] as Rect).rotation).toBe(90);
    const b = objectBounds(g);
    expect(b.minX).toBeCloseTo(10);
    expect(b.maxY).toBeCloseTo(120);
  });

  it('sets an exact frame on a box', () => {
    const s = session();
    const r = add(s, { type: 'rect', x: 0, y: 0, width: 10, height: 10 });
    s.execute('object.setFrame', { slide: 's', id: r, x: 72, y: 36, width: 72.5, rotation: 15 });
    expect(objects(s)[0]).toMatchObject({ x: 72, y: 36, width: 72.5, height: 10, rotation: 15 });
  });

  it('scales a multi-selection from one box to another', () => {
    const s = three();
    s.execute('object.move', { slide: 's', ids: ['b'], dx: 90, dy: 90 });
    s.execute('object.scale', {
      slide: 's',
      ids: ['a', 'b'],
      from: { x: 0, y: 0, width: 100, height: 100 },
      to: { x: 0, y: 0, width: 200, height: 50 },
    });
    expect(objects(s)[1]).toMatchObject({ x: 180, y: 45, width: 20, height: 5 });
  });

  it('aligns to the selection and to the slide', () => {
    const s = session();
    add(s, { type: 'rect', id: 'a', x: 10, y: 0, width: 10, height: 10 });
    add(s, { type: 'rect', id: 'b', x: 50, y: 30, width: 30, height: 10 });
    s.execute('object.align', { slide: 's', ids: ['a', 'b'], edge: 'right' });
    expect((objects(s)[0] as Rect).x).toBe(70);
    s.execute('object.align', { slide: 's', ids: ['a', 'b'], edge: 'middle' });
    expect((objects(s)[0] as Rect).y).toBe(15); // centers on y = 20, the middle of 0..40
    s.execute('object.align', { slide: 's', ids: ['b'], edge: 'center', relativeTo: 'slide' });
    expect((objects(s)[1] as Rect).x).toBe(480 - 15);
  });

  it('distributes with equal gaps', () => {
    const s = session();
    add(s, { type: 'rect', id: 'a', x: 0, y: 0, width: 10, height: 10 });
    add(s, { type: 'rect', id: 'b', x: 15, y: 0, width: 20, height: 10 });
    add(s, { type: 'rect', id: 'c', x: 90, y: 0, width: 10, height: 10 });
    s.execute('object.distribute', { slide: 's', ids: ['c', 'a', 'b'], axis: 'horizontal' });
    expect((objects(s)[1] as Rect).x).toBe(40);
    s.execute('object.distribute', { slide: 's', ids: ['a', 'b', 'c'], axis: 'vertical', relativeTo: 'slide' });
    // Across the slide: first at the top edge, last at the bottom, equal gaps of (540 − 30) / 2.
    expect((objects(s)[0] as Rect).y).toBe(0);
    expect((objects(s)[1] as Rect).y).toBe(265);
    expect((objects(s)[2] as Rect).y).toBe(530);
  });

  it('duplicates a slide with fresh ids inside groups', () => {
    const s = session();
    add(s, { type: 'group', children: [{ type: 'rect', id: 'inner', x: 0, y: 0, width: 1, height: 1 }] });
    s.execute('slide.duplicate', { id: 's' });
    const copy = s.deck.slides[1]!.objects[0] as Group;
    expect(copy.children[0]!.id).not.toBe('inner');
  });
});
