/**
 * The colour picker, the one used everywhere (M24): the theme's colours (stored by name, so they
 * follow the theme file), a grid of standard colours, the colours picked recently, the colours
 * already used in the deck, an eyedropper, and the system picker for anything else. Optionally
 * "No fill" / "No outline", and an Opacity row for the paint it colors (fill or outline opacity).
 */
import { deckColors, isThemeColor, resolveColor, type Theme } from '@combodeck/core';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { create } from 'zustand';
import { useEditor } from '../editor/store.ts';
import { Icon } from './icons.tsx';

/** PowerPoint's standard row, plus greys. */
const STANDARD = [
  '#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0',
  '#000000', '#262626', '#404040', '#595959', '#7f7f7f', '#a6a6a6', '#bfbfbf', '#d9d9d9', '#f2f2f2', '#ffffff',
];
/** How many of the deck's own colours to offer. */
const USED_MAX = 10;
/** How many recently picked colours to remember (across decks, in localStorage). */
const RECENT_MAX = 10;
const RECENT_KEY = 'combodeck.recentColors';

const useRecent = create<{ colors: string[] }>(() => {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(RECENT_KEY) ?? '[]');
    return { colors: Array.isArray(saved) ? saved.filter((c): c is string => typeof c === 'string').slice(0, RECENT_MAX) : [] };
  } catch {
    return { colors: [] };
  }
});

/** Remember a picked colour (literal or theme name) at the front of the recent list. */
function remember(color: string): void {
  if (color === 'none') return;
  const colors = [color, ...useRecent.getState().colors.filter((c) => c.toLowerCase() !== color.toLowerCase())].slice(0, RECENT_MAX);
  useRecent.setState({ colors });
  try {
    globalThis.localStorage?.setItem(RECENT_KEY, JSON.stringify(colors));
  } catch {
    // A full or missing localStorage only loses the list.
  }
}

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
  theme: themeOverride,
  literal = false,
  opacity,
  onOpacity,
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
  /** The theme whose colours to offer, when not the deck's (the theme dialog's draft). */
  theme?: Theme | undefined;
  /** Pick literal `#rrggbb` only: theme swatches give their hex (for defining a theme colour). */
  literal?: boolean;
  /** The paint's opacity, 0–1, shown in an Opacity row when `onOpacity` is given. */
  opacity?: number | undefined;
  /** Set the paint's opacity; calls with the same `key` (one slider drag) are one undo step. */
  onOpacity?: ((opacity: number, key: string) => void) | undefined;
}): ReactElement {
  const deckTheme = useEditor((s) => s.theme);
  const theme = themeOverride ?? deckTheme;
  const recentAll = useRecent((s) => s.colors);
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

  const change = (v: string) => {
    remember(v);
    onChange(v);
  };
  const pick = (v: string) => {
    change(v);
    setOpen(false);
  };
  const recent = recentAll.filter((c) => (literal ? !isThemeColor(c) : !isThemeColor(c) || c in theme.colors));
  // Walks the whole deck, so only while the menu is open (v1 review: every color button did it on
  // every change, which a long deck felt while dragging).
  const used = open
    ? deckColors(deck)
        .map((u) => u.color)
        .filter((c) => !isThemeColor(c) && !STANDARD.includes(c.toLowerCase()))
        .slice(0, USED_MAX)
    : [];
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
        <span className={shown ? 'color-chip' : 'color-chip none'} style={shown ? { background: faded(shown, opacity) } : {}} />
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
              <Swatch key={name} color={hex} value={literal ? hex : name} title={`${name} (${hex})`} selected={literal ? lower === hex.toLowerCase() : value === name} onPick={pick} />
            ))}
          </div>
          <div className="color-heading">Standard colors</div>
          <div className="color-grid">
            {STANDARD.map((c) => (
              <Swatch key={c} color={c} value={c} title={c} selected={lower === c} onPick={pick} />
            ))}
          </div>
          {recent.length > 0 && (
            <>
              <div className="color-heading">Recent colors</div>
              <div className="color-grid" data-testid="recent-colors">
                {recent.map((c) => (
                  <Swatch
                    key={c}
                    color={resolveColor(theme, c)}
                    value={c}
                    title={isThemeColor(c) ? `${c} (${resolveColor(theme, c)})` : c}
                    selected={lower === c.toLowerCase()}
                    onPick={pick}
                  />
                ))}
              </div>
            </>
          )}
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
                aria-label="Eyedropper"
                title="Eyedropper: pick a color from anywhere on the screen."
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  void eyeDropper()
                    .open()
                    .then((r) => change(r.sRGBHex.toLowerCase()))
                    .catch(() => undefined); // Escape cancels.
                }}
              >
                <Icon name="eyedropper" />
              </button>
            )}
            <label className="color-more">
              More colors
              <input type="color" value={shown?.slice(0, 7) ?? '#000000'} onChange={(e) => onChange(e.target.value)} onBlur={(e) => remember(e.target.value)} />
            </label>
          </div>
          {onOpacity && <OpacityRow opacity={opacity ?? 1} onOpacity={onOpacity} label={label} />}
        </div>
      )}
    </div>
  );
}

/** A CSS colour at an opacity, for the picker's chip. */
function faded(color: string, opacity: number | undefined): string {
  return opacity === undefined || opacity >= 1 ? color : `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)`;
}

let opacityKeys = 0;

/**
 * An Opacity row: a slider (one undo step per drag) and a percent field. In a picker, and as a
 * row of its own in the Format panel's Fill and Outline sections (`className` "panel-opacity").
 */
export function OpacityRow({ opacity, onOpacity, label, className }: { opacity: number; onOpacity: (opacity: number, key: string) => void; label: string; className?: string }): ReactElement {
  const pct = Math.round(opacity * 100);
  const [text, setText] = useState(String(pct));
  const drag = useRef(`opacity-${++opacityKeys}`);
  useEffect(() => setText(String(pct)), [pct]);
  const commit = () => {
    const v = Number(text);
    if (Number.isFinite(v)) onOpacity(Math.min(100, Math.max(0, v)) / 100, `opacity-${++opacityKeys}`);
    else setText(String(pct));
  };
  return (
    <div className={className ? `color-opacity ${className}` : 'color-opacity'}>
      <span className="color-heading">Opacity</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        aria-label={`${label} opacity`}
        onPointerDown={() => (drag.current = `opacity-${++opacityKeys}`)}
        onChange={(e) => onOpacity(Number(e.target.value) / 100, drag.current)}
      />
      <input
        className="color-opacity-value"
        aria-label={`${label} opacity (percent)`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      <span className="muted">%</span>
    </div>
  );
}
