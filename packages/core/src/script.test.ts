import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { CommandError } from './commands.ts';
import { isCompleteImage } from './image.ts';
import { commandDocs, publishedSchemas, slideJsonSchema } from './jsonSchema.ts';
import { docFromPlainText, plainText } from './richtext.ts';
import { createDeck, type TextBox } from './schema.ts';
import { parseScript, runScript } from './script.ts';

const registry = createRegistry();

describe('command scripts', () => {
  it('applies steps in order and returns each result', () => {
    const deck = createDeck('S');
    const steps = parseScript(
      JSON.stringify([
        { command: 'slide.add', args: { id: 'r' } },
        { command: 'object.add', args: { slide: 'r', object: { type: 'rect', x: 1, y: 2, width: 3, height: 4 } } },
      ]),
    );
    const { deck: next, results } = runScript(deck, registry, steps);
    expect(results.map((r) => r.command)).toEqual(['slide.add', 'object.add']);
    expect(results[0]!.result).toEqual({ id: 'r' });
    expect(next.slides[1]!.objects[0]).toMatchObject({ type: 'rect', x: 1, width: 3 });
    expect(deck.slides).toHaveLength(1); // input untouched
  });

  it('accepts a single step', () => {
    expect(parseScript('{ "command": "deck.setTitle", "args": { "title": "T" } }')).toHaveLength(1);
  });

  it('is all or nothing and names the failing step', () => {
    const steps = parseScript(
      JSON.stringify([
        { command: 'slide.add', args: { id: 'r' } },
        { command: 'object.add', args: { slide: 'nope', object: { type: 'rect', x: 0, y: 0, width: 1, height: 1 } } },
      ]),
    );
    expect(() => runScript(createDeck(), registry, steps)).toThrow(/step 2 \(object\.add\)/);
  });

  it('rejects malformed scripts readably', () => {
    expect(() => parseScript('[{ "cmd": "x" }]')).toThrow(CommandError);
    expect(() => parseScript('not json')).toThrow(/not valid JSON/);
  });
});

describe('plain text with math', () => {
  it('parses inline math, display math and escaped dollars', () => {
    const doc = docFromPlainText('Loss $L(\\theta)$ costs \\$5\n$$\\sum_i x_i$$\n\nend $open');
    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Loss ' },
          { type: 'inlineMath', attrs: { latex: 'L(\\theta)' } },
          { type: 'text', text: ' costs $5' },
        ],
      },
      { type: 'displayMath', attrs: { latex: '\\sum_i x_i' } },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: 'end $open' }] },
    ]);
  });

  it('round-trips with plainText', () => {
    const text = 'a $x^2$ b\n$$E = mc^2$$';
    expect(plainText(docFromPlainText(text))).toBe(text);
  });

  it('object.add accepts text content as a string', () => {
    const deck = createDeck();
    const slide = deck.slides[0]!.id;
    const r = registry.run<{ id: string }>(deck, 'object.add', {
      slide,
      object: { type: 'text', x: 0, y: 0, width: 100, height: 20, content: 'Hi $x$' },
    });
    const box = r.deck.slides[0]!.objects[0] as TextBox;
    expect(box.content.content[0]!.content?.[1]).toEqual({ type: 'inlineMath', attrs: { latex: 'x' } });
  });
});

describe('complete images', () => {
  it('spots truncated SVG files', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>\n');
    expect(isCompleteImage(svg, 'image/svg+xml')).toBe(true);
    expect(isCompleteImage(svg.subarray(0, 30), 'image/svg+xml')).toBe(false);
  });
});

describe('published JSON Schemas', () => {
  it('name the object kinds', () => {
    const defs = slideJsonSchema()['$defs'] as Record<string, unknown>;
    for (const name of ['SlideObject', 'Rect', 'Ellipse', 'Line', 'Text', 'Image', 'Group', 'RichNode']) expect(defs).toHaveProperty(name);
  });

  it('match the checked-in copies in schema/ (regenerate: pnpm combodeck schema --write schema)', async () => {
    const { readFile } = await import('node:fs/promises');
    for (const [name, text] of publishedSchemas()) {
      const onDisk = await readFile(new URL(`../../../schema/${name}`, import.meta.url), 'utf8');
      expect(onDisk.replace(/\r\n/g, '\n')).toBe(text);
    }
  });

  it('describe every command', () => {
    const docs = commandDocs(registry.list());
    expect(docs.map((d) => d.id)).toContain('object.add');
    expect(docs.find((d) => d.id === 'slide.add')!.args).toMatchObject({ type: 'object' });
  });
});
