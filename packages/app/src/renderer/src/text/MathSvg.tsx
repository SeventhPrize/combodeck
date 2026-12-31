/**
 * Equations drawn with MathJax, for the static text renderer (`MathContext` in @combodeck/render)
 * and the editor's math nodes. While a new expression renders, the last good one stays on screen.
 */
import type { MathProps } from '@combodeck/render';
import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { mathGeneration, onMathReset, peekTeX, renderTeX, type Rendered } from './mathjax.ts';
import { FullMath } from '../latex/fullMath.tsx';

export function useRenderedTeX(latex: string, display: boolean): Rendered | undefined {
  const generation = useSyncExternalStore(onMathReset, mathGeneration);
  const [rendered, setRendered] = useState(() => peekTeX(latex, display));
  useEffect(() => {
    const cached = peekTeX(latex, display);
    if (cached) {
      setRendered(cached);
      return;
    }
    let live = true;
    void renderTeX(latex, display).then((r) => live && setRendered(r));
    return () => {
      live = false;
    };
  }, [latex, display, generation]);
  return rendered;
}

export function MathSvg({ latex, display, full }: MathProps): ReactElement {
  if (full) return <FullMath latex={latex} display={display} fallback={<MathJaxSvg latex={latex} display={display} />} tagView={tagView} />;
  return <MathJaxSvg latex={latex} display={display} />;
}

/** A full-LaTeX equation's number, set by MathJax like the numbers of the other equations. */
export const tagView = (tag: string): ReactElement => <MathJaxSvg latex={`\\text{${tag.replace(/[\\{}]/g, '')}}`} display={false} />;

function MathJaxSvg({ latex, display }: MathProps): ReactElement {
  const r = useRenderedTeX(latex, display);
  if (!r) {
    return (
      <span className="cd-math pending" data-latex={latex}>
        {latex}
      </span>
    );
  }
  return (
    <span
      className={r.error ? 'cd-math error' : 'cd-math'}
      data-latex={latex}
      data-rendered="true"
      dangerouslySetInnerHTML={{ __html: r.html }}
    />
  );
}
