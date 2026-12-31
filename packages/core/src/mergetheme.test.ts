import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { lintSlide } from './lint.ts';
import { rowTheme, rowThemeColors, slideTheme } from './merge.ts';
import { createDeck, type MergeRow } from './schema.ts';
import { DocumentSession } from './session.ts';
import { DEFAULT_THEME } from './theme.ts';

// Per-card theme colors (decision 0040): a merge column named theme:<color> sets that theme color
// on each merged slide.

const row = (values: Record<string, string>, number = 1): MergeRow => ({ values, number, total: 3 });

describe('theme colors from merge rows', () => {
  it('reads #rrggbb codes and theme color names, and keeps the theme color for an empty cell', () => {
    const { colors, issues } = rowThemeColors(row({ name: 'Fire', 'theme:accent1': '#c0392b', 'theme:background': 'accent3', 'theme:text': ' ' }), DEFAULT_THEME);
    expect(colors).toEqual({ accent1: '#c0392b', background: DEFAULT_THEME.colors['accent3'] });
    expect(issues).toEqual([]);
  });

  it('takes #rrggbbaa and trims the cell and the column name', () => {
    const { colors } = rowThemeColors(row({ 'theme: accent2 ': ' #11223344 ' }), DEFAULT_THEME);
    expect(colors).toEqual({ accent2: '#11223344' });
  });

  it('reports a color the theme lacks and a value that is not a color', () => {
    const { colors, issues } = rowThemeColors(row({ 'theme:acent1': '#ff0000', 'theme:accent2': 'crimson' }), DEFAULT_THEME);
    expect(colors).toEqual({});
    expect(issues).toEqual([
      { column: 'theme:acent1', value: '#ff0000', problem: 'unknown-color' },
      { column: 'theme:accent2', value: 'crimson', problem: 'bad-value' },
    ]);
  });

  it('ignores columns without the theme: prefix', () => {
    expect(rowThemeColors(row({ accent1: '#ff0000', 'color:accent1': '#ff0000' }), DEFAULT_THEME).colors).toEqual({});
  });

  it('returns the same theme object when the row sets nothing', () => {
    expect(rowTheme(DEFAULT_THEME, row({ name: 'Ada' }))).toBe(DEFAULT_THEME);
    expect(rowTheme(DEFAULT_THEME, row({ 'theme:accent1': '' }))).toBe(DEFAULT_THEME);
    expect(rowTheme(DEFAULT_THEME, row({ 'theme:accent1': 'nope' }))).toBe(DEFAULT_THEME);
  });

  it('sets only the named colors and leaves the deck theme unchanged', () => {
    const before = structuredClone(DEFAULT_THEME.colors);
    const themed = rowTheme(DEFAULT_THEME, row({ 'theme:accent1': '#c0392b' }));
    expect(themed.colors['accent1']).toBe('#c0392b');
    expect(themed.colors['accent2']).toBe(DEFAULT_THEME.colors['accent2']);
    expect(themed.fonts).toBe(DEFAULT_THEME.fonts);
    expect(DEFAULT_THEME.colors).toEqual(before);
  });
});

const CSV = `name,theme:accent1,theme:background,theme:acent2
Fire,#c0392b,#fdebd0,
Water,#2471a3,accent3,
Earth,,notacolor,
`;

function merged() {
  const deck = createDeck();
  const s = new DocumentSession(deck, createRegistry());
  const id = deck.slides[0]!.id;
  s.execute('object.add', { slide: id, object: { type: 'rect', id: 'frame', x: 10, y: 10, width: 100, height: 40, fill: 'accent1' } });
  s.execute('slide.merge', { id, text: CSV, source: 'cards.csv', key: 'name' }, { label: 'Merge' });
  const slide = (key: string) => s.deck.slides.find((x) => x.id === `${id}-${key}`)!;
  return { s, id, slide };
}

describe('the theme a merged slide is drawn in', () => {
  it("follows each card's row, and the template keeps the deck theme", () => {
    const { s, id, slide } = merged();
    expect(slideTheme(DEFAULT_THEME, s.deck, slide('fire')).colors['accent1']).toBe('#c0392b');
    expect(slideTheme(DEFAULT_THEME, s.deck, slide('fire')).colors['background']).toBe('#fdebd0');
    expect(slideTheme(DEFAULT_THEME, s.deck, slide('water')).colors['background']).toBe(DEFAULT_THEME.colors['accent3']);
    expect(slideTheme(DEFAULT_THEME, s.deck, slide('earth'))).toBe(DEFAULT_THEME);
    expect(slideTheme(DEFAULT_THEME, s.deck, s.deck.slides.find((x) => x.id === id)!)).toBe(DEFAULT_THEME);
  });

  it('carries the colors to a build step of a card', () => {
    const { s, slide } = merged();
    s.execute('slide.add', { id: 'step', parent: slide('water').id });
    const stepSlide = s.deck.slides.find((x) => x.id === 'step')!;
    expect(stepSlide.mergeRow).toBeUndefined();
    expect(slideTheme(DEFAULT_THEME, s.deck, stepSlide).colors['accent1']).toBe('#2471a3');
  });

  it('check warns once about a color the theme lacks, and on each card about a cell that is not a color', () => {
    const { s, slide } = merged();
    const findings = (key: string) => lintSlide(s.deck, slide(key), DEFAULT_THEME).filter((f) => f.rule === 'merge-field').map((f) => f.message);
    expect(findings('fire')).toEqual([expect.stringContaining('theme:acent2')]);
    expect(findings('water')).toEqual([]);
    expect(findings('earth')).toEqual([expect.stringContaining('"notacolor"')]);
  });
});
