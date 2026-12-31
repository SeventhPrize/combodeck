import { describe, expect, it } from 'vitest';
import { equationNumbers, equationTeX, objectRefs, stripMathDelimiters } from './equations.ts';
import { layoutObjects } from './layouts.ts';
import { markdownToDoc } from './markdown.ts';
import { plainText } from './richtext.ts';
import type { Deck, SlideObject } from './schema.ts';

const box = (id: string, md: string): SlideObject =>
  ({ id, type: 'text', x: 0, y: 0, width: 100, height: 50, rotation: 0, content: markdownToDoc(md) }) as unknown as SlideObject;

describe('equation numbers', () => {
  const deck = {
    slides: [
      { id: 'a', objects: [box('t1', '$$a = b \\label{eq:first}$$'), box('t2', '$$c = d$$')] },
      { id: 'h', hidden: true, objects: [box('t3', '$$x \\label{eq:hidden}$$')] },
      // A build step inherits t4: it keeps its number.
      { id: 'b', objects: [box('t4', '$$\\begin{align} e &= f \\label{eq:e} \\\\ g &= h \\tag{*} \\label{eq:g} \\\\ i &= j \\label{eq:i} \\end{align}$$')] },
      { id: 'b2', parent: 'b', objects: [box('t5', 'See $x \\label{eq:inline}$.\n\n$$k \\label{eq:first}$$')] },
    ],
  } as unknown as Pick<Deck, 'slides'>;

  it('numbers labelled display equations on shown slides in order', () => {
    const { labels, duplicates } = equationNumbers(deck);
    expect(Object.fromEntries(labels)).toEqual({ 'eq:first': '1', 'eq:e': '2', 'eq:g': '*', 'eq:i': '3' });
    expect(duplicates).toEqual(['eq:first']);
  });

  it('draws labels as tags and resolves references', () => {
    const labels = new Map([['a', '4'], ['b', '5']]);
    expect(equationTeX('x \\label{a}', true, labels)).toBe('x \\tag{4}');
    expect(equationTeX('\\begin{align}x \\label{a} \\\\ y \\tag{z} \\label{b}\\end{align}', true, labels)).toBe('\\begin{align}x  \\tag{4}\\\\ y \\tag{z} \\end{align}');
    // One equation: one number, after the inner environment.
    expect(equationTeX('\\begin{aligned}x \\label{a} \\\\ y\\end{aligned}', true, labels)).toBe('\\begin{aligned}x  \\\\ y\\end{aligned}\\tag{4}');
    expect(equationTeX('x \\label{a}', false, labels)).toBe('x ');
    expect(equationTeX('by \\eqref{a} and \\ref{b} and \\eqref{c}', false, labels)).toBe('by \\text{(4)} and \\text{5} and \\text{(??)}');
    expect(equationTeX('x^2', true, labels)).toBe('x^2');
  });

  it('reads references from Markdown text and equations', () => {
    const o = box('r', 'By \\eqref{eq:a} and \\ref{eq_b}, $x = \\eqref{eq:c}$.');
    expect(objectRefs(o)).toEqual(['eq:a', 'eq_b', 'eq:c']);
    const doc = markdownToDoc('By \\eqref{eq:a} and \\ref{eq_b}.');
    expect(plainText(doc)).toBe('By \\eqref{eq:a} and \\ref{eq_b}.');
  });
});

describe('stripMathDelimiters (M28)', () => {
  it('drops the delimiters around typed TeX', () => {
    expect(stripMathDelimiters('$x^2$')).toBe('x^2');
    expect(stripMathDelimiters(' $$ \\int f $$ ')).toBe('\\int f');
    expect(stripMathDelimiters('\\(a+b\\)')).toBe('a+b');
    expect(stripMathDelimiters('\\[a+b\\]')).toBe('a+b');
  });
  it('leaves other TeX alone', () => {
    expect(stripMathDelimiters('x^2')).toBe('x^2');
    expect(stripMathDelimiters('$a$ and $b$')).toBe('$a$ and $b$');
    expect(stripMathDelimiters('$')).toBe('$');
  });
});

describe('starter layouts (M28)', () => {
  it('lays out title and columns inside the margins', () => {
    const size = { width: 960, height: 540 };
    expect(layoutObjects('blank', size)).toEqual([]);
    expect(layoutObjects('title', size)).toHaveLength(1);
    const three = layoutObjects('threeColumns', size) as { x: number; width: number; placeholder: string }[];
    expect(three.map((o) => o.placeholder)).toEqual(['Click to add title', 'Click to add text', 'Click to add text', 'Click to add text']);
    const right = three.at(-1)!;
    expect(right.x + right.width).toBeCloseTo(960 - three[0]!.x, 6);
    expect(three[1]!.x).toBe(three[0]!.x);
  });

  it('puts a shaded sidebar right of the title and the text (decision 0053)', () => {
    const size = { width: 960, height: 540 };
    const [title, text, side] = layoutObjects('titleSidebar', size) as { name: string; x: number; y: number; width: number; height: number; fill?: string; padding: { top: number } }[];
    expect([title!.name, text!.name, side!.name]).toEqual(['Title', 'Text', 'Sidebar']);
    expect(side!.fill).toBe('light');
    expect(side!.x).toBeGreaterThan(text!.x + text!.width);
    expect(title!.width).toBe(text!.width);
    expect(side!.x + side!.width).toBe(960 - title!.x);
    // The sidebar runs from 20 pt below the top edge to the other layouts' bottom margin, so a footer
    // stays clear (decision 0055); the title's first line is level with its first line.
    expect(side!.y).toBe(20);
    expect(side!.y + side!.height).toBe(492);
    const body = layoutObjects('titleBody', size)[1] as { y: number; height: number };
    expect(side!.y + side!.height).toBe(body.y + body.height);
    expect(Math.abs(title!.y + 3.6 - (side!.y + side!.padding.top))).toBeLessThan(1);
    expect(side!.y + side!.height).toBe(text!.y + text!.height);
  });
});
