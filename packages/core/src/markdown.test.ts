import { describe, expect, it } from 'vitest';
import { markdownToDoc } from './markdown.ts';
import type { RichNode } from './schema.ts';

const para = (...content: RichNode[]): RichNode => ({ type: 'paragraph', content });
const t = (text: string, ...marks: string[]): RichNode => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const blocks = (md: string) => markdownToDoc(md).content;

describe('markdown in', () => {
  it('keeps plain text as one paragraph per line', () => {
    expect(blocks('Hello\n\nWorld')).toEqual([para(t('Hello')), { type: 'paragraph' }, para(t('World'))]);
  });

  it('reads emphasis, code, strike, sub and superscripts', () => {
    expect(blocks('a **b** *c* `d*e` ~~f~~ H~2~O x^2^')[0]).toEqual(
      para(t('a '), t('b', 'bold'), t(' '), t('c', 'italic'), t(' '), t('d*e', 'code'), t(' '), t('f', 'strike'), t(' H'), t('2', 'subscript'), t('O x'), t('2', 'superscript')),
    );
    expect(blocks('**bold *both***')[0]).toEqual(para(t('bold ', 'bold'), { type: 'text', text: 'both', marks: [{ type: 'bold' }, { type: 'italic' }] }));
  });

  it('leaves snake_case, lone stars and money alone', () => {
    expect(blocks('snake_case_name and 2 * 3 * 4')[0]).toEqual(para(t('snake_case_name and 2 * 3 * 4')));
    expect(blocks('costs $5 and $10')[0]).toEqual(para(t('costs $5 and $10')));
    expect(blocks('\\*not italic\\*')[0]).toEqual(para(t('*not italic*')));
  });

  it('reads math (with stars inside) and citations', () => {
    expect(blocks('Loss $a*b$ is *small* \\cite{knuth84}')[0]).toEqual(
      para(t('Loss '), { type: 'inlineMath', attrs: { latex: 'a*b' } }, t(' is '), t('small', 'italic'), t(' '), { type: 'cite', attrs: { keys: ['knuth84'] } }),
    );
    expect(blocks('$$E = mc^2$$')).toEqual([{ type: 'displayMath', attrs: { latex: 'E = mc^2' } }]);
    expect(blocks('$$\n\\sum_i x_i\n$$')).toEqual([{ type: 'displayMath', attrs: { latex: '\\sum_i x_i' } }]);
  });

  it('reads headings and nested lists', () => {
    const doc = blocks('# Results\n- one\n  - one.a\n- two\n3. three\n4) four\nafter');
    expect(doc[0]).toEqual({ type: 'heading', attrs: { level: 1 }, content: [t('Results')] });
    expect(doc[1]).toEqual({
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [para(t('one')), { type: 'bulletList', content: [{ type: 'listItem', content: [para(t('one.a'))] }] }] },
        { type: 'listItem', content: [para(t('two'))] },
      ],
    });
    expect(doc[2]).toEqual({ type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [para(t('three'))] }, { type: 'listItem', content: [para(t('four'))] }] });
    expect(doc[3]).toEqual(para(t('after')));
  });

  it('reads attribute spans, line alignment and links', () => {
    expect(blocks('Key [result]{color=accent1 size=28} here {align=center}')[0]).toEqual({
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [t('Key '), { type: 'text', text: 'result', marks: [{ type: 'textStyle', attrs: { color: 'accent1', fontSize: '28pt' } }] }, t(' here')],
    });
    expect(blocks('see [the paper](https://example.org)')[0]).toEqual(para(t('see the paper')));
    expect(blocks('a set {x}')[0]).toEqual(para(t('a set {x}')));
  });
});

describe('object.update shorthand', () => {
  it('takes Markdown for a text box and keeps a shape text style', async () => {
    const { createRegistry } = await import('./builtins.ts');
    const { createDeck } = await import('./schema.ts');
    const r = createRegistry();
    let deck: import('./schema.ts').Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    deck = r.run(deck, 'object.add', { slide: 's', object: { type: 'text', id: 't', x: 0, y: 0, width: 100, height: 20, content: 'old' } }).deck;
    deck = r.run(deck, 'object.add', { slide: 's', object: { type: 'rect', id: 'r', x: 0, y: 0, width: 100, height: 50, text: { content: 'a', verticalAlign: 'top' } } }).deck;
    deck = r.run(deck, 'object.update', { slide: 's', id: 't', props: { content: '**new**' } }).deck;
    deck = r.run(deck, 'object.update', { slide: 's', id: 'r', props: { text: 'b' } }).deck;
    const [t, rect] = deck.slides[0]!.objects as any[]; // any: reaching into known shapes
    expect(t.content.content[0].content[0].marks[0].type).toBe('bold');
    expect(rect.text.verticalAlign).toBe('top');
    expect(rect.text.content.content[0].content[0].text).toBe('b');
  });
});
