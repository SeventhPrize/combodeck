import { PAPER_SIZES, SheetSchema, fromPt, sheetFit, sheetLayout, toPt, type CropMarks, type PaperName, type Sheet } from '@combodeck/core';
import { ColorPicker } from './ColorPicker.tsx';
import { useState, type ReactElement } from 'react';
import { exportPdf, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

const PAPER_NAMES: Record<PaperName, string> = { a4: 'A4', a3: 'A3', letter: 'US Letter', legal: 'US Legal', tabloid: 'Tabloid' };
const MARK_NAMES: Record<CropMarks, string> = {
  none: 'None',
  edges: 'At the edges of the sheet',
  corners: 'At every corner',
  full: 'Full outlines',
};

/**
 * Export a print sheet (decision 0024): the visible slides N-up on paper at their exact size, with
 * bleed and crop marks, for cards, badges and handouts made with a data merge.
 */
export function SheetDialog(): ReactElement | null {
  const open = useEditor((s) => s.sheetDialog);
  if (!open) return null;
  return <SheetForm />;
}

function SheetForm(): ReactElement {
  const units = useEditor((s) => s.deck.units);
  const size = useEditor((s) => s.deck.slideSize);
  const show = (pt: number) => String(Math.round(fromPt(pt, units) * 1000) / 1000);
  // Letter paper for a deck in inches, A4 otherwise; landscape for a wide slide.
  const [paper, setPaper] = useState<PaperName>(units === 'in' ? 'letter' : 'a4');
  const [landscape, setLandscape] = useState(size.width > size.height);
  const [columns, setColumns] = useState('');
  const [rows, setRows] = useState('');
  const [marginX, setMarginX] = useState(show(18));
  const [marginY, setMarginY] = useState(show(18));
  const [gapX, setGapX] = useState(show(0));
  const [gapY, setGapY] = useState(show(0));
  const [bleed, setBleed] = useState(show(0));
  const [marks, setMarks] = useState<CropMarks>('edges');
  const [markColor, setMarkColor] = useState('#000000');
  const close = () => useEditor.setState({ sheetDialog: false });
  useEscape(close);
  const lengths = [marginX, marginY, gapX, gapY, bleed].map(Number);
  // Columns and rows: empty is Auto (as many as fit), else a whole number of 1 or more.
  const count = (t: string): number | undefined | null => (t.trim() === '' ? undefined : /^\d+$/.test(t.trim()) && Number(t) >= 1 ? Number(t) : null);
  const cols = count(columns);
  const rws = count(rows);
  let sheet: Sheet | null = null;
  let summary: string;
  if (lengths.some((v) => !Number.isFinite(v) || v < 0)) {
    summary = 'The margins, gaps and bleed are lengths of zero or more.';
  } else if (cols === null || rws === null) {
    summary = 'Slides across and down are whole numbers of 1 or more, or empty for as many as fit.';
  } else {
    const [mx, my, gx, gy, b] = lengths.map((v) => toPt(v, units)) as [number, number, number, number, number];
    const candidate = SheetSchema.parse({ paper, landscape, margin: { x: mx, y: my }, gap: { x: gx, y: gy }, bleed: b, marks, markColor, ...(cols ? { columns: cols } : {}), ...(rws ? { rows: rws } : {}) });
    const fit = sheetFit(size, candidate);
    const len = (pt: number) => `${show(pt)} ${units}`;
    try {
      const layout = sheetLayout(size, candidate);
      sheet = candidate;
      summary =
        layout.perPage === 1
          ? 'Each sheet holds one slide at its exact size.'
          : `Each sheet holds ${layout.perPage} slides at their exact size, ${layout.columns} across and ${layout.rows} down.`;
    } catch {
      if (fit.columns >= 1 && fit.rows >= 1 && cols !== undefined && cols > fit.columns) {
        summary = `${cols} slides across need ${len(fit.span(cols, 'x'))}, but the paper has ${len(fit.room.width)} between the side margins (${fit.columns} fit). Use smaller side margins or gaps, or landscape paper.`;
      } else if (fit.columns >= 1 && fit.rows >= 1 && rws !== undefined && rws > fit.rows) {
        summary = `${rws} slides down need ${len(fit.span(rws, 'y'))}, but the paper has ${len(fit.room.height)} between the top and bottom margins (${fit.rows} fit). Use smaller top and bottom margins or gaps.`;
      } else {
        summary = 'One slide with this bleed does not fit on the paper inside the margins. Choose larger paper or smaller margins.';
      }
    }
  }
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog sheet-dialog"
        role="dialog"
        aria-label="Export Print Sheet"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!sheet) return;
          close();
          void exportPdf(undefined, false, false, sheet);
        }}
      >
        <h2>Export Print Sheet</h2>
        <p className="muted">
          The visible slides are printed side by side on each sheet of paper, at their exact size. Crop marks show where
          to cut. Bleed carries each slide's background and pictures a little past its edges, so a slightly crooked cut
          leaves no white sliver.
        </p>
        <div className="field-grid">
          <label className="field">
            <span className="field-label wide">Paper</span>
            <select aria-label="Paper" value={paper} onChange={(e) => setPaper(e.target.value as PaperName)}>
              {(Object.keys(PAPER_SIZES) as PaperName[]).map((p) => (
                <option key={p} value={p}>
                  {PAPER_NAMES[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={landscape} onChange={(e) => setLandscape(e.target.checked)} />
            Landscape
          </label>
          <label className="field">
            <span className="field-label wide">Bleed</span>
            <input aria-label="Bleed" inputMode="decimal" value={bleed} onChange={(e) => setBleed(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
        </div>
        <table className="sheet-spacing">
          <thead>
            <tr>
              <td />
              <th scope="col">Left and right</th>
              <th scope="col">Up and down</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Slides</th>
              <td>
                <span className="field">
                  <input aria-label="Slides across" inputMode="numeric" placeholder="Auto" value={columns} onChange={(e) => setColumns(e.target.value)} />
                  <span className="field-suffix">across</span>
                </span>
              </td>
              <td>
                <span className="field">
                  <input aria-label="Slides down" inputMode="numeric" placeholder="Auto" value={rows} onChange={(e) => setRows(e.target.value)} />
                  <span className="field-suffix">down</span>
                </span>
              </td>
            </tr>
            {(
              [
                ['Margins', 'Left and right margins', marginX, setMarginX, 'Top and bottom margins', marginY, setMarginY],
                ['Gaps', 'Gap between columns', gapX, setGapX, 'Gap between rows', gapY, setGapY],
              ] as const
            ).map(([row, labelX, x, setX, labelY, y, setY]) => (
              <tr key={row}>
                <th scope="row">{row}</th>
                {(
                  [
                    [labelX, x, setX],
                    [labelY, y, setY],
                  ] as const
                ).map(([label, value, set]) => (
                  <td key={label}>
                    <span className="field">
                      <input aria-label={label} inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} />
                      <span className="field-suffix">{units}</span>
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="field-grid">
          <label className="field">
            <span className="field-label wide">Crop marks</span>
            <select aria-label="Crop marks" value={marks} onChange={(e) => setMarks(e.target.value as CropMarks)}>
              {(Object.keys(MARK_NAMES) as CropMarks[]).map((m) => (
                <option key={m} value={m}>
                  {MARK_NAMES[m]}
                </option>
              ))}
            </select>
          </label>
          <div className="field sheet-mark-color">
            <span className="field-label wide">Color</span>
            <ColorPicker label="Crop mark color" literal disabled={marks === 'none'} value={markColor} onChange={setMarkColor} />
          </div>
        </div>
        <p className="muted" data-testid="sheet-summary">{summary}</p>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!sheet}>
            Export…
          </button>
        </div>
      </form>
    </div>
  );
}
