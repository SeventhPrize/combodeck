/**
 * Themes (decision 0011): a palette of named colours, named fonts and the style new objects get.
 * A theme is its own JSON file, usually shared by every deck and figure script of a project:
 * `deck.json` names it with `"theme": "../theme.json"`. Objects refer to theme colours by name
 * (`"fill": "accent1"`) and to theme fonts by role (`"fontFamily": "body"`), so editing the theme
 * restyles every deck that uses it; figure scripts read the same file (or the `.mplstyle` the CLI
 * writes from it) so plots match the slides.
 *
 * Every field of a theme file is optional: what it leaves out comes from `DEFAULT_THEME`.
 */
import { z } from 'zod';

/** `#rrggbb` or `#rrggbbaa`: a literal colour. */
export const HEX_COLOR = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
/** A theme colour name: a letter, then letters and digits (`accent1`, `highlight`). */
export const THEME_NAME = /^[a-z][A-Za-z0-9]*$/;

export const HexColorSchema = z.string().regex(HEX_COLOR, 'colors are "#rrggbb" or "#rrggbbaa"');
export const ThemeNameSchema = z
  .string()
  .regex(THEME_NAME, 'theme names start with a lowercase letter, then letters and digits')
  .refine((n) => n !== 'none', '"none" is not a colour name');

/** A colour: literal `#rrggbb`/`#rrggbbaa`, or the name of a theme colour (`accent1`, `text`). */
export const ColorSchema = z.union([HexColorSchema, ThemeNameSchema]);
export type Color = z.infer<typeof ColorSchema>;

export const FONT_ROLES = ['body', 'heading', 'mono'] as const;
export type FontRole = (typeof FONT_ROLES)[number];

const LineStyleSchema = z.strictObject({ color: ColorSchema, width: z.number().nonnegative() });

/** A theme file as written: everything optional. */
export const ThemeSchema = z.strictObject({
  /** For editors: the JSON Schema this file follows. */
  $schema: z.string().optional(),
  name: z.string().optional(),
  /**
   * Named colours, in palette order. Built-in names (always present, overridable): `text`,
   * `background`, `accent1`…`accent6` (also the figure colour cycle), `light`, `muted`.
   */
  colors: z.record(z.string().regex(THEME_NAME), HexColorSchema).optional(),
  /** Font families for the roles text can use instead of a family name. */
  fonts: z.strictObject({ body: z.string().min(1), heading: z.string().min(1), mono: z.string().min(1) }).partial().optional(),
  /** Style of new objects drawn in the app. Values may be theme colour names. */
  defaults: z
    .strictObject({
      shape: z.strictObject({ fill: z.union([ColorSchema, z.literal('none')]), stroke: LineStyleSchema.nullable() }).partial(),
      line: LineStyleSchema.partial(),
      text: z.strictObject({ color: ColorSchema, fontSize: z.number().positive(), fontFamily: z.string().min(1) }).partial(),
    })
    .partial()
    .optional(),
});
export type ThemeFile = z.infer<typeof ThemeSchema>;

/** A theme with every field filled in. */
export interface Theme {
  name: string;
  colors: Record<string, string>;
  fonts: Record<FontRole, string>;
  defaults: {
    shape: { fill: string; stroke: { color: string; width: number } | null };
    line: { color: string; width: number };
    text: { color: string; fontSize: number; fontFamily: string };
  };
}

/**
 * The built-in theme. Accents are the Okabe–Ito palette (distinguishable with colour-vision
 * deficiencies), which suits figures as well as slides.
 */
export const DEFAULT_THEME: Theme = {
  name: 'ComboDeck',
  colors: {
    text: '#1f2328',
    background: '#ffffff',
    accent1: '#0072b2',
    accent2: '#d55e00',
    accent3: '#009e73',
    accent4: '#e69f00',
    accent5: '#cc79a7',
    accent6: '#56b4e9',
    light: '#dbe7f0',
    muted: '#6e7781',
  },
  fonts: { body: 'Source Sans 3', heading: 'Source Sans 3', mono: 'Source Code Pro' },
  defaults: {
    shape: { fill: 'light', stroke: { color: 'accent1', width: 1 } },
    line: { color: 'text', width: 1.5 },
    text: { color: 'text', fontSize: 20, fontFamily: 'body' },
  },
};

/** The entries of `o` that are set (Zod's partial objects may hold explicit undefined). */
function defined<T extends object>(o: T | undefined): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

/** Fill in what a theme file leaves out. Colours keep the built-in order, then custom names. */
export function resolveTheme(file: ThemeFile = {}): Theme {
  const d = DEFAULT_THEME.defaults;
  const fd = file.defaults ?? {};
  return {
    name: file.name ?? DEFAULT_THEME.name,
    colors: { ...DEFAULT_THEME.colors, ...file.colors },
    fonts: { ...DEFAULT_THEME.fonts, ...defined(file.fonts) },
    defaults: {
      shape: { ...d.shape, ...defined(fd.shape) },
      line: { ...d.line, ...defined(fd.line) },
      text: { ...d.text, ...defined(fd.text) },
    },
  };
}

export type ThemeParseResult = { ok: true; theme: Theme; file: ThemeFile } | { ok: false; error: string };

/** Parse a theme file's text. */
export function parseTheme(text: string): ThemeParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  const parsed = ThemeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: z.prettifyError(parsed.error) };
  return { ok: true, theme: resolveTheme(parsed.data), file: parsed.data };
}

/** Fallback for a colour name the theme does not define: visible, so the mistake shows. */
export const UNKNOWN_COLOR = '#ff00ff';

/** A literal colour for `color`: theme names resolve through `theme`. */
export function resolveColor(theme: Theme, color: string): string {
  if (color.startsWith('#') || color === 'none' || color === 'transparent') return color;
  return theme.colors[color] ?? UNKNOWN_COLOR;
}

/** The colour of alerted text (decision 0021): the theme's `alert` colour, else `accent2`. */
export function alertColor(theme: Theme): string {
  return resolveColor(theme, theme.colors['alert'] ? 'alert' : 'accent2');
}

/** A font family for `family`: the roles `body`, `heading` and `mono` resolve through `theme`. */
export function resolveFont(theme: Theme, family: string): string {
  return (FONT_ROLES as readonly string[]).includes(family) ? theme.fonts[family as FontRole] : family;
}

/** Whether `color` names a theme colour (rather than being a literal). */
export function isThemeColor(color: string): boolean {
  return THEME_NAME.test(color) && color !== 'none';
}

/** The theme as a file: every colour, font and default written out (so scripts need no merging), pretty-printed. */
export function themeFileText(theme: Theme, schemaRef?: string): string {
  const file: ThemeFile = {};
  if (schemaRef) file.$schema = schemaRef;
  file.name = theme.name;
  file.colors = theme.colors;
  file.fonts = theme.fonts;
  file.defaults = theme.defaults;
  return `${JSON.stringify(file, null, 2)}\n`;
}

const strip = (hex: string) => hex.replace(/^#/, '').slice(0, 6);

/**
 * A matplotlib style sheet from the theme: the accents as the colour cycle, the body font, and
 * text, axes and background colours. Use with `plt.style.use("theme.mplstyle")`.
 */
export function themeToMplstyle(theme: Theme): string {
  const accents = Object.entries(theme.colors)
    .filter(([name]) => /^accent\d+$/.test(name))
    .sort(([a], [b]) => Number(a.slice(6)) - Number(b.slice(6)))
    .map(([, c]) => `'${strip(c)}'`);
  const text = strip(theme.colors['text'] ?? DEFAULT_THEME.colors['text']!);
  const muted = strip(theme.colors['muted'] ?? DEFAULT_THEME.colors['muted']!);
  const background = strip(theme.colors['background'] ?? DEFAULT_THEME.colors['background']!);
  const mono = theme.fonts.mono;
  return [
    `# matplotlib style from the ComboDeck theme "${theme.name}" (generated; edit the theme instead).`,
    `axes.prop_cycle: cycler('color', [${accents.join(', ')}])`,
    `font.family: ${theme.fonts.body}, sans-serif`,
    `font.monospace: ${mono}, monospace`,
    `text.color: ${text}`,
    `axes.labelcolor: ${text}`,
    `axes.titlecolor: ${text}`,
    `axes.edgecolor: ${muted}`,
    `xtick.color: ${muted}`,
    `ytick.color: ${muted}`,
    `xtick.labelcolor: ${text}`,
    `ytick.labelcolor: ${text}`,
    `grid.color: ${muted}`,
    `legend.labelcolor: ${text}`,
    `figure.facecolor: ${background}`,
    `axes.facecolor: ${background}`,
    `savefig.facecolor: ${background}`,
    '',
  ].join('\n');
}
