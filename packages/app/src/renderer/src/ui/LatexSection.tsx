/** Properties of a LaTeX box (decision 0014): its source, its own preamble lines and the compile status. */
import type { LatexObject } from '@combodeck/core';
import { useEffect, useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { recompileLatex, useLatexBoxes } from '../latex/latexBoxes.ts';

export function LatexSection({ slideId, box }: { slideId: string; box: LatexObject }): ReactElement {
  const st = useLatexBoxes((s) => s[box.id]);
  const engine = useEditor((s) => (s.project?.status === 'ok' ? s.project.project?.engine : undefined)) ?? 'pdflatex';
  const [source, setSource] = useState(box.source);
  const [preamble, setPreamble] = useState(box.preamble ?? '');
  // Follow the document (undo, edits elsewhere) unless the text is being edited here.
  useEffect(() => setSource(box.source), [box.source]);
  useEffect(() => setPreamble(box.preamble ?? ''), [box.preamble]);
  const commit = () => {
    if (source === box.source && preamble === (box.preamble ?? '')) return;
    dispatch('latex.setSource', { slide: slideId, id: box.id, source, preamble }, { label: 'Edit LaTeX' });
  };
  const status = !st
    ? 'Waiting for the project…'
    : st.status === 'compiling'
      ? `Compiling with ${engine}…`
      : st.status === 'ok'
        ? `Compiled with ${engine}`
        : st.missingTool
          ? st.error?.message
          : `Error${st.error?.line !== undefined ? ` on line ${st.error.line}` : ''}: ${st.error?.message ?? ''}${st.url ? ' (showing the last good render)' : ''}`;
  return (
    <section className="latex-section">
      <h3>LaTeX</h3>
      <label className="field live-settings">
        <span className="field-label wide">Source (Ctrl+Enter compiles)</span>
        <textarea
          aria-label="LaTeX source"
          data-latex-source={box.id}
          spellCheck={false}
          rows={8}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              commit();
            }
          }}
        />
      </label>
      <label className="field live-settings">
        <span className="field-label wide">Preamble for this box</span>
        <textarea aria-label="LaTeX box preamble" spellCheck={false} rows={2} value={preamble} placeholder="\usepackage{tikz}" onChange={(e) => setPreamble(e.target.value)} onBlur={commit} />
      </label>
      <p className={st?.status === 'error' ? 'field-error' : 'muted'} data-testid="latex-status">
        {status}
      </p>
      {st?.status === 'error' && st.error?.excerpt && <pre className="latex-log">{st.error.excerpt}</pre>}
      <button type="button" onClick={() => recompileLatex(box.id)}>
        Compile again
      </button>
    </section>
  );
}
