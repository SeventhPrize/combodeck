import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { formatMacros, parseMacros } from './macros.ts';
import { clearParagraphAlign, collectMath, compactDoc, listLayout, setListLayout, hasMarkEverywhere, setMarkEverywhere, docFromText, listKind, plainText, setList, stripMarks, isEmptyDoc, fieldNode } from './richtext.ts';
import { createDeck, type Deck, type RichDoc, type TextBox } from './schema.ts';
import { DocumentSession } from './session.ts';
import { mapObject, rotateObject } from './transform.ts';

const doc: RichDoc = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        { type: 'text', text: 'Loss ', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#ff0000', fontSize: '30pt' } }] },
        { type: 'inlineMath', attrs: { latex: '\\ell(\\theta)' } },
      ],
    },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] },
    { type: 'displayMath', attrs: { latex: 'E = mc^2' } },
  ],
};

describe('rich text', () => {
  it('extracts plain text and math', () => {
    expect(plainText(doc)).toBe('Loss $\\ell(\\theta)$\none\n$$E = mc^2$$');
    expect(collectMath(doc)).toEqual([
      { latex: '\\ell(\\theta)', display: false },
      { latex: 'E = mc^2', display: true },
    ]);
    expect(plainText(docFromText('a\n\nb'))).toBe('a\nb');
  });

  it('strips marks and textStyle attributes', () => {
    const out = stripMarks(doc, ['bold'], ['color']);
    expect(out.content[0]!.content![0]!.marks).toEqual([{ type: 'textStyle', attrs: { fontSize: '30pt' } }]);
    const none = stripMarks(doc, ['bold'], ['color', 'fontSize']);
    expect(none.content[0]!.content![0]!.marks).toBeUndefined();
    expect(doc.content[0]!.content![0]!.marks).toHaveLength(2); // input untouched
  });

  it('clears paragraph alignment', () => {
    expect(clearParagraphAlign(doc).content[0]!.attrs).toBeUndefined();
  });

  it('turns paragraphs into lists and back', () => {
    const bullets = setList(doc, 'bullet');
    expect(listKind(bullets)).toBe('bullet');
    expect(bullets.content[0]!.content).toHaveLength(3);
    const ordered = setList(bullets, 'ordered');
    expect(listKind(ordered)).toBe('ordered');
    const plain = setList(ordered, 'none');
    expect(plain.content.map((n) => n.type)).toEqual(['paragraph', 'paragraph', 'displayMath']);
  });
});

describe('text boxes', () => {
  function session(): DocumentSession {
    const deck: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    return new DocumentSession(deck, createRegistry());
  }

  it('adds a text box with defaults and formats it as a whole', () => {
    const s = session();
    const { id } = s.execute<{ id: string }>('object.add', { slide: 's', object: { type: 'text', x: 10, y: 10, width: 200, height: 30, content: doc } });
    const t = s.deck.slides[0]!.objects[0] as TextBox;
    expect(t).toMatchObject({ autoHeight: true, fill: 'none', style: { fontFamily: 'body', fontSize: 20, color: 'text' } });
    s.execute('text.setStyle', { slide: 's', ids: [id], bold: true, color: '#00ff00', align: 'right' });
    const f = s.deck.slides[0]!.objects[0] as TextBox;
    expect(f.style).toMatchObject({ bold: true, color: '#00ff00', align: 'right' });
    expect(f.content.content[0]!.content![0]!.marks).toEqual([{ type: 'textStyle', attrs: { fontSize: '30pt' } }]);
    expect(f.content.content[0]!.attrs).toBeUndefined();
    s.execute('text.setList', { slide: 's', ids: [id], list: 'ordered' });
    expect(listKind((s.deck.slides[0]!.objects[0] as TextBox).content)).toBe('ordered');
  });

  it('defaults to one empty paragraph and rejects an empty doc', () => {
    const s = session();
    s.execute('object.add', { slide: 's', object: { type: 'text', x: 0, y: 0, width: 10, height: 10 } });
    expect((s.deck.slides[0]!.objects[0] as TextBox).content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    expect(() => s.execute('object.add', { slide: 's', object: { type: 'text', x: 0, y: 0, width: 1, height: 1, content: { type: 'doc', content: [] } } })).toThrow();
  });

  it('moves and rotates like other boxes', () => {
    const t = { type: 'text', id: 't', x: 0, y: 0, width: 100, height: 50, rotation: 0 } as TextBox;
    expect(rotateObject(t, { x: 50, y: 25 }, 90).rotation).toBe(90);
    expect(mapObject(t, { x: 0, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: 200, height: 100 }).width).toBe(200);
  });

  it('sets deck macros', () => {
    const s = session();
    s.execute('deck.setMacros', { macros: { R: '\\mathbb{R}', norm: ['\\lVert #1 \\rVert', 1] } });
    expect(s.deck.macros['norm']).toEqual(['\\lVert #1 \\rVert', 1]);
    expect(() => s.execute('deck.setMacros', { macros: { 'bad name': 'x' } })).toThrow();
  });

  it('compacts editor output', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: null },
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'textStyle', attrs: { color: null, fontSize: null } }, { type: 'bold', attrs: {} }] },
            { type: 'text', text: 'b', marks: [{ type: 'textStyle', attrs: { color: '#ff0000', fontSize: null } }] },
          ],
        },
      ],
    };
    expect(compactDoc(doc as RichDoc)).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'b', marks: [{ type: 'textStyle', attrs: { color: '#ff0000' } }] },
          ],
        },
      ],
    });
  });

  it('sets and detects a mark on every run', () => {
    const doc = docFromText('one\ntwo');
    expect(hasMarkEverywhere(doc, 'underline')).toBe(false);
    const on = setMarkEverywhere(doc, 'underline', true);
    expect(hasMarkEverywhere(on, 'underline')).toBe(true);
    expect(setMarkEverywhere(on, 'underline', false)).toEqual(doc);
    expect(hasMarkEverywhere(docFromText(''), 'underline')).toBe(false);
  });
});

describe('text runs', () => {
  it('merges neighbouring runs once marks are stripped', () => {
    const doc: RichDoc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a ' }, { type: 'text', text: 'b', marks: [{ type: 'bold' }] }, { type: 'text', text: ' c' }] }],
    };
    expect(stripMarks(doc, ['bold'])).toEqual(docFromText('a b c'));
  });
});

describe('list layout', () => {
  it('sets and reads indent and hanging on every list', () => {
    const doc = setList(docFromText('a\nb'), 'bullet');
    expect(listLayout(docFromText('a'))).toBeNull();
    expect(listLayout(doc)).toEqual({ indent: undefined, hanging: undefined });
    const laid = setListLayout(doc, { indent: 36 });
    expect(listLayout(setListLayout(laid, { hanging: 18 }))).toEqual({ indent: 36, hanging: 18 });
  });
});

describe('macros text', () => {
  it('round-trips macros with and without arguments', () => {
    const macros = { R: '\\mathbb{R}', norm: ['\\left\\lVert #1 \\right\\rVert', 1] as [string, number] };
    const text = formatMacros(macros);
    expect(text).toBe('\\R = \\mathbb{R}\n\\norm[1] = \\left\\lVert #1 \\right\\rVert');
    expect(parseMacros(`${text}\n\n% comment`)).toEqual({ ok: true, macros });
  });

  it('reports the bad line', () => {
    expect(parseMacros('\\R = x\nnope')).toMatchObject({ ok: false, line: 2 });
  });
});

describe('fields and emptiness', () => {
  it('treats fields and math as content, empty paragraphs as empty', () => {
    expect(isEmptyDoc(docFromText(''))).toBe(true);
    expect(isEmptyDoc({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [{ type: 'text', text: '' }] }] })).toBe(true);
    const numbered: RichDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'p. ' }, fieldNode('slideNumber')] }] };
    expect(isEmptyDoc(numbered)).toBe(false);
    expect(plainText(numbered)).toBe('p. {slideNumber}');
    expect(isEmptyDoc(docFromText('$x$'))).toBe(false);
  });
});
