// Layouts made from slides (decision 0045): saved in the deck, stamped onto new slides as copies.
import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { parseBundle, serializeDeck } from './bundle.ts';
import { plainText } from './richtext.ts';
import { createDeck, walkObjects, type Deck, type SlideObject, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

/** A deck with a hidden master and a slide on it holding a title, a box and a connector between them. */
function setup() {
  const s = new DocumentSession(createDeck(), createRegistry());
  const first = s.deck.slides[0]!.id;
  s.execute('slide.add', { id: 'master', hidden: true });
  s.execute('object.add', { slide: 'master', object: { type: 'rect', id: 'band', x: 0, y: 0, width: 960, height: 40 } });
  s.execute('object.add', { slide: 'master', object: { type: 'rect', id: 'logo', x: 900, y: 500, width: 40, height: 30 } });
  s.execute('slide.add', { id: 'theorem', parent: 'master' });
  s.execute('slide.hideInherited', { slide: 'theorem', ids: ['logo'], hidden: true });
  s.execute('object.add', { slide: 'theorem', object: { type: 'text', id: 'title', x: 40, y: 40, width: 600, height: 60, content: doc('Main theorem') } });
  s.execute('object.add', { slide: 'theorem', object: { type: 'rect', id: 'box', x: 40, y: 120, width: 300, height: 200 } });
  s.execute('object.add', { slide: 'theorem', object: { type: 'connector', id: 'link', from: { object: 'title', anchor: 'bottom' }, to: { object: 'box', anchor: 'top' } } });
  return { s, first };
}

const slide = (deck: Deck, id: string) => deck.slides.find((x) => x.id === id)!;
const ids = (objects: readonly SlideObject[]) => [...walkObjects(objects)].map((o) => o.id);

describe('layouts made from slides (decision 0045)', () => {
  it('saves a copy of the slide with new ids, its master and what it hides; stamps copies onto new slides', () => {
    const { s } = setup();
    const { id } = s.execute<{ id: string }>('layout.save', { slide: 'theorem', name: 'Theorem slide' });
    expect(id).toBe('layout-theorem-slide');
    const def = s.deck.layouts![0]!;
    expect(def).toMatchObject({ name: 'Theorem slide', parent: 'master', hide: ['logo'] });
    expect(def.objects.map((o) => o.type)).toEqual(['text', 'rect', 'connector']);
    expect(ids(def.objects).some((x) => ['title', 'box', 'link'].includes(x))).toBe(false);

    // Changing the slide afterwards does not change the layout: it is a frozen copy.
    s.execute('object.update', { slide: 'theorem', id: 'box', props: { width: 10 } });
    expect(def.objects[1]).toMatchObject({ width: 300 });

    const { id: made } = s.execute<{ id: string }>('slide.add', { layout: id, after: 'theorem' });
    const stamped = slide(s.deck, made);
    expect(stamped).toMatchObject({ parent: 'master', hide: ['logo'] });
    expect(stamped.objects.map((o) => o.type)).toEqual(['text', 'rect', 'connector']);
    expect((stamped.objects[1] as { width: number }).width).toBe(300);
    // New ids, and the connector follows the copies.
    const [title, box, link] = stamped.objects as [TextBox, SlideObject, Extract<SlideObject, { type: 'connector' }>];
    expect(ids(stamped.objects).some((x) => ids(def.objects).includes(x))).toBe(false);
    expect(link.from?.object).toBe(title.id);
    expect(link.to?.object).toBe(box.id);
    expect(plainText(title.content)).toBe('Main theorem');
    // A second slide from the same layout gets its own ids too.
    const { id: again } = s.execute<{ id: string }>('slide.add', { layout: id });
    expect(ids(slide(s.deck, again).objects).some((x) => ids(stamped.objects).includes(x))).toBe(false);
  });

  it('turns text boxes into prompts when asked', () => {
    const { s } = setup();
    s.execute('layout.save', { slide: 'theorem', name: 'Prompts', prompts: true });
    const title = s.deck.layouts![0]!.objects[0] as TextBox;
    expect(title.placeholder).toBe('Main theorem');
    expect(plainText(title.content)).toBe('');
    const { id } = s.execute<{ id: string }>('slide.add', { layout: 'layout-prompts' });
    expect((slide(s.deck, id).objects[0] as TextBox).placeholder).toBe('Main theorem');
  });

  it('a caller\'s parent wins; a layout whose master is gone stamps without one', () => {
    const { s, first } = setup();
    s.execute('layout.save', { slide: 'theorem', name: 'T' });
    const { id } = s.execute<{ id: string }>('slide.add', { layout: 'layout-t', parent: first });
    expect(slide(s.deck, id)).toMatchObject({ parent: first });
    expect(slide(s.deck, id).hide).toBeUndefined();

    // Deleting the master gives the layout copies of what it showed, as for slides on it.
    s.execute('slide.delete', { ids: ['master'] });
    const def = s.deck.layouts![0]!;
    expect(def.parent).toBeUndefined();
    expect(def.objects.map((o) => o.type)).toEqual(['rect', 'text', 'rect', 'connector']); // the band, not the hidden logo
    const { id: later } = s.execute<{ id: string }>('slide.add', { layout: 'layout-t' });
    expect(slide(s.deck, later).parent).toBeUndefined();
  });

  it('replaces, renames and deletes layouts; names unknown ones', () => {
    const { s, first } = setup();
    s.execute('layout.save', { slide: 'theorem', name: 'T' });
    s.execute('layout.save', { slide: first, layout: 'layout-t' });
    expect(s.deck.layouts).toHaveLength(1);
    expect(s.deck.layouts![0]).toMatchObject({ id: 'layout-t', name: 'T', objects: [] });
    expect(s.deck.layouts![0]!.parent).toBeUndefined();
    s.execute('layout.save', { slide: first, name: 'T' });
    expect(s.deck.layouts!.map((l) => l.id)).toEqual(['layout-t', 'layout-t-2']);
    s.execute('layout.rename', { layout: 'layout-t-2', name: 'Blank copy' });
    expect(s.deck.layouts![1]!.name).toBe('Blank copy');
    s.execute('layout.delete', { layout: 'layout-t' });
    s.execute('layout.delete', { layout: 'layout-t-2' });
    expect(s.deck.layouts).toBeUndefined();
    expect(() => s.execute('slide.add', { layout: 'layout-gone' })).toThrow(/no layout "layout-gone".*built-in.*has none/);
    expect(() => s.execute('layout.save', { slide: first })).toThrow(/needs a `name`/);
    // Built-in layouts still work by name.
    const { id } = s.execute<{ id: string }>('slide.add', { layout: 'titleBody' });
    expect(slide(s.deck, id).objects).toHaveLength(2);
  });

  it('names a built-in layout\'s boxes after the slide, so a script can fill them (decision 0053)', () => {
    const s = new DocumentSession(createDeck(), createRegistry());
    s.execute('slide.add', { id: 'steps', layout: 'titleSidebar' });
    expect(ids(slide(s.deck, 'steps').objects)).toEqual(['steps-title', 'steps-text', 'steps-sidebar']);
    s.execute('object.update', { slide: 'steps', id: 'steps-sidebar', props: { content: '1. Click **Equation**.' } });
    expect(plainText((slide(s.deck, 'steps').objects[2] as TextBox).content)).toContain('Click Equation.');
    s.execute('slide.add', { id: 'cols', layout: 'threeColumns' });
    expect(ids(slide(s.deck, 'cols').objects)).toEqual(['cols-title', 'cols-text', 'cols-text-2', 'cols-text-3']);
    // A taken id gets a fresh one.
    s.execute('object.add', { slide: 'cols', object: { type: 'rect', id: 'again-title', x: 0, y: 0, width: 10, height: 10 } });
    s.execute('slide.add', { id: 'again', layout: 'title' });
    expect(slide(s.deck, 'again').objects[0]!.id).not.toBe('again-title');
  });

  it('undoes in one step, and round-trips through deck.json', () => {
    const { s } = setup();
    s.execute('layout.save', { slide: 'theorem', name: 'T', prompts: true });
    const parsed = parseBundle(serializeDeck(s.deck));
    expect(parsed.ok && parsed.deck.layouts).toEqual(s.deck.layouts);
    s.undo();
    expect(s.deck.layouts).toBeUndefined();
  });
});
