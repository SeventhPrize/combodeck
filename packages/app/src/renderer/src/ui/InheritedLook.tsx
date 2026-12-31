/**
 * How an inherited object shows on a slide (decision 0021): shown or hidden, and its look there
 * (the same, dimmed, alerted or bolded). The Layers panel lists the parent's objects with these
 * controls (panel review: they left the Slide panel).
 */
import { canHoldText, plainText, textFields, type Slide, type SlideObject } from '@combodeck/core';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useDropdownStyle } from './dropdown.ts';
import { dispatch } from '../editor/store.ts';

let lookEdits = 0;
const editKey = () => `look-${++lookEdits}`;

export function objectLabel(o: SlideObject): string {
  const text = canHoldText(o) ? plainText(textFields(o)?.content ?? { type: 'doc' }).trim().split('\n')[0] : '';
  const what = o.name ?? (o.type === 'text' && o.placeholder ? o.placeholder : text ? text : o.id);
  return what.length > 32 ? `${what.slice(0, 31)}…` : what;
}

export type Look = 'same' | 'dim' | 'alert' | 'bold' | 'custom';
const LOOKS = ['same', 'dim', 'alert', 'bold'] as const;
const LOOK_LABELS: Record<Look, string> = { same: 'Same look', dim: 'Dimmed', alert: 'Alerted', bold: 'Bolded', custom: 'Changed in the file' };

/** The restyle that gives `o` a look, or null when the look does not apply to it (bold needs text). */
function lookProps(o: SlideObject, look: Exclude<Look, 'custom'>): Record<string, unknown> | null {
  switch (look) {
    case 'same':
      return {};
    case 'dim':
      return { opacity: 0.3 };
    case 'alert':
      return { alert: true };
    case 'bold':
      if (o.type === 'text') return { style: { bold: true } };
      return 'text' in o && o.text && typeof o.text === 'object' ? { text: { style: { bold: true } } } : null;
  }
}

/** Which look a slide's restyle of an object amounts to; "custom" for anything else. */
export function lookOf(o: SlideObject, r: Record<string, unknown> | undefined): Look {
  if (!r) return 'same';
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (Object.keys(r).length === 1 && typeof r['opacity'] === 'number' && r['opacity'] < 1) return 'dim';
  for (const l of ['alert', 'bold'] as const) if (same(r, lookProps(o, l))) return l;
  return 'custom';
}

/**
 * How an inherited object looks on this build step (decision 0021): as the parent shows it, dimmed,
 * alerted or bolded. A small ⋯ menu beside the object's checkbox; the object's name previews the look.
 */
export function InheritedLook({ slide, object: o, disabled = false }: { slide: Slide; object: SlideObject; disabled?: boolean }): ReactElement {
  const look = lookOf(o, slide.restyle?.[o.id]);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const popStyle = useDropdownStyle(root, open);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const choose = (l: Exclude<Look, 'custom'>) => {
    setOpen(false);
    const props = lookProps(o, l);
    if (l === look || props === null) return;
    // The looks replace each other: the old change goes first (one undo step).
    const key = editKey();
    dispatch('slide.restyle', { slide: slide.id, ids: [o.id], props: null }, { coalesceKey: key });
    if (Object.keys(props).length) dispatch('slide.restyle', { slide: slide.id, ids: [o.id], props }, { coalesceKey: key });
  };
  const name = objectLabel(o);
  return (
    <span className="inherited-look" ref={root}>
      <button
        type="button"
        className={look === 'same' ? 'look-button' : 'look-button changed'}
        aria-label={`Look of ${name} on this slide`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${LOOK_LABELS[look]}. Click to choose how ${name} looks on this slide.`}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        ⋯
      </button>
      {open && (
        <ul className="look-menu" role="menu" aria-label={`Look of ${name}`} style={popStyle}>
          {LOOKS.map((l) => {
            const usable = lookProps(o, l) !== null;
            return (
              <li
                key={l}
                role="menuitemradio"
                aria-checked={l === look}
                aria-disabled={!usable}
                title={usable ? undefined : 'Bolded applies to objects with text.'}
                onClick={() => usable && choose(l)}
              >
                <span className="look-check" aria-hidden>
                  {l === look ? '✓' : ''}
                </span>
                {LOOK_LABELS[l]}
              </li>
            );
          })}
          {look === 'custom' && (
            <li role="menuitemradio" aria-checked aria-disabled>
              <span className="look-check" aria-hidden>
                ✓
              </span>
              {LOOK_LABELS.custom}
            </li>
          )}
        </ul>
      )}
    </span>
  );
}

