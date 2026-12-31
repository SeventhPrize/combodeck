// The Chalkboard theme (decision 0042): a valid theme file, readable on its board, and its accents
// stay apart with colour-vision deficiencies (simulated as in Machado, Oliveira and Fernandes 2009).
import { describe, expect, test } from 'vitest';
import { CHALKBOARD_THEME, DEFAULT_THEME, INCLUDED_THEMES, resolveTheme, ThemeSchema } from './theme.ts';

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const enc = (c: number) => {
  c = Math.min(1, Math.max(0, c));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
};
const luminance = (h: string) => {
  const [r, g, b] = rgb(h).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
type M3 = [number, number, number][];
const VISION: Record<string, M3> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
/** CIELAB of the colour as seen with the given vision. */
function seen(h: string, m: M3): [number, number, number] {
  const l = rgb(h).map(lin);
  const [r, g, b] = m.map((row) => lin(enc(row[0] * l[0]! + row[1] * l[1]! + row[2] * l[2]!))) as [number, number, number];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
/** The smallest colour difference between any two accents, over every kind of vision. */
function closestPair(accents: string[]): number {
  let min = Infinity;
  for (const m of Object.values(VISION)) {
    const labs = accents.map((a) => seen(a, m));
    for (let i = 0; i < labs.length; i++)
      for (let j = i + 1; j < labs.length; j++) min = Math.min(min, Math.hypot(...labs[i]!.map((v, k) => v - labs[j]![k]!)));
  }
  return min;
}
const accentsOf = (colors: Record<string, string>) => [1, 2, 3, 4, 5, 6].map((n) => colors[`accent${n}`]!);

describe('Chalkboard theme', () => {
  const theme = resolveTheme(CHALKBOARD_THEME);
  const board = theme.colors['background']!;

  test('is a valid theme file, offered after the built-in theme', () => {
    expect(ThemeSchema.safeParse(CHALKBOARD_THEME).success).toBe(true);
    expect(INCLUDED_THEMES.map((t) => t.name)).toEqual(['ComboDeck', 'Chalkboard']);
    expect(INCLUDED_THEMES[0]!.file).toBeNull();
    expect(theme.name).toBe('Chalkboard');
    expect(board).toBe('#2a2d2f');
  });

  test('text, muted text and every accent are readable on the board', () => {
    expect(contrast(theme.colors['text']!, board)).toBeGreaterThan(12);
    expect(contrast(theme.colors['muted']!, board)).toBeGreaterThanOrEqual(4.5);
    for (const a of accentsOf(theme.colors)) expect(contrast(a, board)).toBeGreaterThanOrEqual(6.5);
  });

  test('accents stay apart with colour-vision deficiencies, at least as well as Okabe–Ito', () => {
    const chalk = closestPair(accentsOf(theme.colors));
    const okabeIto = closestPair(accentsOf(DEFAULT_THEME.colors));
    expect(chalk).toBeGreaterThanOrEqual(17);
    expect(chalk).toBeGreaterThan(okabeIto);
  });

  test('new shapes and lines are drawn in chalk', () => {
    expect(theme.defaults.shape).toEqual({ fill: 'light', stroke: { color: 'text', width: 1.5 } });
    expect(theme.defaults.line.color).toBe('text');
  });
});
