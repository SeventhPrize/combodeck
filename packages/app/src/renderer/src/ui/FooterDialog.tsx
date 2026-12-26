/**
 * Header and Footer (decision 0035): the deck's footer text, section name and slide number, set
 * once and drawn on every slide, with whether hidden slides take numbers and whether this slide
 * shows it.
 */
import type { Footer } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

export function FooterDialog(): ReactElement | null {
  const open = useEditor((s) => s.footerDialog);
  if (!open) return null;
  return <FooterForm />;
}

function FooterForm(): ReactElement {
  const footer = useEditor((s) => s.deck.footer) ?? {};
  const slideId = useEditor((s) => s.currentSlideId);
  const hereOff = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId)?.footer === false);
  const [header, setHeader] = useState(footer.header ?? '');
  const [text, setText] = useState(footer.text ?? '');
  const [section, setSection] = useState(footer.section ?? false);
  const [number, setNumber] = useState<NonNullable<Footer['number']> | 'none'>(footer.number ?? 'none');
  const [countHidden, setCountHidden] = useState(footer.countHidden ?? false);
  const [skipFirst, setSkipFirst] = useState(footer.skipFirst ?? false);
  const [here, setHere] = useState(!hereOff);
  const close = () => useEditor.setState({ footerDialog: false });
  useEscape(close);
  const apply = () => {
    const next: Footer = {
      ...(header.trim() ? { header: header.trim() } : {}),
      ...(text.trim() ? { text: text.trim() } : {}),
      ...(section ? { section } : {}),
      ...(number !== 'none' ? { number } : {}),
      ...(skipFirst ? { skipFirst } : {}),
      ...(countHidden ? { countHidden } : {}),
    };
    const key = `footer-${Date.now()}`;
    dispatch('deck.setFooter', { footer: next }, { label: 'Header and footer', coalesceKey: key });
    if (slideId && here === hereOff) dispatch('slide.setFooter', { ids: [slideId], show: here }, { label: 'Header and footer', coalesceKey: key });
  };
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog footer-dialog"
        role="dialog"
        aria-label="Header and Footer"
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
          close();
        }}
      >
        <h2>Header and Footer</h2>
        <p className="muted">
          These show on every slide, in the theme's body font. Text may include {'{section}'}, {'{title}'}, {'{slideNumber}'} and{' '}
          {'{slideCount}'}.
        </p>
        <div className="footer-fields">
          <label className="field">
            <span className="field-label wide">Footer text</span>
            <input aria-label="Footer text" autoFocus placeholder="Bottom left, e.g. a talk's venue and date" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label wide">Slide number</span>
            <select aria-label="Slide number" value={number} onChange={(e) => setNumber(e.target.value as typeof number)}>
              <option value="none">None</option>
              <option value="number">3 (bottom right)</option>
              <option value="numberOfCount">3 / 12 (bottom right)</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label wide">Header text</span>
            <input aria-label="Header text" placeholder="Top right (optional)" value={header} onChange={(e) => setHeader(e.target.value)} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={section} onChange={(e) => setSection(e.target.checked)} /> Show the section name (bottom center)
        </label>
        <label className="check">
          <input type="checkbox" checked={countHidden} onChange={(e) => setCountHidden(e.target.checked)} /> Count hidden slides, so hiding a slide keeps the other
          slides' numbers (masters are never counted)
        </label>
        <label className="check">
          <input type="checkbox" checked={skipFirst} onChange={(e) => setSkipFirst(e.target.checked)} /> Leave the footer off the first slide (a title slide)
        </label>
        <label className="check">
          <input type="checkbox" checked={here} disabled={!slideId} onChange={(e) => setHere(e.target.checked)} /> Show the footer on this slide
        </label>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit">Apply</button>
        </div>
      </form>
    </div>
  );
}
