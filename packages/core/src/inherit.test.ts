import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { parseBundle, serializeDeck } from './bundle.ts';
import { buildDepth, childInsertPoint, inheritedObjects, lastSteps, slideNumbers, slideObjects, visibleSlides } from './inherit.ts';
import { createDeck, type Deck } from './schema.ts';
import { DocumentSession } from './session.ts';

const rect = (id: string, x = 0) => ({ type: 'rect', id, x, y: 0, width: 10, height: 10 });

/** master (hidden) → a → a2 → a3, plus b → b2; objects m1, m2 on the master, a1 on a, … */
function session(): DocumentSession {
  const s = new DocumentSession({ ...createDeck(), slides: [] } as Deck, createRegistry());
  s.execute('slide.add', { id: 'master', hidden: true });
  s.execute('object.add', { slide: 'master', object: rect('m1') });
  s.execute('object.add', { slide: 'master', object: { type: 'text', id: 'title', x: 0, y: 0, width: 100, height: 30, placeholder: 'Title', content: '' } });
  s.execute('slide.add', { id: 'a', parent: 'master' });
  s.execute('object.add', { slide: 'a', object: rect('a1') });
  s.execute('slide.add', { id: 'a2', parent: 'a' });
  s.execute('object.add', { slide: 'a2', object: rect('a2-1') });
  s.execute('slide.add', { id: 'a3', parent: 'a2' });
  s.execute('slide.add', { id: 'b', parent: 'master', after: 'a3' });
  s.execute('slide.add', { id: 'b2', parent: 'b' });
  return s;
}
const slide = (s: DocumentSession, id: string) => s.deck.slides.find((x) => x.id === id)!;
const ids = (list: { id: string }[]) => list.map((o) => o.id);

describe('slide inheritance', () => {
  it('shows the parent chain underneath, minus hidden objects, passed on to children', () => {
    const s = session();
    expect(ids(s.deck.slides)).toEqual(['master', 'a', 'a2', 'a3', 'b', 'b2']);
    expect(ids(slideObjects(s.deck, slide(s, 'a3')))).toEqual(['m1', 'title', 'a1', 'a2-1']);
    s.execute('slide.hideInherited', { slide: 'a2', ids: ['a1'], hidden: true });
    expect(ids(inheritedObjects(s.deck, slide(s, 'a2')))).toEqual(['m1', 'title']);
    expect(ids(slideObjects(s.deck, slide(s, 'a3')))).toEqual(['m1', 'title', 'a2-1']);
    expect(() => s.execute('slide.hideInherited', { slide: 'a', ids: ['a2-1'], hidden: true })).toThrow(/does not inherit/);
    s.execute('slide.hideInherited', { slide: 'a2', ids: ['a1'], hidden: false });
    expect(slide(s, 'a2').hide).toBeUndefined();
  });

  it('numbers frames: build steps share their frame number; hidden masters are skipped', () => {
    const s = session();
    expect(ids(visibleSlides(s.deck))).toEqual(['a', 'a2', 'a3', 'b', 'b2']);
    const n = slideNumbers(s.deck);
    expect([...n].map(([id, v]) => `${id}:${v.number}/${v.count}`)).toEqual(['master:1/2', 'a:1/2', 'a2:1/2', 'a3:1/2', 'b:2/2', 'b2:2/2']);
    expect(ids(lastSteps(s.deck))).toEqual(['a3', 'b2']);
  });

  it('rejects cycles and unknown parents; detaching can keep the look', () => {
    const s = session();
    expect(() => s.execute('slide.setParent', { id: 'a', parent: 'a3' })).toThrow(/cycle/);
    expect(() => s.execute('slide.setParent', { id: 'a', parent: 'a' })).toThrow(/own parent/);
    expect(() => s.execute('slide.setParent', { id: 'a', parent: 'nope' })).toThrow(/no slide/);
    s.execute('slide.setParent', { id: 'a2', parent: null, flatten: true });
    const a2 = slide(s, 'a2');
    expect(a2.parent).toBeUndefined();
    expect(a2.objects).toHaveLength(4);
    expect(a2.objects.map((o) => o.id)).not.toContain('m1');
    expect(ids(slideObjects(s.deck, slide(s, 'a3')))).toHaveLength(4);
  });

  it('deleting a parent keeps its children looking the same', () => {
    const s = session();
    s.execute('slide.hideInherited', { slide: 'a', ids: ['m1'], hidden: true });
    const before = slideObjects(s.deck, slide(s, 'a2')).map(({ id: _id, ...o }) => o);
    s.execute('slide.delete', { ids: ['a'] });
    const a2 = slide(s, 'a2');
    expect(a2.parent).toBe('master');
    expect(a2.hide).toEqual(['m1']);
    expect(slideObjects(s.deck, a2).map(({ id: _id, ...o }) => o)).toEqual(before);
  });

  it('fills an inherited placeholder with an own copy', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('slide.fillPlaceholder', { slide: 'b', id: 'title', content: 'Results' });
    const b = slide(s, 'b');
    expect(b.hide).toEqual(['title']);
    const own = b.objects.find((o) => o.id === id)!;
    expect(own).toMatchObject({ type: 'text', x: 0, width: 100 });
    expect(own.type === 'text' && own.placeholder).toBeUndefined();
    expect(own.type === 'text' && own.content.content[0]!.content?.[0]?.text).toBe('Results');
    // b2 inherits b's filled title, not the empty placeholder.
    expect(ids(slideObjects(s.deck, slide(s, 'b2')))).toEqual(['m1', id]);
    expect(() => s.execute('slide.fillPlaceholder', { slide: 'b', id: 'm1' })).toThrow(/no placeholder/);
  });

  it('round-trips through files and rejects parent cycles in them', () => {
    const s = session();
    const files = serializeDeck(s.deck);
    expect(JSON.parse(files.get('slides/master.json')!)).toMatchObject({ hidden: true });
    expect(JSON.parse(files.get('slides/a2.json')!)).toMatchObject({ parent: 'a' });
    const parsed = parseBundle(files);
    expect(parsed.ok && parsed.deck.slides.map((x) => x.parent)).toEqual([undefined, 'master', 'a', 'a2', 'master', 'b']);
    files.set('slides/a.json', JSON.stringify({ id: 'a', parent: 'a3', objects: [] }));
    const broken = parseBundle(files);
    expect(broken.ok).toBe(false);
    expect(!broken.ok && broken.errors.map((e) => e.message).join('\n')).toMatch(/loops back/);
  });
});

describe('where a new child slide goes', () => {
  const deck = (slides: { id: string; parent?: string }[]) => ({ slides: slides.map((s) => ({ ...s, objects: [] })) });
  it('goes after the existing children and their own children', () => {
    const d = deck([{ id: 'p' }, { id: 'c1', parent: 'p' }, { id: 'g', parent: 'c1' }, { id: 'c2', parent: 'p' }, { id: 'next' }]);
    expect(childInsertPoint(d, 'p')).toBe('c2');
    expect(childInsertPoint(d, 'c1')).toBe('g');
  });
  it('goes right after a slide with no children, and ignores children moved elsewhere', () => {
    const d = deck([{ id: 'p' }, { id: 'other' }, { id: 'far', parent: 'p' }]);
    expect(childInsertPoint(d, 'p')).toBe('p');
  });
});

describe('promoting and demoting build steps (M24)', () => {
  // master (hidden) › a › a1 › a11, a › a2; master › b
  const make = () => {
    const s = new DocumentSession({ ...createDeck(), slides: [] } as Deck, createRegistry());
    let last: string | undefined;
    const add = (id: string, parent?: string, hidden?: boolean) => {
      s.execute('slide.add', { id, ...(last ? { after: last } : {}), ...(parent ? { parent } : {}), ...(hidden ? { hidden } : {}) });
      last = id;
    };
    add('m', undefined, true);
    add('a', 'm');
    add('a1', 'a');
    add('a11', 'a1');
    add('a2', 'a');
    add('b', 'm');
    return { deck: () => s.deck, run: (id: string, args: unknown) => s.execute(id, args) };
  };
  const order = (d: Deck) => d.slides.map((s) => `${s.id}<${s.parent ?? ''}`).join(' ');

  it('indents by build steps only, not by masters', () => {
    const { deck } = make();
    const depth = (id: string) => buildDepth(deck(), deck().slides.find((s) => s.id === id)!);
    expect([depth('m'), depth('a'), depth('a1'), depth('a11'), depth('b')]).toEqual([0, 0, 1, 2, 0]);
  });
  it('promotes a step to follow its parent family, with its own children', () => {
    const t = make();
    t.run('slide.promote', { id: 'a1' });
    expect(order(t.deck())).toBe('m< a<m a2<a a1<m a11<a1 b<m');
  });
  it('leaves a slide on a master alone', () => {
    const t = make();
    const before = t.deck();
    t.run('slide.promote', { id: 'b' });
    expect(t.deck()).toBe(before);
  });
  it('demotes a step under its previous sibling', () => {
    const t = make();
    t.run('slide.demote', { id: 'a2' });
    expect(order(t.deck())).toBe('m< a<m a1<a a11<a1 a2<a1 b<m');
    t.run('slide.demote', { id: 'b' });
    expect(t.deck().slides.find((s) => s.id === 'b')!.parent).toBe('a');
    // The first child has no previous sibling.
    const d = t.deck();
    t.run('slide.demote', { id: 'a1' });
    expect(t.deck()).toBe(d);
  });
});
