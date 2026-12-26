/**
 * Export PDF… and Export Images… (decision 0034): one dialog each, in place of the separate
 * handout, notes and PNG exports.
 */
import { slideSections, visibleSlides } from '@combodeck/core';
import { useState, type ReactElement, type ReactNode } from 'react';
import { exportImages, exportPdf, setPngDpi, useEditor, type ImageExport } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

export function ExportDialogs(): ReactElement | null {
  const which = useEditor((s) => s.exportDialog);
  if (which === 'pdf') return <PdfForm />;
  if (which === 'images') return <ImagesForm />;
  return null;
}

const close = () => useEditor.setState({ exportDialog: null });

/** The backdrop and form every export dialog shares: Escape or a click outside cancels. */
function ExportForm({ label, onSubmit, children, canSubmit = true }: { label: string; onSubmit: () => void; children: ReactNode; canSubmit?: boolean }): ReactElement {
  useEscape(close);
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog export-dialog"
        role="dialog"
        aria-label={label}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          close();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSubmit) return;
          close();
          onSubmit();
        }}
      >
        <h2>{label}</h2>
        {children}
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!canSubmit} autoFocus>
            Export…
          </button>
        </div>
      </form>
    </div>
  );
}

/** A set of radio buttons with a heading. */
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string, boolean?])[]; onChange: (v: T) => void }): ReactElement {
  return (
    <fieldset className="export-choice">
      <legend>{label}</legend>
      {options.map(([v, text, disabled]) => (
        <label key={v} className="check">
          <input type="radio" name={label} value={v} checked={value === v} disabled={disabled === true} onChange={() => onChange(v)} />
          {text}
        </label>
      ))}
    </fieldset>
  );
}

function PdfForm(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const current = useEditor((s) => s.currentSlideId);
  const [which, setWhich] = useState<'all' | 'slide' | 'section'>('all');
  const [notes, setNotes] = useState(false);
  const [steps, setSteps] = useState(true);
  const sections = slideSections(deck);
  const section = current !== null ? sections.of.get(current) : undefined;
  const sectionSlides = section === undefined ? [] : deck.slides.filter((s) => sections.of.get(s.id) === section).map((s) => s.id);
  const hasChildren = deck.slides.some((s) => s.parent !== undefined && !s.hidden && deck.slides.find((p) => p.id === s.parent && !p.hidden));
  const only = which === 'slide' ? (current ? [current] : []) : which === 'section' ? sectionSlides : undefined;
  return (
    <ExportForm label="Export PDF" canSubmit={only === undefined || only.length > 0} onSubmit={() => void exportPdf(undefined, !steps, notes, undefined, only)}>
      <Choice
        label="Slides"
        value={which}
        onChange={setWhich}
        options={[
          ['all', 'Every visible slide'],
          ['slide', 'This slide'],
          ['section', section === undefined ? 'This section (this slide is in no section)' : `This section: ${sections.titles[section]}`, section === undefined],
        ]}
      />
      <label className="check">
        <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Export speaker notes (each slide with its notes below it)
      </label>
      <label className="check" title={hasChildren ? undefined : 'This deck has no child slides.'}>
        <input type="checkbox" checked={steps} onChange={(e) => setSteps(e.target.checked)} /> Export child slides as separate pages
      </label>
      {!steps && <p className="muted export-note">Each slide and its child slides become one page: the last child slide, which shows everything.</p>}
    </ExportForm>
  );
}

const DPIS = [72, 96, 150, 192, 300, 600];

function ImagesForm(): ReactElement {
  const selected = useEditor((s) => s.selection.length);
  const size = useEditor((s) => s.deck.slideSize);
  const count = useEditor((s) => visibleSlides(s.deck).length);
  const dpi = useEditor((s) => s.pngDpi);
  const [what, setWhat] = useState<ImageExport['what']>(selected > 0 ? 'selection' : 'slide');
  const [crop, setCrop] = useState(true);
  const [format, setFormat] = useState<ImageExport['format']>('png');
  const [quality, setQuality] = useState(90);
  const fromSelection = what === 'selection' || what === 'objects';
  const px = (pt: number) => Math.round((pt * dpi) / 72);
  return (
    <ExportForm label="Export Images" onSubmit={() => void exportImages({ what, crop: fromSelection && crop, format, quality, dpi })}>
      <Choice
        label="What to export"
        value={what}
        onChange={setWhat}
        options={[
          ['slide', 'This slide'],
          ['all', `Every visible slide, one image each (${count})`],
          ['selection', 'The selected objects, as one image', selected === 0],
          ['objects', selected > 1 ? `Each selected object as its own image (${selected})` : 'Each selected object as its own image', selected === 0],
        ]}
      />
      {fromSelection && (
        <Choice
          label="Image size"
          value={crop ? 'crop' : 'slide'}
          onChange={(v) => setCrop(v === 'crop')}
          options={[
            ['crop', 'Just the objects (cropped to their edges)'],
            ['slide', 'The whole slide, with only these objects on it'],
          ]}
        />
      )}
      <Choice
        label="Format"
        value={format}
        onChange={setFormat}
        options={[
          ['png', 'PNG (sharp edges, no loss of detail)'],
          ['jpeg', 'JPG (smaller files, best for photos)'],
        ]}
      />
      <div className="field-grid">
        {format === 'jpeg' && (
          <label className="field">
            <span className="field-label wide">JPG quality</span>
            <input aria-label="JPG quality" type="range" min={50} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
            <span className="field-suffix">{quality}</span>
          </label>
        )}
        <label className="field">
          <span className="field-label wide">Resolution</span>
          <select aria-label="Resolution" value={dpi} onChange={(e) => setPngDpi(Number(e.target.value))}>
            {DPIS.map((d) => (
              <option key={d} value={d}>
                {d} dpi
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted export-note">
        A whole slide is {px(size.width)} × {px(size.height)} pixels at {dpi} dpi.
      </p>
    </ExportForm>
  );
}
