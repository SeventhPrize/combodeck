import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { latexDocument, latexLogError, mathLatexSource, splitTag, svgSize } from './latex.ts';
import { latexKey, svgTag, tagSvg } from './node/latex.ts';
import { createDeck, type LatexObject } from './schema.ts';
import { setObjectFrame } from './transform.ts';

describe('full-LaTeX equation numbers', () => {
  it('takes one \\tag out of a display equation and keeps it to draw beside the render', () => {
    expect(splitTag('E = mc^2\\tag{3}')).toEqual({ body: 'E = mc^2', tag: '(3)' });
    expect(splitTag('x \\tag*{A}')).toEqual({ body: 'x ', tag: 'A' });
    expect(splitTag('x')).toEqual({ body: 'x', tag: null });
    // Rows of an align, one number each: left alone (MathJax draws it).
    expect(splitTag('a \\tag{1} \\\\ b \\tag{2}').tag).toBeNull();
    expect(mathLatexSource('E = mc^2\\tag{3}', true)).not.toContain('\\tag');
    expect(mathLatexSource('x', false)).toBe('\\sbox0{$x$}\\typeout{combodeck-depth=\\the\\dp0}\\usebox0');
  });
});

describe('LaTeX box documents', () => {
  it('wraps the source in a cropped standalone document with the preambles', () => {
    const { tex, sourceLine } = latexDocument('\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}', '\\newcommand{\\R}{\\mathbb{R}}\n', '\\usepackage{tikz}');
    const lines = tex.split('\n');
    expect(lines[0]).toBe('\\documentclass[varwidth,border=1pt]{standalone}');
    expect(tex).toContain('\\usepackage{amsmath}');
    expect(lines.indexOf('\\newcommand{\\R}{\\mathbb{R}}')).toBeLessThan(lines.indexOf('\\usepackage{tikz}'));
    expect(lines[sourceLine - 1]).toContain('tikzpicture');
    expect(lines.at(-2)).toBe('\\end{document}');
  });

  it('keys compiles by everything that changes the output', () => {
    const a = latexKey({ source: 'x' });
    expect(latexKey({ source: 'x' }).hash).toBe(a.hash);
    expect(latexKey({ source: 'y' }).hash).not.toBe(a.hash);
    expect(latexKey({ source: 'x', engine: 'lualatex' }).hash).not.toBe(a.hash);
    expect(latexKey({ source: 'x', preamble: '\\def\\a{b}' }).hash).not.toBe(a.hash);
  });

  it('tags renders with their key', () => {
    const svg = tagSvg('<?xml version="1.0"?>\n<svg width="10pt" height="5pt"></svg>', 'abc123');
    expect(svg.startsWith('<?xml')).toBe(true);
    expect(svgTag(svg)).toBe('abc123');
    expect(svgSize(svg)).toEqual({ width: 10, height: 5 });
    expect(svgSize('<svg width="96" height="48">')).toEqual({ width: 72, height: 36 });
    expect(svgSize('<svg viewBox="0 0 30 20">')).toEqual({ width: 30, height: 20 });
  });

  it('reports the first error in terms of the source line', () => {
    const log = ['This is pdfTeX', '(./box.tex', './box.tex:7: Undefined control sequence.', 'l.7 \\foo', '', 'No pages of output.'].join('\n');
    expect(latexLogError(log, 6)).toMatchObject({ message: 'Undefined control sequence.', line: 2 });
    const classic = ['! LaTeX Error: File `nope.sty\' not found.', '', 'l.3 \\usepackage', ''].join('\n');
    const e = latexLogError(classic, 6);
    expect(e.message).toBe("LaTeX Error: File `nope.sty' not found.");
    expect(e.line).toBeUndefined(); // in the preamble, not the source
  });
});

describe('LaTeX box commands', () => {
  const setup = () => {
    const deck = createDeck();
    const slide = deck.slides[0]!.id;
    const reg = createRegistry();
    let d = reg.run(deck, 'object.add', { slide, object: { type: 'latex', id: 'L', x: 10, y: 20, width: 100, height: 50, source: '$x$' } }).deck;
    const box = () => d.slides[0]!.objects.find((o) => o.id === 'L') as LatexObject;
    return { reg, slide, box, set: (next: typeof d) => (d = next), get: () => d };
  };

  it('sets the source and fits the box to the render times the scale', () => {
    const t = setup();
    expect(t.box().scale).toBe(2);
    t.set(t.reg.run(t.get(), 'latex.setSource', { slide: t.slide, id: 'L', source: '$y$', preamble: '\\usepackage{tikz}' }).deck);
    expect(t.box()).toMatchObject({ source: '$y$', preamble: '\\usepackage{tikz}' });
    t.set(t.reg.run(t.get(), 'latex.fitRender', { slide: t.slide, id: 'L', width: 30, height: 12 }).deck);
    expect(t.box()).toMatchObject({ x: 10, y: 20, width: 60, height: 24 });
    // Fitting again to the same render changes nothing (no undo step).
    const same = t.reg.run(t.get(), 'latex.fitRender', { slide: t.slide, id: 'L', width: 30, height: 12 });
    expect(same.patches).toEqual([]);
    t.set(t.reg.run(t.get(), 'latex.setSource', { slide: t.slide, id: 'L', source: '$y$', preamble: '' }).deck);
    expect(t.box().preamble).toBeUndefined();
  });

  it('resizing changes the scale', () => {
    const t = setup();
    const resized = setObjectFrame(t.box(), { x: 10, y: 20, width: 200, height: 100 });
    expect(resized.scale).toBe(4);
  });
});
