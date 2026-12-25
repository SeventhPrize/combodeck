/**
 * The deck's theme for rendering (decision 0011). Components resolve theme colour names and font
 * roles through it; the slide also exposes the colours as CSS variables (`--cd-color-<name>`) for
 * HTML the components do not draw themselves (the text editor's run colours).
 */
import { DEFAULT_THEME, FONT_ROLES, resolveColor, resolveFont, type Theme } from '@combodeck/core';
import { createContext, useContext, type CSSProperties } from 'react';

export const ThemeContext = createContext<Theme>(DEFAULT_THEME);

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/** A colour for CSS or SVG: theme names become their hex value. */
export function useColor(color: string): string {
  return resolveColor(useTheme(), color);
}

export { resolveColor, resolveFont };

/** CSS variables for every theme colour (`--cd-color-<name>`) and font role (`--cd-font-<role>`), set on each slide. */
export function themeCssVars(theme: Theme): CSSProperties {
  const vars: Record<string, string> = {};
  for (const [name, hex] of Object.entries(theme.colors)) vars[`--cd-color-${name}`] = hex;
  for (const role of FONT_ROLES) vars[`--cd-font-${role}`] = `${JSON.stringify(theme.fonts[role])}, 'Source Sans 3', sans-serif`;
  return vars as CSSProperties;
}
