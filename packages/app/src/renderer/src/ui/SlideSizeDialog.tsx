import { SLIDE_SIZE_LABELS, SLIDE_SIZE_PRESETS, fromPt, toPt } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';

/** Custom slide size in document units. Objects keep their positions. */
export function SlideSizeDialog(): ReactElement | null {
  const open = useEditor((s) => s.slideSizeDialog);
  if (!open) return null;
  return <SizeForm />;
}

function SizeForm(): ReactElement {
  const size = useEditor((s) => s.deck.slideSize);
  const units = useEditor((s) => s.deck.units);
  const [w, setW] = useState(String(Number(fromPt(size.width, units).toFixed(4))));
  const [h, setH] = useState(String(Number(fromPt(size.height, units).toFixed(4))));
  const close = () => useEditor.setState({ slideSizeDialog: false });
  const width = Number(w);
  const height = Number(h);
  const valid = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
  const apply = () => {
    if (!valid) return;
    dispatch('deck.setSlideSize', { width: toPt(width, units), height: toPt(height, units) });
    close();
  };
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog"
        role="dialog"
        aria-label="Slide size"
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <h2>Slide size</h2>
        <label className="field">
          <span className="field-label wide">Preset</span>
          <select
            aria-label="Size preset"
            value=""
            onChange={(e) => {
              const p = SLIDE_SIZE_PRESETS[e.target.value as keyof typeof SLIDE_SIZE_PRESETS];
              if (!p) return;
              setW(String(Number(fromPt(p.width, units).toFixed(4))));
              setH(String(Number(fromPt(p.height, units).toFixed(4))));
            }}
          >
            <option value="">Choose…</option>
            {Object.entries(SLIDE_SIZE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">W</span>
            <input aria-label="Slide width" autoFocus value={w} onChange={(e) => setW(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
          <label className="field">
            <span className="field-label">H</span>
            <input aria-label="Slide height" value={h} onChange={(e) => setH(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
        </div>
        <div className="dialog-buttons">
          <button
            type="button"
            title="Swap width and height (portrait / landscape)"
            onClick={() => {
              setW(h);
              setH(w);
            }}
          >
            Swap W and H
          </button>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!valid}>
            OK
          </button>
        </div>
      </form>
    </div>
  );
}
