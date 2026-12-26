/**
 * Speaker notes for the current slide, under the canvas as in PowerPoint (decision 0022). Notes
 * are rich text with math and Markdown shortcuts. Ctrl+Shift+N, or the bar under the slide, shows the
 * pane; dragging its edge down hides it again.
 */
import type { ReactElement } from 'react';
import { useEditor } from '../editor/store.ts';
import { NotesEditor } from '../text/TextEditor.tsx';
import { useLayout } from './layoutPrefs.ts';

export function NotesPane(): ReactElement | null {
  const show = useEditor((s) => s.showNotes);
  const slideId = useEditor((s) => s.currentSlideId);
  const notes = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId)?.notes);
  const presenting = useEditor((s) => s.presenting !== null);
  const height = useLayout((s) => s.notes);
  if (!show || !slideId || presenting) return null;
  return (
    <section className="notes-pane" aria-label="Speaker notes pane" data-testid="notes-pane" style={{ height }}>
      <div className="notes-label">Notes</div>
      <div className="notes-body">
        <div className="cd-text auto">
          <NotesEditor slideId={slideId} notes={notes} />
        </div>
        {!notes && <div className="notes-hint">Click to add speaker notes.</div>}
      </div>
    </section>
  );
}
