/**
 * Dividers that resize the slide list, the properties panel and the notes pane by dragging, as in
 * PowerPoint (M24). Each lies over the edge of its pane; double-click puts the pane back to its
 * first size. Sizes are kept in layoutPrefs.
 */
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { useEditor } from '../editor/store.ts';
import { LAYOUT_LIMITS, setPaneSize, useLayout } from './layoutPrefs.ts';

type Pane = keyof typeof LAYOUT_LIMITS;

const LABELS: Record<Pane, string> = {
  sidebar: 'Drag to resize the slide list. Double-click to restore its size.',
  properties: 'Drag to resize the properties panel. Double-click to restore its size.',
  notes: 'Drag to resize the notes pane. Double-click to restore its size.',
};

function Splitter({ pane }: { pane: Pane }): ReactElement {
  const size = useLayout((s) => s[pane]);
  const vertical = pane !== 'notes';
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = vertical ? e.clientX : e.clientY;
    const from = size;
    // The slide list grows to the right; the panel and the notes pane grow towards the canvas.
    const sign = pane === 'sidebar' ? 1 : -1;
    const move = (ev: PointerEvent) => setPaneSize(pane, from + sign * ((vertical ? ev.clientX : ev.clientY) - start));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('dragging');
    };
    el.classList.add('dragging');
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <div
      className={`splitter splitter-${pane}`}
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-label={LABELS[pane]}
      aria-valuenow={size}
      aria-valuemin={LAYOUT_LIMITS[pane].min}
      aria-valuemax={LAYOUT_LIMITS[pane].max}
      title={LABELS[pane]}
      data-testid={`splitter-${pane}`}
      onPointerDown={onPointerDown}
      onDoubleClick={() => setPaneSize(pane, LAYOUT_LIMITS[pane].initial)}
    />
  );
}

export function Splitters(): ReactElement {
  const notes = useEditor((s) => s.showNotes);
  return (
    <>
      <Splitter pane="sidebar" />
      <Splitter pane="properties" />
      {notes && <Splitter pane="notes" />}
    </>
  );
}
