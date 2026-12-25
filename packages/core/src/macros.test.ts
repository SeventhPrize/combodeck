import { describe, expect, it } from 'vitest';
import { formatMacros, parseMacros } from './macros.ts';

describe('deck macros as text', () => {
  it('reads name = body lines, with arguments', () => {
    const r = parseMacros('\\R = \\mathbb{R}\n\\norm[1] = \\left\\lVert #1 \\right\\rVert\n% a comment');
    expect(r).toEqual({ ok: true, macros: { R: '\\mathbb{R}', norm: ['\\left\\lVert #1 \\right\\rVert', 1] } });
  });

  it('reads TeX definitions pasted from a preamble', () => {
    const r = parseMacros('\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\inner}[2]{\\langle #1, #2 \\rangle}\n\\DeclareMathOperator{\\Tr}{Tr}');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.macros['R']).toBe('\\mathbb{R}');
    expect(r.macros['inner']).toEqual(['\\langle #1, #2 \\rangle', 2]);
    expect(r.macros['Tr']).toBeDefined();
    // Saved back in the dialog's own form.
    expect(formatMacros({ R: r.macros['R']! })).toBe('\\R = \\mathbb{R}');
  });

  it('names the line it cannot read', () => {
    expect(parseMacros('\\R = \\mathbb{R}\nnot a macro')).toMatchObject({ ok: false, line: 2 });
    expect(parseMacros('\\newcommand{\\R}')).toMatchObject({ ok: false, line: 1 });
  });
});
