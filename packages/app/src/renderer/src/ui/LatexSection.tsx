/** Properties of a LaTeX box (decision 0014): its source, its own preamble lines and the compile status. */
import { paperLabels, paperParts, paperRegions, type LatexFloat, type LatexObject } from '@combodeck/core';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { recompileLatex, useLatexBoxes } from '../latex/latexBoxes.ts';
import { Section } from './Section.tsx';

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
    <Section className="latex-section" title={box.float ? 'LaTeX from the paper' : 'LaTeX'}>
      <PaperFloat slideId={slideId} box={box} />
      {box.float ? (
        <details className="latex-float-source">
          <summary>Source as last read from the paper</summary>
          <pre className="latex-log">{box.source}</pre>
        </details>
      ) : (
      <>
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
      </>
      )}
      <p className={st?.status === 'error' ? 'field-error' : 'muted'} data-testid="latex-status">
        {status}
      </p>
      {st?.status === 'error' && st.error?.excerpt && <pre className="latex-log">{st.error.excerpt}</pre>}
      <button type="button" onClick={() => recompileLatex(box.id)}>
        Compile again
      </button>
    </Section>
  );
}

/** The floats a paper offers: its labels (with their environment and caption) and marked regions. */
export function usePaperFloats(): { value: string; label: string; float: Pick<LatexFloat, 'label' | 'region'> }[] | null {
  const text = useEditor((s) => s.project?.paper?.text);
  return useMemo(() => {
    if (text === undefined) return null;
    const body = paperParts(text)?.body ?? '';
    return [
      ...paperLabels(body).map((l) => ({ value: `label:${l.label}`, label: `${l.label}${l.env ? ` (${l.env})` : ''}${l.caption ? `: ${l.caption}` : ''}`, float: { label: l.label } })),
      ...paperRegions(body).map((r) => ({ value: `region:${r}`, label: `Region ${r}`, float: { region: r } })),
    ];
  }, [text]);
}

/**
 * Live LaTeX float (decision 0025): which float of the paper the box shows, its caption and width.
 * The box follows the paper and is numbered as in it.
 */
function PaperFloat({ slideId, box }: { slideId: string; box: LatexObject }): ReactElement | null {
  const floats = usePaperFloats();
  const f = box.float;
  if (!floats && !f) return null;
  const current = f ? (f.label !== undefined ? `label:${f.label}` : `region:${f.region ?? ''}`) : '';
  const set = (float: LatexFloat | null, label: string) => dispatch('latex.setFloat', { slide: slideId, id: box.id, float }, { label });
  const options = floats ?? [];
  return (
    <>
      <label className="field">
        <span className="field-label wide">Float of the paper</span>
        <select
          aria-label="Float of the paper"
          value={current}
          onChange={(e) => {
            const chosen = options.find((o) => o.value === e.target.value);
            set(chosen ? { ...chosen.float, caption: f?.caption ?? true, width: f?.width ?? 'paper' } : null, chosen ? 'Float from the paper' : 'Stop following the paper');
          }}
        >
          <option value="">None: write the source here</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          {f && !options.some((o) => o.value === current) && <option value={current}>{`${current.replace(/^\w+:/, '')} (not in the paper)`}</option>}
        </select>
      </label>
      {f && (
        <>
          <label className="check">
            <input type="checkbox" checked={f.caption} onChange={(e) => set({ ...f, caption: e.target.checked }, 'Float caption')} />
            Show the caption
          </label>
          <label className="field">
            <span className="field-label wide">Width</span>
            <select aria-label="Float width" value={f.width} onChange={(e) => set({ ...f, width: e.target.value as LatexFloat['width'] }, 'Float width')}>
              <option value="paper">As wide as in the paper, scaled into the box</option>
              <option value="box">Rewrapped at the width of the box</option>
            </select>
          </label>
        </>
      )}
    </>
  );
}
