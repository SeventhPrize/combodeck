import { SLIDE_SIZE_LABELS, SLIDE_SIZE_PRESETS, fromPt, toPt } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

/** Slide Size…: a preset or a custom size in document units. Objects keep their positions. */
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
  useEscape(close);
  const width = Number(w);
  const height = Number(h);
  const valid = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.005 * Math.max(1, Math.abs(b));
  const preset = valid
    ? (Object.entries(SLIDE_SIZE_PRESETS).find(([, p]) => near(width, fromPt(p.width, units)) && near(height, fromPt(p.height, units)))?.[0] ?? 'custom')
    : 'custom';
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
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <h2>Slide size</h2>
        <label className="field">
          <span className="field-label wide">Size</span>
          <select
            aria-label="Size preset"
            value={preset}
            onChange={(e) => {
              const p = SLIDE_SIZE_PRESETS[e.target.value as keyof typeof SLIDE_SIZE_PRESETS];
              if (!p) return;
              setW(String(Number(fromPt(p.width, units).toFixed(4))));
              setH(String(Number(fromPt(p.height, units).toFixed(4))));
            }}
          >
            {Object.entries(SLIDE_SIZE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
            <option value="custom">Custom (type the width and height below)</option>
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
