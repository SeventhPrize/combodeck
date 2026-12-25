import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { hasMarkdownStructures, markdownSegments, tableCells } from './mdblocks.ts';
import { markdownToDoc } from './markdown.ts';
import { plainText } from './richtext.ts';
import { createDeck, type Deck, type TableObject, type TextBox, type CodeObject } from './schema.ts';
import { DocumentSession } from './session.ts';
import { expandShorthand } from './textHost.ts';

const MD = `Intro with $x|y$ math.

| Method | Error | Time |
|:-------|------:|:----:|
| SGD    | $0.12$ | 3 s |
| Adam \\| AdamW | 0.10 |

\`\`\`python
def f(x):
    return x ** 2
\`\`\`

> [!theorem] Cauchy–Schwarz
> For all $u, v$: $|\\langle u, v\\rangle| \\le \\|u\\| \\|v\\|$.

> [!note]
> Remember this.

Closing words.`;

describe('Markdown structures (decision 0022)', () => {
  it('splits text, tables, code and callouts', () => {
    const segs = markdownSegments(MD);
    expect(segs.map((s) => s.kind)).toEqual(['text', 'table', 'code', 'callout', 'callout', 'text']);
    expect(segs[1]).toEqual({ kind: 'table', header: ['Method', 'Error', 'Time'], aligns: ['left', 'right', 'center'], rows: [['SGD', '$0.12$', '3 s'], ['Adam | AdamW', '0.10']] });
    expect(segs[2]).toEqual({ kind: 'code', language: 'python', source: 'def f(x):\n    return x ** 2' });
    expect(segs[3]).toMatchObject({ kind: 'callout', block: 'theorem', title: 'Cauchy–Schwarz' });
    expect(segs[4]).toEqual({ kind: 'callout', block: 'remark', heading: 'Note', markdown: 'Remember this.' });
    expect(hasMarkdownStructures('Just *text*\n- a list')).toBe(false);
  });

  it('splits table cells outside math and code', () => {
    expect(tableCells('| $|x|$ | `a|b` | c \\| d |')).toEqual(['$|x|$', '`a|b`', 'c | d']);
  });

  it('slide.addMarkdown stacks the objects down a column', () => {
    const s = new DocumentSession({ ...createDeck(), slides: [{ id: 's', objects: [] }] } as Deck, createRegistry());
    const { ids } = s.execute<{ ids: string[] }>('slide.addMarkdown', { slide: 's', markdown: MD, x: 50, width: 600 });
    const objs = s.deck.slides[0]!.objects;
    expect(objs.map((o) => o.id)).toEqual(ids);
    expect(objs.map((o) => o.type)).toEqual(['text', 'table', 'code', 'text', 'text', 'text']);
    for (let i = 1; i < objs.length; i++) expect((objs[i] as TextBox).y).toBeGreaterThan((objs[i - 1] as TextBox).y);
    const table = objs[1] as TableObject;
    expect(table.width).toBeCloseTo(600);
    expect(table.columns.map((c) => c.align)).toEqual(['left', 'right', 'center']);
    expect(table.rows).toHaveLength(3);
    expect(plainText(table.rows[2]!.cells[0]!.content)).toBe('Adam | AdamW');
    expect((objs[2] as CodeObject).language).toBe('python');
    const thm = objs[3] as TextBox;
    expect(thm.block).toMatchObject({ kind: 'theorem', title: 'Cauchy–Schwarz' });
    expect(thm.style.italic).toBe(true);
    expect((objs[4] as TextBox).block).toMatchObject({ kind: 'remark', heading: 'Note' });
  });

  it('keeps one text box: a fence as monospace lines, a lone callout as the block', () => {
    const doc = markdownToDoc('Before\n```\na = 1\n\nb = 2\n```\nAfter');
    expect(doc.content!.map((p) => plainText(p))).toEqual(['Before', 'a = 1', '', 'b = 2', 'After']);
    expect(doc.content![1]!.content![0]!.marks).toEqual([{ type: 'code' }]);
    const box = expandShorthand({ type: 'text', x: 0, y: 0, width: 100, height: 40, content: '> [!definition] Convex\n> A set is convex if …' });
    expect(box['block']).toMatchObject({ kind: 'definition', title: 'Convex' });
    expect(plainText(box['content'] as never)).toBe('A set is convex if …');
  });

  it('slide.setNotes stores Markdown notes and removes empty ones', () => {
    const s = new DocumentSession({ ...createDeck(), slides: [{ id: 's', objects: [] }] } as Deck, createRegistry());
    s.execute('slide.setNotes', { id: 's', notes: 'Say **why**: $x^2$' });
    expect(plainText(s.deck.slides[0]!.notes!)).toBe('Say why: $x^2$');
    s.execute('slide.setNotes', { id: 's', notes: '' });
    expect(s.deck.slides[0]!.notes).toBeUndefined();
  });
});

describe('slides without notes', () => {
  it('stay without notes when parsed', async () => {
    const { SlideSchema } = await import('./schema.ts');
    expect('notes' in SlideSchema.parse({ id: 's', objects: [] })).toBe(false);
  });
});
