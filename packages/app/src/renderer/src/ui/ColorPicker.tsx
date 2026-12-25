/**
 * The colour picker: the theme's colours (stored by name, so they follow the theme file), a grid
 * of standard colours, the colours already used in the deck, and the system picker for anything
 * else. Optionally "No fill" / "No outline".
 */
import { deckColors, isThemeColor, resolveColor } from '@combodeck/core';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useEditor } from '../editor/store.ts';

/** PowerPoint's standard row, plus greys. */
const STANDARD = [
  '#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0',
  '#000000', '#262626', '#404040', '#595959', '#7f7f7f', '#a6a6a6', '#bfbfbf', '#d9d9d9', '#f2f2f2', '#ffffff',
];
/** How many of the deck's own colours to offer. */
const USED_MAX = 10;

function Swatch({
  color,
  value,
  title,
  selected,
  onPick,
}: {
  color: string;
  value: string;
  title: string;
  selected: boolean;
  onPick: (value: string) => void;
}): ReactElement {
  return (
    <button
      type="button"
      className={selected ? 'swatch selected' : 'swatch'}
      style={{ background: color }}
      title={title}
      aria-label={title}
      data-color={value}
      // Keep the focus (and a text selection being coloured) where it is.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(value)}
    />
  );
}

/** Chromium's EyeDropper (not in the DOM typings yet): picks a colour anywhere on the screen. */
interface EyeDropperApi {
  open(): Promise<{ sRGBHex: string }>;
}
const EyeDropperCtor = (window as unknown as { EyeDropper?: new () => EyeDropperApi }).EyeDropper;
const eyeDropper = EyeDropperCtor ? () => new EyeDropperCtor() : null;

export function ColorPicker({
  label,
  value,
  onChange,
  none,
  disabled = false,
  compact = false,
}: {
  label: string;
  /** A theme colour name, `#rrggbb`, or `none`. */
  value: string;
  onChange: (value: string) => void;
  /** Offer a "none" choice with this text (e.g. "No fill"). */
  none?: string;
  disabled?: boolean;
  /** Just the swatch button (for the ribbon). */
  compact?: boolean;
}): ReactElement {
  const theme = useEditor((s) => s.theme);
  const deck = useEditor((s) => s.deck);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const shown = value === 'none' ? null : resolveColor(theme, value);
  const lower = value.toLowerCase();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);

  // The popover is fixed to the window, so a panel's or the ribbon's overflow cannot clip it. It
  // opens below the button, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !button.current) {
      setPlace({ position: 'fixed', visibility: 'hidden' });
      return;
    }
    const r = button.current.getBoundingClientRect();
    const width = 236;
    const height = popover.current?.offsetHeight ?? 200;
    const below = r.bottom + 4;
    const top = below + height <= window.innerHeight - 4 ? below : Math.max(4, r.top - 4 - height);
    setPlace({ position: 'fixed', top, left: Math.max(4, Math.min(r.left, window.innerWidth - width - 4)), width });
  }, [open]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const used = deckColors(deck)
    .map((u) => u.color)
    .filter((c) => !isThemeColor(c) && !STANDARD.includes(c.toLowerCase()))
    .slice(0, USED_MAX);
  const title = `${label}: ${value}${isThemeColor(value) && shown ? ` (${shown})` : ''}`;

  return (
    <div className={compact ? 'color-picker compact' : 'color-picker'} ref={root}>
      <button
        ref={button}
        type="button"
        className="color-button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span className={shown ? 'color-chip' : 'color-chip none'} style={shown ? { background: shown } : {}} />
        {!compact && <code className="color-value">{value}</code>}
        <span className="color-caret" aria-hidden>
          ▾
        </span>
      </button>
      {open && (
        <div ref={popover} className="color-popover" role="dialog" aria-label={label} style={{ width: 236, ...place }}>
          <div className="color-heading">Theme colors</div>
          <div className="color-grid">
            {Object.entries(theme.colors).map(([name, hex]) => (
              <Swatch key={name} color={hex} value={name} title={`${name} (${hex})`} selected={value === name} onPick={pick} />
            ))}
          </div>
          <div className="color-heading">Standard colors</div>
          <div className="color-grid">
            {STANDARD.map((c) => (
              <Swatch key={c} color={c} value={c} title={c} selected={lower === c} onPick={pick} />
            ))}
          </div>
          {used.length > 0 && (
            <>
              <div className="color-heading">Used in this deck</div>
              <div className="color-grid">
                {used.map((c) => (
                  <Swatch key={c} color={c} value={c} title={c} selected={lower === c.toLowerCase()} onPick={pick} />
                ))}
              </div>
            </>
          )}
          <div className="color-actions">
            {none && (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick('none')}>
                {none}
              </button>
            )}
            {eyeDropper && (
              <button
                type="button"
                className="color-eyedropper"
                title="Pick a colour from the screen"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  void eyeDropper()
                    .open()
                    .then((r) => onChange(r.sRGBHex.toLowerCase()))
                    .catch(() => undefined); // Escape cancels.
                }}
              >
                Eyedropper
              </button>
            )}
            <label className="color-more">
              More colors…
              <input type="color" value={shown?.slice(0, 7) ?? '#000000'} onChange={(e) => onChange(e.target.value)} />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
