import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { CommandError } from './commands.ts';
import { createDeck, type Deck, type Rect } from './schema.ts';
import { DocumentSession } from './session.ts';

const rect = { type: 'rect', x: 10, y: 10, width: 100, height: 50 };

function session(): DocumentSession {
  const deck: Deck = { ...createDeck(), slides: [{ id: 's1', objects: [] }] };
  return new DocumentSession(deck, createRegistry());
}

describe('commands', () => {
  it('adds, duplicates, moves and deletes slides', () => {
    const s = session();
    const { id: a } = s.execute<{ id: string }>('slide.add', { after: 's1' });
    const { id: b } = s.execute<{ id: string }>('slide.add', { after: 's1', id: 'mine' });
    expect(b).toBe('mine');
    expect(s.deck.slides.map((x) => x.id)).toEqual(['s1', 'mine', a]);
    s.execute('slide.move', { ids: ['s1'], index: 2 });
    expect(s.deck.slides.map((x) => x.id)).toEqual(['mine', a, 's1']);
    s.execute('slide.delete', { ids: ['mine'] });
    expect(s.deck.slides.map((x) => x.id)).toEqual([a, 's1']);
  });

  it('duplicates a slide with fresh object ids', () => {
    const s = session();
    const { id: obj } = s.execute<{ id: string }>('object.add', { slide: 's1', object: rect });
    const { id: copy } = s.execute<{ id: string }>('slide.duplicate', { id: 's1' });
    const dup = s.deck.slides[1]!;
    expect(dup.id).toBe(copy);
    expect(dup.objects).toHaveLength(1);
    expect(dup.objects[0]!.id).not.toBe(obj);
    expect({ ...dup.objects[0], id: obj }).toEqual(s.deck.slides[0]!.objects[0]);
  });

  it('validates arguments and objects, changing nothing on failure', () => {
    const s = session();
    const before = s.deck;
    expect(() => s.execute('slide.add', { after: 'nope' })).toThrow(CommandError);
    expect(() => s.execute('object.add', { slide: 's1', object: { ...rect, width: -5 } })).toThrow(/width/);
    expect(() => s.execute('no.such')).toThrow(/unknown command/);
    expect(() => s.execute('slide.add', { id: 's1' })).toThrow(/already used/);
    expect(s.deck).toBe(before);
    expect(s.undoLabel).toBeUndefined();
  });

  it('updates object properties with validation', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's1', object: rect });
    s.execute('object.update', { slide: 's1', id, props: { fill: '#112233', stroke: { color: '#000000', width: 2 } } });
    expect(s.deck.slides[0]!.objects[0]).toMatchObject({ fill: '#112233', stroke: { width: 2 } });
    expect(() => s.execute('object.update', { slide: 's1', id, props: { fill: 'rgb(1, 2, 3)' } })).toThrow(CommandError);
    expect(() => s.execute('object.update', { slide: 's1', id, props: { fill: 'none' } })).not.toThrow();
    s.execute('object.update', { slide: 's1', id, props: { fill: 'accent2' } });
    expect(s.deck.slides[0]!.objects[0]).toMatchObject({ fill: 'accent2' });
    expect(() => s.execute('object.update', { slide: 's1', id, props: { type: 'ellipse' } })).toThrow(CommandError);
  });

  it('lists every command with a title and description', () => {
    for (const c of createRegistry().list()) {
      expect(c.id).toMatch(/^[a-z]+\.[a-zA-Z]+$/);
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.description.length).toBeGreaterThan(0);
    }
  });
});

describe('undo and redo', () => {
  it('undoes and redoes through patches', () => {
    const s = session();
    const start = s.deck;
    s.execute('slide.add', { id: 'x' });
    s.execute('deck.setTitle', { title: 'T' });
    const end = s.deck;
    expect(s.undoLabel).toBe('Rename deck');
    s.undo();
    s.undo();
    expect(s.deck).toEqual(start);
    expect(s.undo()).toBe(false);
    s.redo();
    s.redo();
    expect(s.deck).toEqual(end);
    expect(s.redo()).toBe(false);
  });

  it('clears redo after a new command', () => {
    const s = session();
    s.execute('slide.add', {});
    s.undo();
    s.execute('deck.setTitle', { title: 'T' });
    expect(s.redoLabel).toBeUndefined();
  });

  it('amends the previous undo step without clearing redo', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's1', object: rect });
    s.execute('object.update', { slide: 's1', id, props: { x: 50 } });
    s.execute('object.update', { slide: 's1', id, props: { y: 60 } });
    s.undo();
    s.execute('object.update', { slide: 's1', id, props: { width: 33 } }, { amend: true });
    expect(s.redoLabel).toBeDefined();
    s.undo();
    const r = s.deck.slides[0]!.objects[0]! as { x: number; width: number };
    expect(r.x).not.toBe(50);
    expect(r.width).not.toBe(33);
  });

  it('coalesces commands with the same key into one undo step', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's1', object: rect });
    for (let x = 11; x <= 20; x++) s.execute('object.update', { slide: 's1', id, props: { x } }, { coalesceKey: 'drag' });
    expect((s.deck.slides[0]!.objects[0] as Rect).x).toBe(20);
    s.undo();
    expect((s.deck.slides[0]!.objects[0] as Rect).x).toBe(10);
    s.redo();
    expect((s.deck.slides[0]!.objects[0] as Rect).x).toBe(20);
  });

  it('records a no-op command as nothing', () => {
    const s = session();
    s.execute('slide.move', { ids: ['s1'], index: 0 });
    expect(s.undoLabel).toBeUndefined();
  });

  it('applies an external change as small undoable patches', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's1', object: rect });
    const next = structuredClone(s.deck) as Deck;
    (next.slides[0]!.objects[0] as Rect).x = 99;
    next.title = 'From disk';
    const changes: number[] = [];
    s.subscribe((c) => {
      if (c.kind === 'external') changes.push(c.patches.length);
    });
    expect(s.applyExternal(next)).toBe(true);
    expect(changes).toEqual([2]);
    expect(s.deck).toEqual(next);
    expect(s.applyExternal(structuredClone(next))).toBe(false);
    s.undo();
    expect(s.deck.slides[0]!.objects[0]).toMatchObject({ id, x: 10 });
  });

  it('notifies listeners and bumps the version', () => {
    const s = session();
    const kinds: string[] = [];
    s.subscribe((c) => kinds.push(c.kind));
    s.execute('slide.add', {});
    s.undo();
    s.redo();
    s.reset(createDeck());
    expect(kinds).toEqual(['command', 'undo', 'redo', 'reset']);
    expect(s.version).toBe(4);
  });
});

describe('executeScript', () => {
  it('runs every step as one undo step', () => {
    const s = session();
    const r = s.executeScript([
      { command: 'object.add', args: { slide: 's1', object: rect } },
      { command: 'object.add', args: { slide: 's1', object: rect } },
    ]);
    expect(r.results).toHaveLength(2);
    expect(s.deck.slides[0]!.objects).toHaveLength(2);
    s.undo();
    expect(s.deck.slides[0]!.objects).toHaveLength(0);
  });

  it('changes nothing when a step fails', () => {
    const s = session();
    expect(() =>
      s.executeScript([
        { command: 'object.add', args: { slide: 's1', object: rect } },
        { command: 'no.such', args: {} },
      ]),
    ).toThrow(/step 2/);
    expect(s.deck.slides[0]!.objects).toHaveLength(0);
    expect(s.undoLabel).toBeUndefined();
  });
});
