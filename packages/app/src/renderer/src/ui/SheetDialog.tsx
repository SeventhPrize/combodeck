import { PAPER_SIZES, SheetSchema, fromPt, sheetLayout, toPt, type PaperName, type Sheet } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { exportPdf, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

const PAPER_NAMES: Record<PaperName, string> = { a4: 'A4', a3: 'A3', letter: 'US Letter', legal: 'US Legal', tabloid: 'Tabloid' };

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
  const [paper, setPaper] = useState<PaperName>('a4');
  const [landscape, setLandscape] = useState(false);
  const [marginX, setMarginX] = useState(show(36));
  const [marginY, setMarginY] = useState(show(36));
  const [gapX, setGapX] = useState(show(0));
  const [gapY, setGapY] = useState(show(0));
  const [bleed, setBleed] = useState(show(0));
  const [marks, setMarks] = useState(true);
  const close = () => useEditor.setState({ sheetDialog: false });
  useEscape(close);
  const lengths = [marginX, marginY, gapX, gapY, bleed].map(Number);
  let sheet: Sheet | null = null;
  let summary: string;
  if (lengths.some((v) => !Number.isFinite(v) || v < 0)) {
    summary = 'The margins, gaps and bleed are lengths of zero or more.';
  } else {
    const [mx, my, gx, gy, b] = lengths.map((v) => toPt(v, units)) as [number, number, number, number, number];
    const candidate = SheetSchema.parse({ paper, landscape, margin: { x: mx, y: my }, gap: { x: gx, y: gy }, bleed: b, marks });
    try {
      const layout = sheetLayout(size, candidate);
      sheet = candidate;
      summary =
        layout.perPage === 1
          ? 'Each sheet holds one slide at its exact size.'
          : `Each sheet holds ${layout.perPage} slides at their exact size, ${layout.columns} across and ${layout.rows} down.`;
    } catch {
      summary = 'One slide with this bleed does not fit on the paper inside the margins. Choose larger paper or smaller margins.';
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
          The visible slides are printed side by side on each sheet of paper, at their exact size. The bleed extends each
          slide's drawing past its edges, so a slightly crooked cut leaves no white border. The crop marks show where to cut.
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
            <span className="field-label wide">Bleed</span>
            <input aria-label="Bleed" inputMode="decimal" value={bleed} onChange={(e) => setBleed(e.target.value)} />
            <span className="field-suffix">{units}</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />
            Crop marks
          </label>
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
