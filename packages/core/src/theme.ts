/**
 * Themes (decision 0011): a palette of named colours, named fonts and the style new objects get.
 * A theme is its own JSON file, usually shared by every deck and figure script of a project:
 * `deck.json` names it with `"theme": "../theme.json"`. Objects refer to theme colours by name
 * (`"fill": "accent1"`) and to theme fonts by role (`"fontFamily": "body"`), so editing the theme
 * restyles every deck that uses it; figure scripts read the same file (or the `.mplstyle` the CLI
 * writes from it) so plots match the slides.
 *
 * Every field of a theme file is optional: what it leaves out comes from `DEFAULT_THEME`.
 *
 * A theme also holds named object styles (decision 0023): sets of fill, outline and text settings
 * that objects link to by name (`"namedStyle": "callout"`), and the colours of code listings and
 * block headings.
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

/** Dash presets scale with the stroke width (like PowerPoint); an array gives exact lengths in pt. */
export const DASH_PRESETS = ['solid', 'dash', 'dot', 'dashDot', 'longDash'] as const;
export const LINE_CAPS = ['butt', 'round', 'square'] as const;
export const LINE_JOINS = ['miter', 'round', 'bevel'] as const;
export const TEXT_ALIGNS = ['left', 'center', 'right', 'justify'] as const;
/** Styled block kinds (decision 0014): theorem-like blocks share one counter; algorithms have their own. */
export const BLOCK_KINDS = ['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'example', 'remark', 'proof', 'algorithm'] as const;

/** A named style's name: a letter, then letters, digits, spaces, `-` or `_` (`callout`, `Key result`). */
export const STYLE_NAME = /^[A-Za-z][A-Za-z0-9 _-]*$/;

/**
 * A named object style (decision 0023): the settings it gives the objects linked to it. Each object
 * takes the settings it has (a line has no fill; only text boxes and shapes with text take `text`).
 */
export const ObjectStyleSchema = z.strictObject({
  /** Fill colour (literal or theme name), or `none`. */
  fill: z.union([z.literal('none'), ColorSchema]).optional(),
  /** Outline (`null`: none). Lines and connectors take its colour, width and dash. */
  stroke: z
    .strictObject({
      color: ColorSchema,
      width: z.number().nonnegative(),
      dash: z.union([z.enum(DASH_PRESETS), z.array(z.number().nonnegative()).min(2)]).optional(),
      cap: z.enum(LINE_CAPS).optional(),
      join: z.enum(LINE_JOINS).optional(),
    })
    .nullable()
    .optional(),
  opacity: z.number().min(0).max(1).optional(),
  /** Corner radius of rectangles, in points. */
  cornerRadius: z.number().nonnegative().optional(),
  /** Inset of a text box's text, in points. */
  padding: z.strictObject({ top: z.number().nonnegative(), right: z.number().nonnegative(), bottom: z.number().nonnegative(), left: z.number().nonnegative() }).optional(),
  /** Box-level text style of text boxes and of shapes holding text. */
  text: z
    .strictObject({
      fontFamily: z.string().min(1),
      fontSize: z.number().positive(),
      color: ColorSchema,
      bold: z.boolean(),
      italic: z.boolean(),
      align: z.enum(TEXT_ALIGNS),
      lineHeight: z.number().positive(),
    })
    .partial()
    .optional(),
});
export type ObjectStyle = z.infer<typeof ObjectStyleSchema>;

/** Token colours of code listings (highlight.js classes). */
export const CODE_TOKENS = ['keyword', 'string', 'number', 'comment', 'function', 'type'] as const;
export type CodeToken = (typeof CODE_TOKENS)[number];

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
  /** Named object styles (decision 0023), by name. */
  styles: z.record(z.string().regex(STYLE_NAME, 'style names start with a letter, then letters, digits, spaces, - or _'), ObjectStyleSchema).optional(),
  /** Colours of code listings' tokens. */
  code: z.strictObject({ keyword: ColorSchema, string: ColorSchema, number: ColorSchema, comment: ColorSchema, function: ColorSchema, type: ColorSchema }).partial().optional(),
  /**
   * Heading (and side bar) colour of each block kind; `none` (or a kind left out) uses the text's
   * colour. Theorem-like kinds default to `accent1`.
   */
  blocks: z.partialRecord(z.enum(BLOCK_KINDS), z.union([z.literal('none'), ColorSchema])).optional(),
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
  styles: Record<string, ObjectStyle>;
  code: Record<CodeToken, string>;
  blocks: Partial<Record<(typeof BLOCK_KINDS)[number], string>>;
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
  styles: {},
  // A light, GitHub-like palette.
  code: { keyword: '#cf222e', string: '#0a3069', number: '#0550ae', comment: '#6e7781', function: '#8250df', type: '#953800' },
  blocks: { theorem: 'accent1', lemma: 'accent1', proposition: 'accent1', corollary: 'accent1', definition: 'accent1' },
};

/** The entries of `o` that are set (Zod's partial objects may hold explicit undefined). */
function defined<T extends object>(o: T | undefined): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

/**
 * Chalkboard (decision 0042): chalk on a slate board, for talks in dim rooms. The accents were
 * chosen so that, like Okabe–Ito, any two stay distinguishable with protanopia, deuteranopia and
 * tritanopia (CIELAB distance of at least 17 after simulation, against 16 for Okabe–Ito on white),
 * and each has a contrast of at least 6.5 against the board, so they work as text and thin lines.
 * Accent1 is chalk yellow (theorems and emphasis); accent2 is coral, the alert colour.
 */
export const CHALKBOARD_THEME: ThemeFile = {
  name: 'Chalkboard',
  colors: {
    text: '#f2f2f2',
    background: '#2a2d2f',
    accent1: '#f5d547',
    accent2: '#ff9985',
    accent3: '#3dbeff',
    accent4: '#2beead',
    accent5: '#b5d4f2',
    accent6: '#c2d369',
    light: '#3b4044',
    muted: '#a3a9ad',
  },
  defaults: {
    shape: { fill: 'light', stroke: { color: 'text', width: 1.5 } },
    line: { color: 'text', width: 2 },
  },
  code: { keyword: '#ff9985', string: '#b5d4f2', number: '#3dbeff', comment: '#a3a9ad', function: '#f5d547', type: '#c2d369' },
};

/**
 * The themes that come with ComboDeck, offered in Design › Theme. Choosing one other than the
 * built-in theme keeps a copy inside the deck (decision 0020), so the deck renders the same anywhere.
 */
export const INCLUDED_THEMES: readonly { id: string; name: string; file: ThemeFile | null }[] = [
  { id: 'combodeck', name: 'ComboDeck', file: null },
  { id: 'chalkboard', name: 'Chalkboard', file: CHALKBOARD_THEME },
];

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
    styles: { ...file.styles },
    code: { ...DEFAULT_THEME.code, ...defined(file.code) },
    blocks: { ...DEFAULT_THEME.blocks, ...defined(file.blocks) },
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
  if (Object.keys(theme.styles).length) file.styles = theme.styles;
  file.code = theme.code;
  file.blocks = theme.blocks;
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
