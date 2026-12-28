import { describe, expect, it } from 'vitest';
import {
  CLIPBOARD_SIGNPOST,
  clipboardHtml,
  clipboardPicture,
  clipboardPlainText,
  clipboardText,
  isClipboardSignpost,
  objectsPlainText,
  parseClipboardObjects,
} from './clipboard.ts';
import { SlideObjectSchema, type SlideObject } from './schema.ts';
import { expandShorthand } from './textHost.ts';
import { DEFAULT_THEME } from './theme.ts';

const obj = (o: Record<string, unknown>): SlideObject => SlideObjectSchema.parse(expandShorthand(o));
const text = (id: string, x: number, y: number, content: string) => obj({ type: 'text', id, x, y, width: 200, height: 40, content });

describe('copying text for other apps', () => {
  it('writes the visible text in reading order, a blank line between objects', () => {
    const objects = [text('b', 0, 200, 'Second'), text('a', 0, 10, 'First $x^2$'), obj({ type: 'rect', id: 'r', x: 0, y: 0, width: 10, height: 10 })];
    expect(objectsPlainText(objects)).toBe('First $x^2$\n\nSecond');
  });

  it('reads objects on one row left to right, and groups by their children', () => {
    const group = obj({ type: 'group', id: 'g', children: [text('c', 300, 12, 'right'), text('d', 0, 10, 'left')] });
    expect(objectsPlainText([group])).toBe('left\n\nright');
  });

  it('writes a table with its cells separated by tabs', () => {
    const table = obj({
      type: 'table',
      id: 't',
      x: 0,
      y: 0,
      width: 200,
      height: 60,
      columns: [{ width: 100 }, { width: 100 }],
      rows: [
        { height: 30, cells: [{ content: 'a' }, { content: 'b' }] },
        { height: 30, cells: [{ content: 'c' }, { content: 'd' }] },
      ],
    });
    expect(objectsPlainText([table])).toBe('a\tb\nc\td');
  });

  it('writes code as its source', () => {
    expect(objectsPlainText([obj({ type: 'code', id: 'k', x: 0, y: 0, width: 100, height: 40, source: 'x = 1\n' })])).toBe('x = 1');
  });
});

describe('copying HTML', () => {
  const box = text('a', 0, 0, '**Bold** and *it* with $x$');

  it('writes formatted text, with math as TeX', () => {
    const html = clipboardHtml([box], DEFAULT_THEME);
    expect(html).toContain('<b>Bold</b>');
    expect(html).toContain('<i>it</i>');
    expect(html).toContain('$x$');
    expect(html).toContain("font-family:'Source Sans 3'");
  });

  it('resolves theme colors to hex', () => {
    const colored = obj({
      type: 'text',
      id: 'c',
      x: 0,
      y: 0,
      width: 100,
      height: 40,
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'textStyle', attrs: { color: 'accent1' } }] }] }] },
    });
    expect(clipboardHtml([colored], DEFAULT_THEME)).toContain('color:#0072b2');
  });

  it('escapes text', () => {
    expect(clipboardHtml([text('e', 0, 0, 'a < b & "c"')], DEFAULT_THEME)).toContain('a &lt; b &amp; &quot;c&quot;');
  });

  it('carries no objects, only what other apps show', () => {
    expect(clipboardHtml([box], DEFAULT_THEME)).not.toContain('combodeck');
  });

  it('gives shapes without text the signpost as plain text and no HTML', () => {
    const rect = obj({ type: 'rect', id: 'r', x: 0, y: 0, width: 10, height: 10 });
    expect(clipboardHtml([rect], DEFAULT_THEME)).toBe('');
    expect(objectsPlainText([rect])).toBe('');
    expect(clipboardPlainText([rect])).toBe(CLIPBOARD_SIGNPOST);
    expect(CLIPBOARD_SIGNPOST).toContain('Copy as PNG');
  });

  it('writes the text itself, not the signpost, when the objects show text', () => {
    const rect = obj({ type: 'rect', id: 'r', x: 0, y: 0, width: 10, height: 10 });
    expect(clipboardPlainText([rect, text('a', 0, 20, 'Label')])).toBe('Label');
  });

  it('writes no text for a lone picture, whose image other apps get', () => {
    const pic = obj({ type: 'image', id: 'p', x: 0, y: 0, width: 10, height: 10, src: 'assets/a.png' });
    expect(clipboardPlainText([pic])).toBe('');
    expect(clipboardPlainText([])).toBe('');
  });

  it('gives a group of shapes the signpost, and a group with a label its text', () => {
    const rect = { type: 'rect', x: 0, y: 0, width: 10, height: 10 };
    const shapes = obj({ type: 'group', id: 'g', children: [{ ...rect, id: 'r1' }, { ...rect, id: 'r2', x: 20 }] });
    expect(clipboardPlainText([shapes])).toBe(CLIPBOARD_SIGNPOST);
    const labelled = obj({ type: 'group', id: 'h', children: [{ ...rect, id: 'r3' }, { type: 'text', id: 't', x: 0, y: 20, width: 100, height: 20, content: 'Label' }] });
    expect(clipboardPlainText([labelled])).toBe('Label');
  });

  it('recognises the signpost when it is pasted back, and nothing else', () => {
    expect(isClipboardSignpost(`${CLIPBOARD_SIGNPOST}\n`)).toBe(true);
    expect(isClipboardSignpost('Copied ComboDeck objects.')).toBe(false);
  });

  it('gives an equation as its TeX', () => {
    const eq = text('q', 0, 0, '$$\\int_0^1 f$$');
    expect(objectsPlainText([eq])).toContain('\\int_0^1 f');
  });
});

describe('copying objects for ComboDeck', () => {
  it('writes JSON that pastes back as it was, with the deck it came from', () => {
    const box = text('a', 0, 0, 'Hi');
    const parsed = parseClipboardObjects(clipboardText([box], '/decks/a.combodeck'));
    expect(parsed?.deck).toBe('/decks/a.combodeck');
    expect(parsed?.objects[0]).toMatchObject({ type: 'text', x: 0, width: 200 });
    expect(parsed?.objects[0]).not.toHaveProperty('id');
  });
});

describe('copying a picture for other apps', () => {
  const pic = obj({ type: 'image', id: 'p', x: 0, y: 0, width: 100, height: 80, src: 'assets/a.png' });

  it('gives a lone picture', () => {
    expect(clipboardPicture([pic])?.id).toBe('p');
  });

  it('gives no picture for a mixed or larger selection', () => {
    expect(clipboardPicture([pic, text('a', 0, 0, 'Caption')])).toBeNull();
    expect(clipboardPicture([pic, { ...pic, id: 'p2' }])).toBeNull();
    expect(clipboardPicture([text('a', 0, 0, 'Caption')])).toBeNull();
  });
});
