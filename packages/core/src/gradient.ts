/**
 * Gradient fills (decision 0027): where a gradient runs in an object's box, for SVG (shapes) and CSS
 * (text boxes), with theme colours resolved. Pure: no DOM.
 */
import type { Gradient } from './schema.ts';
import { resolveColor, type Theme } from './theme.ts';

export interface GradientBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees clockwise about the box centre (the gradient turns with the object). */
  rotation?: number;
}

/** A gradient laid out in slide points: SVG attributes for `<linearGradient>` / `<radialGradient>`. */
export interface ResolvedGradient {
  kind: 'linear' | 'radial';
  /** Linear: the gradient line, from the 0 stop to the 1 stop. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Radial: centre and radius (across); `gradientTransform` stretches it to the box's shape. */
  cx: number;
  cy: number;
  r: number;
  /** `gradientTransform`, or undefined. */
  transform: string | undefined;
  stops: { offset: number; color: string; opacity: number }[];
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** The stops in order, colours resolved. */
function stops(g: Gradient, theme: Theme): ResolvedGradient['stops'] {
  return [...g.stops].sort((a, b) => a.offset - b.offset).map((s) => ({ offset: s.offset, color: resolveColor(theme, s.color), opacity: s.opacity ?? 1 }));
}

/**
 * Where a gradient runs in `box`. Linear: across the box at `angle`, reaching its corners (as CSS
 * does). Radial: from `center` (fractions of the box, default the middle) out to `radius` (a
 * fraction of the width across and of the height down, default 0.5), so it follows the box's shape.
 */
export function resolveGradient(g: Gradient, box: GradientBox, theme: Theme): ResolvedGradient {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rotate = box.rotation ? `rotate(${fmt(box.rotation)} ${fmt(cx)} ${fmt(cy)})` : undefined;
  const base = { x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, stops: stops(g, theme) };
  if (g.kind === 'radial') {
    const c = g.center ?? { x: 0.5, y: 0.5 };
    const px = box.x + c.x * box.width;
    const py = box.y + c.y * box.height;
    const radius = g.radius ?? 0.5;
    const w = Math.max(box.width, 1e-6);
    const k = box.height / w;
    const squash = `translate(${fmt(px)} ${fmt(py)}) scale(1 ${fmt(k)}) translate(${fmt(-px)} ${fmt(-py)})`;
    return { ...base, kind: 'radial', cx: px, cy: py, r: radius * w, transform: rotate ? `${rotate} ${squash}` : squash };
  }
  const t = (g.angle * Math.PI) / 180;
  const dx = Math.cos(t);
  const dy = Math.sin(t);
  const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
  return { ...base, kind: 'linear', x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half, transform: rotate };
}

function rgba(hex: string, opacity: number): string {
  if (opacity >= 1) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
}

/** The gradient as a CSS background image (for boxes drawn in HTML: text boxes). */
export function gradientCss(g: Gradient, theme: Theme): string {
  const list = stops(g, theme)
    .map((s) => `${rgba(s.color, s.opacity)} ${fmt(s.offset * 100)}%`)
    .join(', ');
  if (g.kind === 'radial') {
    const c = g.center ?? { x: 0.5, y: 0.5 };
    const r = (g.radius ?? 0.5) * 100;
    return `radial-gradient(${fmt(r)}% ${fmt(r)}% at ${fmt(c.x * 100)}% ${fmt(c.y * 100)}%, ${list})`;
  }
  // CSS measures angles clockwise from "to top"; ours from "to the right".
  return `linear-gradient(${fmt(g.angle + 90)}deg, ${list})`;
}

/** A gradient's middle colour, for checks that need one colour (contrast). */
export function gradientMiddle(g: Gradient): string {
  const sorted = [...g.stops].sort((a, b) => Math.abs(a.offset - 0.5) - Math.abs(b.offset - 0.5));
  return sorted[0]!.color;
}
