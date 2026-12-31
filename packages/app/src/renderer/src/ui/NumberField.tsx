/** The number field the Format panel, the Spacing menu and the Size group share. */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { PresetMenu, StepArrows, stepped } from './Stepper.tsx';

/** A number as typed: at most `digits` decimals, no trailing zeros. */
export function format(value: number, digits = 4): string {
  return String(Number(value.toFixed(digits)));
}

/** A number field that commits on Enter or blur and reverts on Escape or bad input. */
export function NumberField({
  label,
  value,
  suffix,
  min,
  step,
  presets,
  icon,
  title,
  digits = 4,
  disabled = false,
  className,
  onCommit,
}: {
  label: string;
  value: number;
  suffix?: ReactNode;
  min?: number;
  /** When given, up/down arrows (and the arrow keys) move the value by this much (M24). */
  step?: number;
  /** When given, a ▾ list of common values beside the box. */
  presets?: { label: string; values: readonly number[] };
  /** Shown in place of the label's text (which stays the field's name for screen readers and the tooltip). */
  icon?: ReactNode;
  /** The tooltip; the label by default. */
  title?: string;
  /** Decimals shown (4 by default). */
  digits?: number;
  /** Greyed out and empty, as when nothing is selected. */
  disabled?: boolean;
  className?: string;
  onCommit: (value: number) => void;
}): ReactElement {
  const show = (v: number) => format(v, digits);
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value, digits]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && (min === undefined || v >= min) && show(v) !== show(value)) onCommit(v);
    else setText(show(value));
  };
  const stepBy = (d: 1 | -1) => {
    if (step === undefined || disabled) return;
    const v = stepped(value, step, d, min ?? -Infinity);
    if (show(v) !== show(value)) onCommit(v);
  };
  const input = (
    <input
      value={disabled ? '' : text}
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setText(show(value));
        if (step !== undefined && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          stepBy(e.key === 'ArrowUp' ? 1 : -1);
        }
      }}
    />
  );
  return (
    <label className={['field', className ?? ''].join(' ').trim()} title={title ?? (icon ? label : undefined)}>
      <span className={icon ? 'field-label field-icon' : label.length > 2 ? 'field-label wide' : 'field-label'}>{icon ?? label}</span>
      {(step === undefined && presets === undefined) || disabled ? (
        input
      ) : (
        <span className="field-spin">
          {input}
          {step !== undefined && <StepArrows label={label.toLowerCase()} onStep={stepBy} />}
          {presets && <PresetMenu label={presets.label} values={presets.values} current={value} suffix={typeof suffix === 'string' ? suffix : ''} onPick={(v) => v !== value && onCommit(v)} />}
        </span>
      )}
      {suffix !== undefined && <span className="field-suffix">{suffix}</span>}
    </label>
  );
}
