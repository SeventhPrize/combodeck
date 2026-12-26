/**
 * Dividers that resize the slide list, the properties panel and the notes pane by dragging, as in
 * PowerPoint (M24). Each lies over the edge of its pane; double-click puts the pane back to its
 * first size. Dragged most of the way shut, a pane closes to a thin bar; a click on the bar, or a
 * drag back out, opens it again. Sizes are kept in layoutPrefs.
 */
import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import { useEditor } from '../editor/store.ts';
import { LAYOUT_LIMITS, setPaneOpen, setPaneSize, useLayout } from './layoutPrefs.ts';

type Pane = keyof typeof LAYOUT_LIMITS;

const LABELS: Record<Pane, string> = {
  sidebar: 'Drag to resize the slide list, or drag it shut. Double-click to restore its size.',
  properties: 'Drag to resize the properties panel, or drag it shut. Double-click to restore its size.',
  notes: 'Drag to resize the notes pane, or drag it shut. Double-click to restore its size.',
};

const NAMES: Record<Pane, string> = { sidebar: 'slide list', properties: 'properties panel', notes: 'notes' };

/** Whether a pane is open, and a way to open or close it. */
export function usePaneOpen(pane: Pane): boolean {
  const notes = useEditor((s) => s.showNotes);
  const side = useLayout((s) => pane === 'notes' || !s.closed.includes(pane));
  return pane === 'notes' ? notes : side;
}

export function setOpen(pane: Pane, open: boolean): void {
  if (pane === 'notes') useEditor.setState({ showNotes: open });
  else setPaneOpen(pane, open);
}

function Splitter({ pane }: { pane: Pane }): ReactElement {
  const size = useLayout((s) => s[pane]);
  const open = usePaneOpen(pane);
  const vertical = pane !== 'notes';
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = vertical ? e.clientX : e.clientY;
    const from = open ? size : 0;
    // The slide list grows to the right; the panel and the notes pane grow towards the canvas.
    const sign = pane === 'sidebar' ? 1 : -1;
    const move = (ev: PointerEvent) => {
      const want = from + sign * ((vertical ? ev.clientX : ev.clientY) - start);
      // Less than half its least size: the pane shuts.
      // A pane dragged shut opens again at the size it had before the drag.
      const shut = want < LAYOUT_LIMITS[pane].min / 2;
      setOpen(pane, !shut);
      setPaneSize(pane, shut ? (open ? size : LAYOUT_LIMITS[pane].initial) : want);
    };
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
      aria-valuenow={open ? size : 0}
      aria-valuemin={0}
      aria-valuemax={LAYOUT_LIMITS[pane].max}
      title={LABELS[pane]}
      data-testid={`splitter-${pane}`}
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        setOpen(pane, true);
        setPaneSize(pane, LAYOUT_LIMITS[pane].initial);
      }}
    />
  );
}

/** A closed pane: a thin bar that opens it with a click. */
export function PaneBar({ pane }: { pane: Pane }): ReactElement {
  const label = pane === 'sidebar' ? 'Slides' : pane === 'properties' ? 'Format' : 'Notes';
  return (
    <button
      type="button"
      className={`pane-bar pane-bar-${pane}`}
      title={`Show the ${NAMES[pane]}`}
      aria-label={`Show the ${NAMES[pane]}`}
      data-testid={`pane-bar-${pane}`}
      onClick={() => setOpen(pane, true)}
    >
      <span>{pane === 'notes' ? `▴ ${label}` : label}</span>
    </button>
  );
}

export function Splitters(): ReactElement {
  const presenting = useEditor((s) => s.presenting !== null);
  return (
    <>
      <Splitter pane="sidebar" />
      <Splitter pane="properties" />
      {!presenting && <Splitter pane="notes" />}
    </>
  );
}
