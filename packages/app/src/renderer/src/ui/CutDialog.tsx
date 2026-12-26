import { fromPt, visibleSlides } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { exportCut, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

/** Export Vector File (decisions 0028, 0034): SVG or DXF at the slide's exact size; fills kept. */
export function CutDialog(): ReactElement | null {
  const open = useEditor((s) => s.cutDialog);
  if (!open) return null;
  return <CutForm />;
}

function CutForm(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const current = useEditor((s) => s.currentSlideId);
  const [format, setFormat] = useState<'svg' | 'dxf'>('svg');
  const [hairline, setHairline] = useState(false);
  const [which, setWhich] = useState<'current' | 'all'>('current');
  const close = () => useEditor.setState({ cutDialog: false });
  useEscape(close);
  const units = deck.units;
  const shown = (pt: number) => Math.round(fromPt(pt, units) * 100) / 100;
  const slides = which === 'all' ? visibleSlides(deck).map((s) => s.id) : current ? [current] : [];
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog cut-dialog"
        role="dialog"
        aria-label="Export Vector File"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          close();
          void exportCut({ format, hairline, fills: format === 'svg' }, slides);
        }}
      >
        <h2>Export Vector File</h2>
        <p className="muted">
          The exported file has the same size as the slide ({shown(deck.slideSize.width)} × {shown(deck.slideSize.height)} {units}). Text
          becomes the outlines of its letters.
        </p>
        <label className="field">
          <span className="field-label wide">Format</span>
          <select aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as 'svg' | 'dxf')}>
            <option value="svg">SVG (keeps fills)</option>
            <option value="dxf">DXF (outlines only)</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label wide">Slides</span>
          <select aria-label="Slides" value={which} onChange={(e) => setWhich(e.target.value as 'current' | 'all')}>
            <option value="current">This slide</option>
            <option value="all">Every visible slide, one file each</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={hairline} onChange={(e) => setHairline(e.target.checked)} /> Draw every line as a hairline (0.01 mm)
        </label>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!slides.length}>
            Export…
          </button>
        </div>
      </form>
    </div>
  );
}
