import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { clipboardText, parseClipboardObjects } from './clipboard.ts';
import { convertDollarMath, docFromText, plainText } from './richtext.ts';
import { createDeck, type Deck, type Ellipse, type PathObject, type Rect, type RichDoc } from './schema.ts';
import { DocumentSession } from './session.ts';
import { canHoldText, contentProps, expandShorthand, textArea, textFields } from './textHost.ts';

function session(): DocumentSession {
  const deck: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
  return new DocumentSession(deck, createRegistry());
}

const rect = { type: 'rect', x: 0, y: 0, width: 100, height: 50 };

describe('text in shapes', () => {
  it('adds a shape with text given as a string, centred by default', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { ...rect, text: 'Hello $x^2$' } });
    const r = s.deck.slides[0]!.objects[0] as Rect;
    expect(r.text?.style.align).toBe('center');
    expect(r.text?.verticalAlign).toBe('middle');
    expect(plainText(r.text!.content)).toBe('Hello $x^2$');
    expect(r.text!.content.content[0]!.content![1]).toEqual({ type: 'inlineMath', attrs: { latex: 'x^2' } });
    expect(textFields(r)?.autoHeight).toBe(false);
  });

  it('formats shape text, creating it for a shape that has none', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's', object: rect });
    s.execute('text.setStyle', { slide: 's', ids: [id], color: 'accent2', fontSize: 30 });
    const r = s.deck.slides[0]!.objects[0] as Rect;
    expect(r.text?.style).toMatchObject({ color: 'accent2', fontSize: 30, align: 'center' });
    s.execute('object.update', { slide: 's', id, props: contentProps(r, docFromText('one\ntwo')) });
    s.execute('text.setList', { slide: 's', ids: [id], list: 'bullet' });
    expect((s.deck.slides[0]!.objects[0] as Rect).text!.content.content[0]!.type).toBe('bulletList');
  });

  it('lays out oval text in the inscribed rectangle', () => {
    const o = { type: 'ellipse', id: 'e', opacity: 1, x: 0, y: 0, width: 200, height: 100, rotation: 0, fill: 'light', stroke: null } as Ellipse;
    const a = textArea(o);
    expect(a.width).toBeCloseTo(200 * Math.SQRT1_2);
    expect(a.x + a.width / 2).toBeCloseTo(100);
    expect(a.y + a.height / 2).toBeCloseTo(50);
  });

  it('expands text shorthand in groups', () => {
    const g = expandShorthand({ type: 'group', children: [{ type: 'text', content: 'a' }, { ...rect, text: { content: 'b', verticalAlign: 'top' } }] });
    const [t, r] = g['children'] as Record<string, unknown>[];
    expect((t!['content'] as RichDoc).type).toBe('doc');
    expect(r!['text']).toMatchObject({ verticalAlign: 'top', content: { type: 'doc' } });
  });
});

describe('text in closed paths', () => {
  const arrow = { type: 'path', points: [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 130, y: 45 }, { x: 110, y: 70 }, { x: 10, y: 70 }] };

  it('holds text in a closed path, laid out in its bounding box', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { ...arrow, text: 'Next **step**' } });
    const p = s.deck.slides[0]!.objects[0] as PathObject;
    expect(canHoldText(p)).toBe(true);
    expect(plainText(textFields(p)!.content)).toBe('Next step');
    expect(textArea(p)).toEqual({ x: 10, y: 20, width: 120, height: 50, rotation: 0 });
    s.execute('object.update', { slide: 's', id: p.id, props: { text: 'Changed' } });
    expect(plainText(textFields(s.deck.slides[0]!.objects[0]!)!.content)).toBe('Changed');
  });

  it('gives open paths no text', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { ...arrow, closed: false } });
    expect(canHoldText(s.deck.slides[0]!.objects[0]!)).toBe(false);
  });
});

describe('dollar math left as text', () => {
  const para = (text: string): RichDoc => docFromText(text);

  it('converts $…$ runs and $$…$$ paragraphs, keeping marks on the text', () => {
    const doc: RichDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a $x$ b', marks: [{ type: 'bold' }] }] }] };
    expect(convertDollarMath(doc).content[0]!.content).toEqual([
      { type: 'text', text: 'a ', marks: [{ type: 'bold' }] },
      { type: 'inlineMath', attrs: { latex: 'x' } },
      { type: 'text', text: ' b', marks: [{ type: 'bold' }] },
    ]);
    expect(convertDollarMath(para('$$\\int f$$')).content[0]).toEqual({ type: 'displayMath', attrs: { latex: '\\int f' } });
    expect(convertDollarMath(para('$x$')).content[0]!.content).toEqual([{ type: 'inlineMath', attrs: { latex: 'x' } }]);
  });

  it('leaves money and escaped dollars alone', () => {
    for (const text of ['$5 eggs, $10 bread', '$5,$10', 'cost \\$x$', 'no math here', '$ x $']) {
      const doc = para(text);
      expect(convertDollarMath(doc)).toBe(doc);
    }
  });
});

describe('clipboard', () => {
  it('round-trips copied objects without their ids', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { ...rect, text: 'hi' } });
    const text = clipboardText(s.deck.slides[0]!.objects, '/decks/a.combodeck');
    const parsed = parseClipboardObjects(text);
    expect(parsed?.deck).toBe('/decks/a.combodeck');
    expect(parsed?.objects[0]).not.toHaveProperty('id');
    expect(parsed?.objects[0]).toMatchObject({ type: 'rect', width: 100 });
  });

  it('accepts slide objects written by hand or by an LLM, and rejects other text', () => {
    expect(parseClipboardObjects('{ "type": "text", "x": 1, "y": 2, "width": 3, "height": 4, "content": "Hi $x$" }')?.objects).toHaveLength(1);
    expect(parseClipboardObjects(JSON.stringify([rect, { ...rect, type: 'ellipse' }]))?.objects).toHaveLength(2);
    expect(parseClipboardObjects(JSON.stringify({ id: 's', objects: [rect] }))?.objects).toHaveLength(1);
    expect(parseClipboardObjects('Hello world')).toBeNull();
    expect(parseClipboardObjects('{ "type": "rect" }')).toBeNull();
    expect(parseClipboardObjects('[1, 2]')).toBeNull();
    expect(parseClipboardObjects('{ "a": 1 }')).toBeNull();
  });
});
