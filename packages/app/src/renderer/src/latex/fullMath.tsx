/**
 * Equations rendered with full LaTeX (the per-equation fallback, decision 0014). The main process
 * compiles each (or reuses the bundle's snapshot); the render sits on the text's baseline and
 * scales with the font: the render is at 10 pt, so its sizes divided by 10 are `em`. Until it
 * arrives, or if it fails, the MathJax rendering shows instead (never a blank).
 */
import { splitTag, type LatexError } from '@combodeck/core';
import { useEffect, type ReactElement } from 'react';
import { create } from 'zustand';
import { useEditor } from '../editor/store.ts';

export type FullMathState =
  | { status: 'pending' }
  | { status: 'ok'; url: string; width: number; height: number; depth: number }
  | { status: 'error'; error: LatexError; missingTool?: string | undefined };

export const useFullMath = create<Record<string, FullMathState>>(() => ({}));

const inflight = new Map<string, Promise<FullMathState>>();

/** Key of an equation's render: its source, kind and the project preamble it compiles with. */
export function fullMathKey(latex: string, display: boolean, preamble = useEditor.getState().project?.preamble ?? ''): string {
  return `${display ? 'D' : 'I'}|${preamble.length}:${hashString(preamble)}|${latex}`;
}

function hashString(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

/** Render an equation with full LaTeX (once per key); resolves when it is done. */
export function ensureFullMath(latex: string, display: boolean): Promise<FullMathState> {
  const key = fullMathKey(latex, display);
  const known = useFullMath.getState()[key];
  if (known && known.status !== 'pending') return Promise.resolve(known);
  let p = inflight.get(key);
  if (!p) {
    useFullMath.setState({ [key]: { status: 'pending' } });
    p = window.combodeck.latex.renderMath({ latex, display }).then(
      (r): FullMathState => (r.ok ? { status: 'ok', url: r.url, width: r.width, height: r.height, depth: r.depth } : { status: 'error', error: r.error, missingTool: r.missingTool }),
      (e: unknown): FullMathState => ({ status: 'error', error: { message: e instanceof Error ? e.message : String(e), excerpt: '' } }),
    );
    inflight.set(key, p);
    void p.then((st) => {
      inflight.delete(key);
      useFullMath.setState({ [key]: st });
    });
  }
  return p;
}

/**
 * The full-LaTeX render of an equation; `fallback` (MathJax) shows until it is there or if it fails.
 * `tagView` draws a display equation's number, in the same type as MathJax's numbers.
 */
export function FullMath({ latex, display, fallback, tagView }: { latex: string; display: boolean; fallback: ReactElement; tagView: (tag: string) => ReactElement }): ReactElement {
  const preamble = useEditor((s) => s.project?.preamble ?? '');
  const key = fullMathKey(latex, display, preamble);
  const st = useFullMath((s) => s[key]);
  useEffect(() => {
    if (latex) void ensureFullMath(latex, display);
  }, [latex, display, preamble]);
  if (st?.status !== 'ok') {
    return (
      <span className="cd-full-math-fallback" data-full-math={st?.status ?? 'pending'} title={st?.status === 'error' ? `Full LaTeX failed: ${st.error.message}` : 'Rendering with LaTeX'}>
        {fallback}
      </span>
    );
  }
  const img = (
    <img
      className={display ? 'cd-full-math display' : 'cd-full-math'}
      src={st.url}
      alt={latex}
      data-latex={latex}
      data-full-math="ok"
      draggable={false}
      style={{ height: `${st.height / 10}em`, verticalAlign: `${-st.depth / 10}em` }}
    />
  );
  // A numbered equation: LaTeX set it without its number (`splitTag`), so the number goes at the
  // right edge of the line, where MathJax would put it.
  const tag = display ? splitTag(latex).tag : null;
  if (tag === null) return img;
  return (
    <span className="cd-full-math-tagged" style={{ display: 'block', position: 'relative' }}>
      {img}
      <span className="cd-full-math-tag" style={{ position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)' }}>
        {tagView(tag)}
      </span>
    </span>
  );
}
