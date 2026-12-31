// The panel review (decision 0039): paint opacity, gradient outlines, objects behind the parent
// slide, slide names, cell type, text opacity and the table border default.
import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { parseBundle, serializeDeck } from './bundle.ts';
import { inheritedObjects, slideObjects } from './inherit.ts';
import { SlideObjectSchema, createDeck, type Deck, type Rect, type TableObject, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';

const rect = (id: string, extra: Record<string, unknown> = {}) => ({ type: 'rect', id, x: 0, y: 0, width: 10, height: 10, ...extra });
const ids = (list: { id: string }[]) => list.map((o) => o.id);

function session(): DocumentSession {
  const s = new DocumentSession({ ...createDeck(), slides: [] } as Deck, createRegistry());
  s.execute('slide.add', { id: 's' });
  return s;
}
const slide = (s: DocumentSession, id = 's') => s.deck.slides.find((x) => x.id === id)!;

describe('paint opacity and gradient outlines', () => {
  it('keeps fill opacity, outline opacity and an outline gradient through the schema and a round trip', () => {
    const s = session();
    const gradient = { kind: 'linear', angle: 0, stops: [{ offset: 0, color: 'accent1' }, { offset: 1, color: '#ffffff' }] };
    s.execute('object.add', { slide: 's', object: rect('r', { fillOpacity: 0.4, stroke: { color: 'accent2', width: 2, opacity: 0.5, gradient } }) });
    const back = parseBundle(serializeDeck(s.deck));
    expect(back.ok).toBe(true);
    const r = (back.ok ? back.deck : s.deck).slides[0]!.objects[0] as Rect;
    expect(r.fillOpacity).toBe(0.4);
    expect(r.stroke).toMatchObject({ opacity: 0.5, gradient: { kind: 'linear', stops: [{ color: 'accent1' }, { color: '#ffffff' }] } });
  });

  it('refuses opacities outside 0 to 1', () => {
    expect(SlideObjectSchema.safeParse(rect('r', { fillOpacity: 1.5 })).success).toBe(false);
    expect(SlideObjectSchema.safeParse(rect('r', { stroke: { color: 'text', width: 1, opacity: -0.1 } })).success).toBe(false);
  });
});

describe('objects behind the parent slide', () => {
  it('draws flagged objects under the inherited ones, and passes the order down to children', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: rect('frame') });
    s.execute('slide.add', { id: 'child', parent: 's' });
    s.execute('object.add', { slide: 'child', object: rect('photo', { behindParent: true }) });
    s.execute('object.add', { slide: 'child', object: rect('label') });
    expect(ids(slideObjects(s.deck, slide(s, 'child')))).toEqual(['photo', 'frame', 'label']);
    // A grandchild draws the child's behind-object under the grandparent's objects too.
    s.execute('slide.add', { id: 'grandchild', parent: 'child' });
    s.execute('object.add', { slide: 'grandchild', object: rect('note') });
    expect(ids(inheritedObjects(s.deck, slide(s, 'grandchild')))).toEqual(['photo', 'frame', 'label']);
    expect(ids(slideObjects(s.deck, slide(s, 'grandchild')))).toEqual(['photo', 'frame', 'label', 'note']);
    // Clearing the flag puts it back in front.
    s.execute('object.update', { slide: 'child', id: 'photo', props: { behindParent: undefined } });
    expect(ids(slideObjects(s.deck, slide(s, 'child')))).toEqual(['frame', 'photo', 'label']);
  });
});

describe('slide names', () => {
  it('names a slide, trims the name, and removes it when empty or null', () => {
    const s = session();
    s.execute('slide.rename', { id: 's', name: '  Results  ' });
    expect(slide(s).name).toBe('Results');
    s.execute('slide.rename', { id: 's', name: '' });
    expect(slide(s).name).toBeUndefined();
    s.execute('slide.rename', { id: 's', name: 'Again' });
    s.execute('slide.rename', { id: 's', name: null });
    expect(slide(s).name).toBeUndefined();
    expect(() => s.execute('slide.rename', { id: 'nope', name: 'x' })).toThrow();
  });
});

describe('cell type', () => {
  it('sets a cell\'s size, colour, bold and italic over the table style, and clears them with null', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', data: [['a', 'b'], ['1', '2']] } });
    s.execute('table.setCells', { slide: 's', id: 't', cells: [{ row: 1, col: 1 }], fontSize: 28, color: 'accent2', bold: true, italic: true });
    const cell = () => (slide(s).objects[0] as TableObject).rows[1]!.cells[1]!;
    expect(cell()).toMatchObject({ fontSize: 28, color: 'accent2', bold: true, italic: true });
    s.execute('table.setCells', { slide: 's', id: 't', cells: [{ row: 1, col: 1 }], fontSize: null, bold: null });
    expect(cell().fontSize).toBeUndefined();
    expect(cell().bold).toBeUndefined();
    expect(cell()).toMatchObject({ color: 'accent2', italic: true });
  });

  it('starts a new table with every border', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'table', id: 't', data: [['a']] } });
    expect((slide(s).objects[0] as TableObject).style.borders).toBe('all');
  });
});

describe('text opacity', () => {
  it('sets the opacity of the whole text, drops the runs\' own, and clears it at 1 or null', () => {
    const s = session();
    const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'textStyle', attrs: { colorOpacity: 0.2, color: 'accent1' } }] }] }] };
    s.execute('object.add', { slide: 's', object: { type: 'text', id: 'x', x: 0, y: 0, width: 100, height: 30, content } });
    s.execute('text.setStyle', { slide: 's', ids: ['x'], colorOpacity: 0.5 });
    const t = () => slide(s).objects[0] as TextBox;
    expect(t().style.colorOpacity).toBe(0.5);
    // The run keeps its colour but loses its own opacity.
    expect(JSON.stringify(t().content)).not.toContain('colorOpacity');
    expect(JSON.stringify(t().content)).toContain('accent1');
    s.execute('text.setStyle', { slide: 's', ids: ['x'], colorOpacity: 1 });
    expect(t().style.colorOpacity).toBeUndefined();
    s.execute('text.setStyle', { slide: 's', ids: ['x'], colorOpacity: 0.3 });
    s.execute('text.setStyle', { slide: 's', ids: ['x'], colorOpacity: null });
    expect(t().style.colorOpacity).toBeUndefined();
  });
});
