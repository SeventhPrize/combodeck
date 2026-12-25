/** Insert › LaTeX and editing a box's source (decision 0014). */
import { dispatch, notify, select, useEditor } from '../editor/store.ts';
import { paperLabels, paperParts, paperRegions } from '@combodeck/core';

const state = () => useEditor.getState();

const SAMPLE = '\\begin{align*}\n  e^{x} &= \\sum_{k=0}^{\\infty} \\frac{x^k}{k!}\n\\end{align*}';

/** Put the caret in the box's source in the format panel (once the panel shows it). */
export function focusLatexSource(id: string): void {
  let tries = 0;
  const attempt = () => {
    const el = document.querySelector<HTMLTextAreaElement>(`textarea[data-latex-source="${CSS.escape(id)}"]`);
    if (el) {
      el.focus();
      el.select();
    } else if (++tries < 20) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

/** Insert a references list filling most of the slide below the title area, and select it. */
export function insertReferences(): string | null {
  const s = state();
  if (!s.currentSlideId) return null;
  const { width: W, height: H } = s.deck.slideSize;
  const object = { type: 'references', x: W * 0.08, y: H * 0.25, width: W * 0.84, height: H * 0.65 };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert References' });
  if (!r) return null;
  select([r.id]);
  return r.id;
}

/** Insert a LaTeX box in the middle of the slide, select it and open its source. */
export function insertLatex(source = SAMPLE, preamble?: string): string | null {
  const s = state();
  if (!s.currentSlideId) return null;
  const { width: W, height: H } = s.deck.slideSize;
  const width = 240;
  const height = 60;
  const object = { type: 'latex', x: (W - width) / 2, y: (H - height) / 2, width, height, source, ...(preamble ? { preamble } : {}) };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert LaTeX' });
  if (!r) return null;
  select([r.id]);
  focusLatexSource(r.id);
  return r.id;
}

/**
 * Insert a live LaTeX float (decision 0025): a box showing a float of the project's paper (the
 * first labelled figure, table or algorithm; the LaTeX panel picks another). Returns its id.
 */
export function insertPaperFloat(float?: { label?: string; region?: string }): string | null {
  const s = state();
  if (!s.currentSlideId) return null;
  const text = s.project?.paper?.text;
  if (text === undefined) {
    notify('The project names no paper, or the paper could not be read. Set tex_root in project.toml to the paper\'s main file.', 'error');
    return null;
  }
  const body = paperParts(text)?.body ?? '';
  const labels = paperLabels(body);
  const first = labels.find((l) => /^(figure|table|algorithm)/.test(l.env ?? '')) ?? labels[0];
  const target = float ?? (first ? { label: first.label } : paperRegions(body)[0] !== undefined ? { region: paperRegions(body)[0]! } : null);
  if (!target) {
    notify('The paper has no \\label and no marked region (% combodeck:begin name … % combodeck:end).', 'error');
    return null;
  }
  const { width: W, height: H } = s.deck.slideSize;
  const width = W * 0.6;
  const height = H * 0.4;
  const object = { type: 'latex', x: (W - width) / 2, y: (H - height) / 2, width, height, scale: 1.5, source: '', float: target };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert Float from the Paper' });
  if (!r) return null;
  select([r.id]);
  return r.id;
}
