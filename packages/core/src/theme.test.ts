import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME,
  UNKNOWN_COLOR,
  isThemeColor,
  parseTheme,
  resolveColor,
  resolveFont,
  resolveTheme,
  themeFileText,
  themeToMplstyle,
} from './theme.ts';

describe('themes', () => {
  it('fills what a theme file leaves out, keeping custom colours after the built-in ones', () => {
    const t = resolveTheme({ colors: { accent1: '#123456', highlight: '#ffcc00' }, fonts: { body: 'Fira Sans' }, defaults: { line: { width: 3 } } });
    expect(t.colors['accent1']).toBe('#123456');
    expect(t.colors['text']).toBe(DEFAULT_THEME.colors['text']);
    expect(Object.keys(t.colors).at(-1)).toBe('highlight');
    expect(t.fonts).toEqual({ ...DEFAULT_THEME.fonts, body: 'Fira Sans' });
    expect(t.defaults.line).toEqual({ color: 'text', width: 3 });
    expect(resolveTheme()).toEqual(DEFAULT_THEME);
  });

  it('parses theme files and reports what is wrong', () => {
    const ok = parseTheme('{ "name": "Lab", "colors": { "accent1": "#0000ff" } }');
    expect(ok.ok && ok.theme.name).toBe('Lab');
    const bad = parseTheme('{ "colors": { "accent1": "blue" } }');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/colors/);
    expect(parseTheme('{ nope').ok).toBe(false);
    expect(parseTheme('{ "colour": {} }').ok).toBe(false); // unknown keys are mistakes
  });

  it('resolves colour names and font roles', () => {
    expect(resolveColor(DEFAULT_THEME, 'accent2')).toBe('#d55e00');
    expect(resolveColor(DEFAULT_THEME, '#abcdef')).toBe('#abcdef');
    expect(resolveColor(DEFAULT_THEME, 'none')).toBe('none');
    expect(resolveColor(DEFAULT_THEME, 'nosuch')).toBe(UNKNOWN_COLOR);
    expect(resolveFont(DEFAULT_THEME, 'mono')).toBe('Source Code Pro');
    expect(resolveFont(DEFAULT_THEME, 'Source Serif 4')).toBe('Source Serif 4');
    expect(isThemeColor('accent1')).toBe(true);
    expect(isThemeColor('#000000')).toBe(false);
    expect(isThemeColor('none')).toBe(false);
  });

  it('round-trips through its file text', () => {
    const t = resolveTheme({ name: 'Round', colors: { extra: '#010203' } });
    const back = parseTheme(themeFileText(t, 'theme.schema.json'));
    expect(back.ok && back.theme).toEqual(t);
  });

  it('writes a matplotlib style with the accents as the colour cycle', () => {
    const style = themeToMplstyle(resolveTheme({ colors: { accent1: '#112233' }, fonts: { body: 'Fira Sans' } }));
    expect(style).toMatch(/^axes\.prop_cycle: cycler\('color', \['112233', 'd55e00', '009e73', 'e69f00', 'cc79a7', '56b4e9'\]\)$/m);
    expect(style).toMatch(/^font\.family: Fira Sans, sans-serif$/m);
    expect(style).toMatch(/^text\.color: 1f2328$/m);
  });
});
