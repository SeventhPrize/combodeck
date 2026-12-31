import { fromPt, toPt } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { repeatSelection } from '../editor/repeat.ts';
import { useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

/** Repeat the selection in a grid (decision 0019): rows, columns and the gaps between copies. */
export function RepeatDialog(): ReactElement | null {
  const open = useEditor((s) => s.repeatDialog);
  if (!open) return null;
  return <RepeatForm />;
}

function RepeatForm(): ReactElement {
  const units = useEditor((s) => s.deck.units);
  const [rows, setRows] = useState('1');
  const [columns, setColumns] = useState('3');
  const [gapX, setGapX] = useState(String(Math.round(fromPt(12, units) * 1000) / 1000));
  const [gapY, setGapY] = useState(String(Math.round(fromPt(12, units) * 1000) / 1000));
  const close = () => useEditor.setState({ repeatDialog: false });
  useEscape(close);
  const r = Math.round(Number(rows));
  const c = Math.round(Number(columns));
  const gx = Number(gapX);
  const gy = Number(gapY);
  const count = r * c - 1;
  const valid = r >= 1 && c >= 1 && r <= 100 && c <= 100 && count >= 1 && count <= 1000 && Number.isFinite(gx) && Number.isFinite(gy);
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog repeat-dialog"
        role="dialog"
        aria-label="Repeat"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          repeatSelection(r, c, toPt(gx, units), toPt(gy, units));
          close();
        }}
      >
        <h2>Repeat</h2>
        <p className="muted">
          The selected objects are copied into a grid. The objects themselves stay in the top-left cell. Each gap is the
          space between two neighbouring copies. A negative gap makes the copies overlap.
        </p>
        <div className="field-grid">
          <label className="field">
            <span className="field-label wide">Rows</span>
            <input aria-label="Rows" autoFocus inputMode="numeric" value={rows} onChange={(e) => setRows(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label wide">Columns</span>
            <input aria-label="Columns" inputMode="numeric" value={columns} onChange={(e) => setColumns(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label wide">Gap across</span>
            <input aria-label="Gap across" inputMode="decimal" value={gapX} onChange={(e) => setGapX(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
          <label className="field">
            <span className="field-label wide">Gap down</span>
            <input aria-label="Gap down" inputMode="decimal" value={gapY} onChange={(e) => setGapY(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
        </div>
        <p className="muted">{valid ? `This makes ${count} ${count === 1 ? 'copy' : 'copies'}.` : 'Rows and columns are whole numbers from 1 to 100, and the grid has at most 1000 copies.'}</p>
        <div className="dialog-buttons">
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
