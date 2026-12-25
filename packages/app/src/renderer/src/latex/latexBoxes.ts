/**
 * LaTeX boxes in the editor window (decision 0014): ask the main process to compile each box whose
 * source (or the project's preamble) changed, show its last good render, and keep the box the
 * render's natural size times its `scale` (folded into the step that changed it).
 */
import { walkObjects, type Deck, type LatexError, type LatexObject } from '@combodeck/core';
import type { LoadedProject } from '@combodeck/core/node';
import type { PictureSource } from '@combodeck/render';
import { create } from 'zustand';
import { session, useEditor } from '../editor/store.ts';

export interface LatexBoxState {
  status: 'compiling' | 'ok' | 'error';
  /** The render shown: the current one, or the last good one while compiling or after an error. */
  url?: string | undefined;
  error?: LatexError | undefined;
  missingTool?: string | undefined;
}

export const useLatexBoxes = create<Record<string, LatexBoxState>>(() => ({}));

const patch = (id: string, p: Partial<LatexBoxState>) => useLatexBoxes.setState((s) => ({ [id]: { status: 'compiling', ...s[id], ...p } }));

/** Per box: what its current render was requested for. */
const requested = new Map<string, string>();

function projectKey(project: LoadedProject): string {
  const p = project.project;
  return `${p?.engine ?? ''}|${p?.shell_escape ? 1 : 0}|${project.preamble}`;
}

/** Compile boxes whose input changed since their last request. Waits for the project to load. */
export function syncLatexBoxes(deck: Deck, project: LoadedProject | null): void {
  if (!project) return;
  const env = projectKey(project);
  const present = new Set<string>();
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'latex') continue;
      present.add(o.id);
      const key = `${env}\n${o.preamble ?? ''}\n${o.source}`;
      if (requested.get(o.id) === key) continue;
      requested.set(o.id, key);
      void compile(slide.id, o, key);
    }
  }
  for (const id of [...requested.keys()]) if (!present.has(id)) requested.delete(id);
}

async function compile(slideId: string, o: LatexObject, key: string): Promise<void> {
  patch(o.id, { status: 'compiling' });
  try {
    const reply = await window.combodeck.latex.render({ id: o.id, source: o.source, ...(o.preamble ? { preamble: o.preamble } : {}) });
    if (requested.get(o.id) !== key) return; // superseded by a newer edit
    if (!reply.ok) {
      patch(o.id, { status: 'error', error: reply.error, missingTool: reply.missingTool, ...(reply.url ? { url: reply.url } : {}) });
      return;
    }
    patch(o.id, { status: 'ok', url: reply.url, error: undefined, missingTool: undefined });
    try {
      session.execute('latex.fitRender', { slide: slideId, id: o.id, width: reply.width, height: reply.height }, { amend: true });
    } catch {
      // The box was deleted meanwhile.
    }
  } catch (e) {
    if (requested.get(o.id) === key) patch(o.id, { status: 'error', error: { message: e instanceof Error ? e.message : String(e), excerpt: '' } });
  }
}

/** Compile box `id` again (e.g. after installing a package). */
export function recompileLatex(id: string): void {
  requested.delete(id);
  syncLatexBoxes(session.deck, useEditor.getState().project);
}

/** What the canvas shows for a box: its render, a badge when it failed, the error on hover. */
export function latexSource(o: LatexObject, st: LatexBoxState | undefined): PictureSource {
  if (!st) return {};
  if (st.status === 'error') {
    const where = st.error?.line !== undefined ? ` (line ${st.error.line})` : '';
    return { url: st.url, badge: st.missingTool ? 'No TeX' : 'Error', title: `${st.error?.message ?? 'LaTeX failed'}${where}` };
  }
  return { url: st.url, title: st.status === 'compiling' ? 'Compiling…' : o.source };
}
