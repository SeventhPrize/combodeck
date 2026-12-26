/**
 * Number entry helpers (M24): stacked up/down arrows for a number field, and the ribbon's
 * font-size box, which is a real dropdown of preset sizes beside a box you can type in.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useDropdownStyle } from './dropdown.ts';

/** Two small stacked buttons that step a number up or down. */
export function StepArrows({
  label,
  disabled,
  onStep,
}: {
  /** What the arrows change, for their tooltips ("font size"). */
  label: string;
  disabled?: boolean | undefined;
  onStep: (direction: 1 | -1) => void;
}): ReactElement {
  return (
    <span className="step-arrows">
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        title={`Increase the ${label}.`}
        aria-label={`Increase the ${label}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onStep(1)}
      >
        ▲
      </button>
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        title={`Decrease the ${label}.`}
        aria-label={`Decrease the ${label}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onStep(-1)}
      >
        ▼
      </button>
    </span>
  );
}

/** `value` moved by `step` in `direction`, snapped to the step grid and kept at or above `min`. */
export function stepped(value: number, step: number, direction: 1 | -1, min = 0): number {
  const snapped = direction > 0 ? Math.floor(value / step + 1e-9) + 1 : Math.ceil(value / step - 1e-9) - 1;
  return Math.max(min, Number((snapped * step).toFixed(6)));
}

/**
 * A font-size box: type a size, pick one from the dropdown, or step it with the arrows
 * (1 pt at a time). Commits on Enter, blur or a pick; Escape restores the shown size.
 */
export function SizeCombo({
  value,
  sizes,
  disabled,
  onCommit,
  label = 'Font size',
  fromEmpty = false,
}: {
  /** The current size, or null when nothing is selected. */
  value: number | null;
  sizes: readonly number[];
  disabled?: boolean | undefined;
  onCommit: (size: number) => void;
  /** What the size is of, for screen readers and tooltips. */
  label?: string;
  /** A size may be typed while there is none yet (an outline weight on shapes without outlines). */
  fromEmpty?: boolean;
}): ReactElement {
  const shown = value === null ? '' : String(Number(value.toFixed(1)));
  const [text, setText] = useState(shown);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(root, open);
  useEffect(() => setText(shown), [shown]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const commit = (raw: string) => {
    const v = Number(raw);
    if ((value !== null || fromEmpty) && raw.trim() !== '' && Number.isFinite(v) && v > 0 && v <= 1000) {
      if (String(v) !== shown) onCommit(v);
      else setText(shown);
    } else setText(shown);
  };
  const step = (d: 1 | -1) => value !== null && onCommit(stepped(value, 1, d, 1));
  return (
    <div className="size-combo" ref={root}>
      <input
        aria-label={label}
        className="rb-size"
        disabled={disabled}
        value={text}
        inputMode="decimal"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => commit(text)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(text);
          else if (e.key === 'Escape') {
            setText(shown);
            setOpen(false);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            step(e.key === 'ArrowUp' ? 1 : -1);
          }
        }}
      />
      <StepArrows label={label.toLowerCase()} disabled={disabled} onStep={step} />
      <button
        type="button"
        className="size-combo-open"
        disabled={disabled}
        aria-label={`${label} list`}
        aria-expanded={open}
        title={`Choose a ${label.toLowerCase()} from the list.`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        ▾
      </button>
      {open && (
        <ul className="size-combo-list" role="listbox" aria-label={`${label} list`} style={popStyle}>
          {sizes.map((n) => (
            <li
              key={n}
              role="option"
              aria-selected={String(n) === shown}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                if (String(n) !== shown) onCommit(n);
              }}
            >
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A small ▾ button that drops down a list of preset values for a number field, such as the
 * common rotation angles. Picking one commits it.
 */
export function PresetMenu({
  label,
  values,
  current,
  suffix = '',
  onPick,
}: {
  /** What the values are, for the button's name ("Common angles"). */
  label: string;
  values: readonly number[];
  current: number;
  suffix?: string;
  onPick: (value: number) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const popStyle = useDropdownStyle(root, open);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <span className="preset-menu" ref={root}>
      <button
        type="button"
        className="size-combo-open"
        aria-label={label}
        aria-expanded={open}
        title={`Choose from the ${label.toLowerCase()}.`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.preventDefault(); // the field is a <label>: keep the click off its input
          setOpen((o) => !o);
        }}
      >
        ▾
      </button>
      {open && (
        <ul className="size-combo-list" role="listbox" aria-label={label} style={popStyle}>
          {values.map((n) => (
            <li
              key={n}
              role="option"
              aria-selected={n === current}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                setOpen(false);
                onPick(n);
              }}
            >
              {n}
              {suffix}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
