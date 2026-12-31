import { objectColors, resolveColor, walkObjects } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { selectedObjects } from '../editor/drawCommands.ts';
import { dispatch, useEditor } from '../editor/store.ts';
import { ColorPicker } from './ColorPicker.tsx';
import { useEscape } from './useEscape.ts';

/** Recolor (decision 0027): every colour the selected objects use, each with its replacement. */
export function RecolorDialog(): ReactElement | null {
  const open = useEditor((s) => s.recolorDialog);
  if (!open) return null;
  return <RecolorForm />;
}

/** The colours the selection uses, as written, once each (case ignored), most used first. */
function selectionColors(): string[] {
  const counts = new Map<string, { color: string; n: number }>();
  for (const o of walkObjects(selectedObjects())) {
    for (const c of objectColors(o)) {
      const key = c.toLowerCase();
      const e = counts.get(key) ?? { color: c, n: 0 };
      e.n++;
      counts.set(key, e);
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((e) => e.color);
}

function RecolorForm(): ReactElement {
  const theme = useEditor((s) => s.theme);
  const [colors] = useState(selectionColors);
  const [next, setNext] = useState<Record<string, string>>({});
  const close = () => useEditor.setState({ recolorDialog: false });
  useEscape(close);
  const changed = Object.fromEntries(Object.entries(next).filter(([from, to]) => from.toLowerCase() !== to.toLowerCase()));
  const count = Object.keys(changed).length;
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog recolor-dialog"
        role="dialog"
        aria-label="Recolor"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const { currentSlideId, selection } = useEditor.getState();
          if (currentSlideId && count) dispatch('object.recolor', { slide: currentSlideId, ids: selection, colors: changed }, { label: 'Recolor' });
          close();
        }}
      >
        <h2>Recolor</h2>
        {colors.length ? (
          <>
            <p className="muted">
              These are the colors the selected objects use. Pick a new color for any of them. Every fill, outline, gradient stop and
              piece of text in that color changes to the new one.
            </p>
            <div className="recolor-list">
              {colors.map((c) => (
                <div className="recolor-row" key={c} data-color={c}>
                  <span className="recolor-from" style={{ background: resolveColor(theme, c) }} title={c} />
                  <span className="recolor-name">{c}</span>
                  <span aria-hidden="true">→</span>
                  <ColorPicker label={`New color for ${c}`} value={next[c] ?? c} onChange={(v) => setNext((n) => ({ ...n, [c]: v }))} />
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">The selected objects have no colors to change.</p>
        )}
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={count === 0}>
            {count ? `Change ${count} ${count === 1 ? 'color' : 'colors'}` : 'Change colors'}
          </button>
        </div>
      </form>
    </div>
  );
}
