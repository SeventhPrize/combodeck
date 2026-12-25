import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { lintSlide } from './lint.ts';
import { markdownToDoc } from './markdown.ts';
import { loadTheme } from './node/index.ts';
import { autoDisplayMath, collectMath } from './richtext.ts';
import { DeckSchema, ImageSchema, TextSchema, createDeck, type Deck, type RichNode } from './schema.ts';
import { textFields, textScale } from './textHost.ts';
import { DEFAULT_THEME } from './theme.ts';

const reg = createRegistry();
const math = (latex: string, attrs: Record<string, unknown> = {}): RichNode => ({ type: 'inlineMath', attrs: { latex, ...attrs } });
const para = (...content: RichNode[]): RichNode => ({ type: 'paragraph', content });

describe('automatic display equations', () => {
  it('an equation alone in its paragraph (spaces aside) is display math', () => {
    expect(autoDisplayMath(para(math('x^2')))?.attrs?.['latex']).toBe('x^2');
    expect(autoDisplayMath(para({ type: 'text', text: '  ' }, math('x'), { type: 'text', text: ' ' }))).not.toBeNull();
  });

  it('text beside it, two equations or the inline override keep it inline', () => {
    expect(autoDisplayMath(para({ type: 'text', text: 'Let ' }, math('x')))).toBeNull();
    expect(autoDisplayMath(para(math('x'), math('y')))).toBeNull();
    expect(autoDisplayMath(para(math('x', { inline: true })))).toBeNull();
    expect(autoDisplayMath({ type: 'heading', content: [math('x')] })).toBeNull();
  });

  it('collectMath reports an auto display equation as display', () => {
    const doc = markdownToDoc('$a$\nSee $b$ here');
    expect(collectMath(doc)).toEqual([
      { latex: 'a', display: true },
      { latex: 'b', display: false },
    ]);
  });
});

describe('text autofit', () => {
  const box = (props: Record<string, unknown>) => TextSchema.parse({ type: 'text', id: 't', x: 0, y: 0, width: 100, height: 40, content: { type: 'doc', content: [{ type: 'paragraph' }] }, ...props });

  it('the stored scale applies only to fitted text in a fixed-height box', () => {
    expect(textScale(box({ autoHeight: false, autofit: 'shrink', fontScale: 0.6 }))).toBe(0.6);
    expect(textScale(box({ autoHeight: true, autofit: 'shrink', fontScale: 0.6 }))).toBe(1);
    expect(textScale(box({ autoHeight: false, fontScale: 0.6 }))).toBe(1);
  });

  it('shape text carries autofit too', () => {
    let d: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    d = reg.run(d, 'object.add', { slide: 's', object: { type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, text: 'Hello' } }).deck;
    const r = d.slides[0]!.objects[0]!;
    d = reg.run(d, 'object.update', { slide: 's', id: 'r', props: { text: { ...(r as { text: object }).text, autofit: 'fit', fontScale: 2 } } }).deck;
    expect(textScale(textFields(d.slides[0]!.objects[0]!)!)).toBe(2);
  });

  it('lint reads fitted text at its scale and does not report it as overflowing', () => {
    const long = markdownToDoc('word '.repeat(200));
    const deck: Deck = {
      ...createDeck(),
      slides: [{ id: 's', objects: [box({ autoHeight: false, autofit: 'shrink', fontScale: 0.5, content: long, style: { fontSize: 20 } })] }],
    };
    const rules = lintSlide(deck, deck.slides[0]!, DEFAULT_THEME).map((f) => f.rule);
    expect(rules).toContain('small-text');
    expect(rules).not.toContain('overflow');
  });
});

describe('embedded themes', () => {
  it('deck.setTheme embeds a theme or links a file', () => {
    let d = createDeck();
    d = reg.run(d, 'deck.setTheme', { theme: { colors: { accent1: '#123456' } } }).deck;
    expect(d.theme).toEqual({ colors: { accent1: '#123456' } });
    expect(DeckSchema.safeParse(d).success).toBe(true);
    d = reg.run(d, 'deck.setTheme', { path: '../theme.json' }).deck;
    expect(d.theme).toBe('../theme.json');
    d = reg.run(d, 'deck.setTheme', { path: null }).deck;
    expect(d.theme).toBeUndefined();
  });

  it('loads an embedded theme without a file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'combodeck-theme-'));
    try {
      const loaded = await loadTheme(dir, { theme: { colors: { accent1: '#123456' } } });
      expect(loaded.status).toBe('embedded');
      expect(loaded.theme.colors['accent1']).toBe('#123456');
      expect(loaded.theme.colors['accent2']).toBe(DEFAULT_THEME.colors['accent2']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('picture fit', () => {
  it('accepts cover with a focus point, and rejects a focus off the picture', () => {
    const base = { type: 'image', id: 'i', x: 0, y: 0, width: 10, height: 10, src: 'assets/a.png' };
    expect(ImageSchema.parse({ ...base, fit: 'cover', focus: { x: 0.5, y: 0 } }).fit).toBe('cover');
    expect(ImageSchema.safeParse({ ...base, fit: 'cover', focus: { x: 2, y: 0 } }).success).toBe(false);
  });
});

describe('objectMath', () => {
  it('a table cell equation is inline; a text box equation alone is display', async () => {
    const { objectMath } = await import('./textHost.ts');
    let d: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    d = reg.run(d, 'object.add', { slide: 's', object: { type: 'table', id: 't', x: 0, y: 0, data: [['$x$']] } }).deck;
    d = reg.run(d, 'object.add', { slide: 's', object: { type: 'text', id: 'b', x: 0, y: 0, width: 10, height: 10, content: '$y$' } }).deck;
    const [t, b] = d.slides[0]!.objects;
    expect(objectMath(t!)).toEqual([{ latex: 'x', display: false }]);
    expect(objectMath(b!)).toEqual([{ latex: 'y', display: true }]);
  });
});
