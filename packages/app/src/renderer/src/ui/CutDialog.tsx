import { visibleSlides } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { exportCut, useEditor } from '../editor/store.ts';

/** Export Cut File (decision 0028): SVG or DXF for a laser cutter, exact size in millimetres. */
export function CutDialog(): ReactElement | null {
  const open = useEditor((s) => s.cutDialog);
  if (!open) return null;
  return <CutForm />;
}

function CutForm(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const current = useEditor((s) => s.currentSlideId);
  const [format, setFormat] = useState<'svg' | 'dxf'>('svg');
  const [hairline, setHairline] = useState(true);
  const [fills, setFills] = useState(false);
  const [which, setWhich] = useState<'current' | 'all'>('current');
  const close = () => useEditor.setState({ cutDialog: false });
  const mm = (pt: number) => Math.round((pt * 25.4) / 72 * 10) / 10;
  const slides = which === 'all' ? visibleSlides(deck).map((s) => s.id) : current ? [current] : [];
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog cut-dialog"
        role="dialog"
        aria-label="Export Cut File"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          close();
          void exportCut({ format, hairline, fills: format === 'svg' && fills }, slides);
        }}
      >
        <h2>Export Cut File</h2>
        <p className="muted">
          The file has the slide's exact size ({mm(deck.slideSize.width)} × {mm(deck.slideSize.height)} mm). Text becomes the outlines of its
          letters. Each color is its own layer, so the laser program can give each color its own cut, score or engrave setting.
        </p>
        <label className="field">
          <span className="field-label wide">Format</span>
          <select aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as 'svg' | 'dxf')}>
            <option value="svg">SVG (Glowforge, LightBurn, Inkscape)</option>
            <option value="dxf">DXF (CAD programs and most laser programs)</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label wide">Slides</span>
          <select aria-label="Slides" value={which} onChange={(e) => setWhich(e.target.value as 'current' | 'all')}>
            <option value="current">The current slide</option>
            <option value="all">Every visible slide, one file each</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={hairline} onChange={(e) => setHairline(e.target.checked)} /> Draw every line as a hairline (0.01 mm), which laser programs cut
        </label>
        {format === 'svg' && (
          <label className="check">
            <input type="checkbox" checked={fills} onChange={(e) => setFills(e.target.checked)} /> Keep the fills, for engraving
          </label>
        )}
        <p className="muted">
          {format === 'dxf' || !fills
            ? 'A filled shape without an outline is cut along its edge.'
            : 'A filled shape keeps its fill. Its outline is cut only if it has one.'}
        </p>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!slides.length}>
            Export
          </button>
        </div>
      </form>
    </div>
  );
}
