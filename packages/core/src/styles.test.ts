import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { lintDeck } from './lint.ts';
import { createDeck, type Rect, type SlideObject, type SymbolInstance, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';
import { detachedObjects, instanceContent, symbolFrame } from './symbols.ts';
import { parseTheme, resolveTheme, themeFileText } from './theme.ts';
import { plainText } from './richtext.ts';

const theme = resolveTheme({
  styles: {
    callout: { fill: 'accent2', stroke: { color: 'accent1', width: 2 }, cornerRadius: 6, text: { bold: true, color: 'accent1' } },
    quiet: { opacity: 0.5 },
  },
});

function session() {
  const deck = createDeck();
  const s = new DocumentSession(deck, createRegistry());
  s.theme = theme;
  const slide = deck.slides[0]!.id;
  return { s, slide };
}

const objects = (s: DocumentSession) => s.deck.slides[0]!.objects;
const get = <T extends SlideObject>(s: DocumentSession, id: string) => objects(s).find((o) => o.id === id) as T;

describe('named styles (decision 0023)', () => {
  it('reads styles, code and block colours from a theme file, and writes them back', () => {
    const parsed = parseTheme(JSON.stringify({ styles: { 'Key result': { fill: 'none' } }, code: { keyword: 'accent2' }, blocks: { remark: 'muted' } }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.theme.styles['Key result']).toEqual({ fill: 'none' });
    expect(parsed.theme.code.keyword).toBe('accent2');
    expect(parsed.theme.code.string).toBe('#0a3069');
    expect(parsed.theme.blocks).toMatchObject({ theorem: 'accent1', remark: 'muted' });
    const again = parseTheme(themeFileText(parsed.theme));
    expect(again.ok && again.theme).toEqual(parsed.theme);
    expect(parseTheme(JSON.stringify({ styles: { '1bad': {} } })).ok).toBe(false);
  });

  it('applies a style, follows its edits, and unlinks an object edited away from it', () => {
    const { s, slide } = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide, object: { type: 'rect', x: 10, y: 10, width: 100, height: 50, text: 'Hi' } });
    s.execute('object.applyStyle', { slide, ids: [id], style: 'callout' });
    let r = get<Rect>(s, id);
    expect(r).toMatchObject({ namedStyle: 'callout', fill: 'accent2', cornerRadius: 6, stroke: { color: 'accent1', width: 2, dash: 'solid' } });
    expect(r.text?.style).toMatchObject({ bold: true, color: 'accent1', align: 'center' });
    // Moving keeps the link; a new fill breaks it.
    s.execute('object.move', { slide, ids: [id], dx: 5, dy: 0 });
    expect(get<Rect>(s, id).namedStyle).toBe('callout');
    s.execute('object.update', { slide, id, props: { fill: 'accent3' } });
    r = get<Rect>(s, id);
    expect(r.namedStyle).toBeUndefined();
    expect(r.fill).toBe('accent3');
    // Linking by setting the field applies the style too.
    s.execute('object.update', { slide, id, props: { namedStyle: 'callout' } });
    expect(get<Rect>(s, id)).toMatchObject({ namedStyle: 'callout', fill: 'accent2' });
    // The theme's style changes: syncing restyles linked objects and keeps them linked.
    s.theme = resolveTheme({ styles: { callout: { fill: 'accent4' } } });
    expect(s.execute<{ count: number }>('deck.syncStyles', {}).count).toBe(1);
    expect(get<Rect>(s, id)).toMatchObject({ namedStyle: 'callout', fill: 'accent4' });
    // Unlinking keeps the look.
    s.execute('object.applyStyle', { slide, ids: [id], style: null });
    expect(get<Rect>(s, id)).toMatchObject({ fill: 'accent4' });
    expect(get<Rect>(s, id).namedStyle).toBeUndefined();
    expect(() => s.execute('object.applyStyle', { slide, ids: [id], style: 'nope' })).toThrow(/no style "nope"/);
  });

  it('keeps the link through run-level formatting, and lints unknown or drifted styles', () => {
    const { s, slide } = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide, object: { type: 'text', x: 10, y: 10, width: 200, height: 40, content: 'Plain **bold** text', namedStyle: 'callout' } });
    const t = get<TextBox>(s, id);
    expect(t.style).toMatchObject({ bold: true, color: 'accent1' });
    expect(t.fill).toBe('accent2');
    // The style does not set the size, so a new size keeps the link; a new colour breaks it.
    s.execute('text.setStyle', { slide, ids: [id], fontSize: 30 });
    expect(get<TextBox>(s, id).namedStyle).toBe('callout');
    s.execute('text.setStyle', { slide, ids: [id], color: 'accent3' });
    expect(get<TextBox>(s, id).namedStyle).toBeUndefined();
    expect(lintDeck(s.deck, theme).filter((f) => f.rule === 'named-style')).toEqual([]);
    s.execute('object.update', { slide, id, props: { namedStyle: 'missing' } });
    expect(lintDeck(s.deck, theme).map((f) => f.rule)).toContain('named-style');
  });
});

describe('symbols (decision 0023)', () => {
  function withSymbol() {
    const { s, slide } = session();
    const a = s.execute<{ id: string }>('object.add', { slide, object: { type: 'rect', id: 'card', x: 100, y: 100, width: 200, height: 100 } }).id;
    const b = s.execute<{ id: string }>('object.add', { slide, object: { type: 'text', id: 'label', x: 110, y: 110, width: 180, height: 30, content: 'Label' } }).id;
    const made = s.execute<{ symbol: string; id: string }>('symbol.create', { slide, ids: [a, b], name: 'Card' });
    return { s, slide, ...made };
  }

  it('makes a symbol from objects and puts an instance in their place', () => {
    const { s, id, symbol } = withSymbol();
    expect(symbol).toBe('symbol-card');
    expect(objects(s).map((o) => o.type)).toEqual(['symbol']);
    expect(get<SymbolInstance>(s, id)).toMatchObject({ symbol, x: 100, y: 100, width: 200, height: 100 });
    expect(s.deck.symbols?.[0]?.objects.map((o) => o.id)).toEqual(['card', 'label']);
  });

  it('places, re-texts, redefines and detaches instances', () => {
    const { s, slide, id, symbol } = withSymbol();
    const other = s.execute<{ id: string }>('symbol.place', { slide, symbol, x: 0, y: 0, width: 400 }).id;
    expect(get<SymbolInstance>(s, other)).toMatchObject({ width: 400, height: 100 });
    s.execute('symbol.setText', { slide, id: other, child: 'label', text: 'Other **label**' });
    const def = s.deck.symbols![0]!;
    const content = instanceContent(get<SymbolInstance>(s, other), def);
    expect(plainText((content[1] as TextBox).content)).toBe('Other label');
    expect(() => s.execute('symbol.setText', { slide, id: other, child: 'card', text: 'x' })).toThrow(/no text box/);
    // Detach the first instance: plain objects in a group, the symbol's ids kept.
    const [g] = s.execute<{ ids: string[] }>('symbol.detach', { slide, ids: [id] }).ids;
    const group = get(s, g!);
    expect(group.type).toBe('group');
    if (group.type !== 'group') return;
    expect(group.children.map((c) => c.id)).toEqual(['card', 'label']);
    // Edit and redefine: the other instance keeps its box and its replaced text.
    s.execute('object.update', { slide, id: 'card', props: { fill: 'accent2' } });
    s.execute('symbol.redefine', { slide, ids: [g!], symbol });
    expect((s.deck.symbols![0]!.objects[0]! as Rect).fill).toBe('accent2');
    expect(get<SymbolInstance>(s, other)).toMatchObject({ width: 400, text: { label: expect.anything() } });
    expect(() => s.execute('symbol.delete', { symbol })).toThrow(/used by 2 instances/);
    s.undo();
    s.undo();
    expect((s.deck.symbols![0]!.objects[0]! as Rect).fill).toBe('light');
  });

  it('detaches a scaled, rotated instance to objects that look the same', () => {
    const { s, id } = withSymbol();
    const inst = { ...get<SymbolInstance>(s, id), x: 0, y: 0, width: 400, height: 200, rotation: 90 };
    const def = s.deck.symbols![0]!;
    expect(symbolFrame(def)).toMatchObject({ x: 100, y: 100, width: 200, height: 100 });
    const [card, label] = detachedObjects(inst, def) as [Rect, TextBox];
    expect(card).toMatchObject({ width: 400, height: 200, rotation: 90 });
    expect(card.x).toBeCloseTo(0);
    expect(label.style.fontSize).toBeCloseTo(40);
  });
});
