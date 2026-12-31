/**
 * Lint rules for decks (SCOPE §6.11, decision 0017): what `combodeck check`, the MCP `check` tool
 * and the SDK report about a deck's slides, beyond whether the files are valid. Heuristics without
 * a layout engine: each finding says what it is about and where, and none blocks anything.
 */
import { gradientMiddle } from './gradient.ts';
import { equationIndex, objectRefs } from './equations.ts';
import { inheritedObjects } from './inherit.ts';
import { plainText } from './richtext.ts';
import { walkObjects, type Deck, type RichNode, type Slide, type SlideObject } from './schema.ts';
import { objectMath, textFields, textScale } from './textHost.ts';
import { resolveColor, resolveFont, type Theme } from './theme.ts';
import { objectBounds } from './transform.ts';
import { deviatesFrom } from './styles.ts';
import { mergeRowOf, placeholderNames, rowThemeColors, slideTheme } from './merge.ts';
import { isValueFormat, parseValueRef } from './values.ts';

export const LINT_RULES = ['off-slide', 'small-text', 'mixed-fonts', 'low-contrast', 'overflow', 'equation-ref', 'named-style', 'symbol', 'merge-field', 'live-value'] as const;
export type LintRule = (typeof LINT_RULES)[number];

export interface LintFinding {
  rule: LintRule;
  slide: string;
  /** The object it is about, if any. */
  object?: string;
  message: string;
}

/** Smallest readable text on a 540 pt tall (16:9 or 4:3) slide; scaled with the slide (posters). */
export const MIN_TEXT_PT = 12;
/** Fonts on one slide before it counts as mixed (theme roles resolved; code listings not counted). */
const MAX_FONTS = 2;
/** WCAG's minimum contrast ratio for large text. */
const MIN_CONTRAST = 3;

/** Lint every slide (hidden slides too: they may be masters others show). */
export function lintDeck(deck: Deck, theme: Theme): LintFinding[] {
  return deck.slides.flatMap((s) => lintSlide(deck, s, theme));
}

export function lintSlide(deck: Pick<Deck, 'slides' | 'slideSize' | 'symbols'> & { values?: Deck['values'] }, slide: Slide, deckTheme: Theme): LintFinding[] {
  const out: LintFinding[] = [];
  // A merged slide is drawn in the colours its row sets (decision 0040).
  const theme = slideTheme(deckTheme, deck, slide);
  const { width: W, height: H } = deck.slideSize;
  const minText = MIN_TEXT_PT * Math.sqrt(H / 540);
  const add = (rule: LintRule, message: string, object?: string) => out.push({ rule, slide: slide.id, ...(object ? { object } : {}), message });
  const fonts = new Map<string, string>();
  const background = resolveColor(theme, 'background');

  for (const o of slide.objects) {
    if (o.hidden) continue;
    // Off the slide (top-level objects; 1 pt of slack).
    const b = objectBounds(o);
    const name = describe(o);
    if (b.maxX <= 0 || b.maxY <= 0 || b.minX >= W || b.minY >= H) add('off-slide', `${name} is entirely off the slide`, o.id);
    else if (b.minX < -1 || b.minY < -1 || b.maxX > W + 1 || b.maxY > H + 1) add('off-slide', `${name} extends past the slide edge`, o.id);
  }

  // Links to styles the theme lacks, objects that drifted from their style, and missing symbols (decision 0023).
  for (const o of walkObjects(slide.objects)) {
    if (o.namedStyle !== undefined) {
      const def = theme.styles[o.namedStyle];
      if (!def) add('named-style', `${describe(o)} follows the style "${o.namedStyle}", which the theme does not have`, o.id);
      else if (deviatesFrom(o, def)) add('named-style', `${describe(o)} differs from its style "${o.namedStyle}" (update styles to restyle it)`, o.id);
    }
    if (o.type === 'symbol' && !deck.symbols?.some((s) => s.id === o.symbol)) add('symbol', `${describe(o)} is an instance of the symbol "${o.symbol}", which the deck does not have`, o.id);
  }

  // Placeholders a merged slide's row has no column for (decision 0024).
  const row = mergeRowOf(deck, slide);
  if (row) {
    for (const o of walkObjects(inheritedObjects(deck, slide))) {
      const f = textFields(o);
      const text = f ? plainText(f.content) : o.type === 'image' ? (o.src ?? '') : o.type === 'code' ? o.source : '';
      for (const name of new Set(placeholderNames(text))) {
        if (parseValueRef(name)) continue; // a live value, checked below
        add('merge-field', `${describe(o)} uses {{${name}}}, which the merge data has no column for (it has ${Object.keys(row.values).join(', ') || 'none'})`, o.id);
      }
    }
    // theme: columns (decision 0040), on the slide that holds the row; a colour the theme lacks once.
    if (slide.mergeRow) {
      for (const issue of rowThemeColors(slide.mergeRow, deckTheme).issues) {
        if (issue.problem === 'bad-value') add('merge-field', `The column ${issue.column} holds "${issue.value}", which is neither a #rrggbb color nor a theme color, so the theme's color is kept`);
        else if (slide.mergeRow.number === 1) add('merge-field', `The column ${issue.column} sets a color the theme does not have; add it to the theme to use it`);
      }
    }
  }

  // Live values that have not been read, or have a format that is not one (decision 0025).
  for (const o of walkObjects(slide.objects)) {
    const f = textFields(o);
    const text = [f ? plainText(f.content) : '', o.type === 'code' ? o.source : '', o.type === 'image' ? (o.src ?? '') : '', o.name ?? ''].join('\n');
    for (const name of new Set(placeholderNames(text))) {
      const ref = parseValueRef(name);
      if (!ref) continue;
      if (ref.format !== undefined && !isValueFormat(ref.format)) add('live-value', `${describe(o)} formats the value ${ref.source}#${ref.pointer} with "${ref.format}", which is not a format (use .2f, .1%, ,d or .3e)`, o.id);
      else if (deck.values?.[ref.source]?.[ref.pointer] === undefined) add('live-value', `${describe(o)} shows the value ${ref.source}#${ref.pointer}, which has not been read (the file or the value is missing; run combodeck refresh)`, o.id);
    }
  }

  // References to equation labels no equation has, and labels used twice (decision 0021).
  const eqs = equationIndex(deck);
  for (const o of walkObjects(slide.objects)) {
    for (const key of new Set(objectRefs(o))) {
      if (!eqs.labels.has(key)) add('equation-ref', `${describe(o)} refers to the equation label "${key}", which no equation on a shown slide has`, o.id);
    }
    for (const m of objectMath(o)) {
      for (const l of m.latex.matchAll(/\\label\{([^{}]+)\}/g)) {
        if (eqs.duplicates.includes(l[1]!.trim())) add('equation-ref', `${describe(o)} uses the equation label "${l[1]!.trim()}", which another equation also uses`, o.id);
      }
    }
  }

  // Everything drawn, back to front, with the top-level object each belongs to.
  const stack = [...inheritedObjects(deck, slide), ...slide.objects].filter((o) => !o.hidden);
  const topOf = new Map<string, number>();
  stack.forEach((t, i) => {
    for (const o of walkObjects([t])) topOf.set(o.id, i);
  });
  /** What is behind `o`'s centre: the fill of the topmost shape there, the background, or null (a picture: unknown). */
  const behindOf = (o: SlideObject): string | null => {
    const b = objectBounds(o);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    for (let i = (topOf.get(o.id) ?? stack.length) - 1; i >= 0; i--) {
      const u = stack[i]!;
      const ub = objectBounds(u);
      if (cx < ub.minX || cx > ub.maxX || cy < ub.minY || cy > ub.maxY) continue;
      if (u.type === 'rect' || u.type === 'ellipse' || u.type === 'shape' || u.type === 'path' || u.type === 'text') {
        // A gradient is judged by its middle colour.
        if (u.gradient) return resolveColor(theme, gradientMiddle(u.gradient));
        if (u.fill !== 'none') return resolveColor(theme, u.fill);
      }
      if (u.type === 'image' || u.type === 'group' || u.type === 'latex') return null;
    }
    return background;
  };

  for (const o of walkObjects(slide.objects)) {
    if (o.hidden) continue;
    const name = describe(o);
    const fields = textFields(o);
    if (fields) {
      // Fitted text shows at its computed scale.
      const scale = textScale(fields);
      const sizes = textSizes(fields.content, fields.style.fontSize).map((s) => s * scale);
      const small = Math.min(...sizes);
      if (sizes.length && small < minText - 1e-9) add('small-text', `${name} has ${round(small)} pt text (at least ${round(minText)} pt reads from the back of the room)`, o.id);
      for (const f of textFonts(fields.content, fields.style.fontFamily)) fonts.set(resolveFont(theme, f), o.id);
      // Contrast against the box's own fill, else the slide background.
      const own = o.type === 'text' || o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path' ? o : null;
      const fill = own?.gradient ? gradientMiddle(own.gradient) : (own?.fill ?? 'none');
      const behind = fill && fill !== 'none' ? resolveColor(theme, fill) : behindOf(o);
      for (const c of behind ? textColors(fields.content, fields.style.color) : []) {
        const ratio = contrast(resolveColor(theme, c), behind!);
        if (ratio !== null && ratio < MIN_CONTRAST && !isEmpty(fields.content)) {
          add('low-contrast', `${name}: text colour ${c} on ${behind} has contrast ${ratio.toFixed(1)}:1 (aim for ${MIN_CONTRAST}:1 or more)`, o.id);
          break;
        }
      }
      // Overflow: an estimate of the wrapped height against a fixed-height box.
      if (!fields.autoHeight && !fields.autofit && o.type !== 'group' && 'width' in o) {
        const inner = o.width - fields.padding.left - fields.padding.right;
        const need = estimateHeight(fields.content, fields.style.fontSize, fields.style.lineHeight, inner, (fields.style.spaceBefore ?? 0) + (fields.style.spaceAfter ?? 0)) + fields.padding.top + fields.padding.bottom;
        if (need > o.height * 1.2 + 2) add('overflow', `${name}: its text likely overflows the box (about ${round(need)} pt of text in ${round(o.height)} pt)`, o.id);
      }
    }
    if (o.type === 'table') {
      if (o.style.fontSize < minText - 1e-9) add('small-text', `${name} has ${round(o.style.fontSize)} pt text`, o.id);
      fonts.set(resolveFont(theme, o.style.fontFamily), o.id);
    }
    if (o.type === 'references' && o.fontSize < minText * 0.75) add('small-text', `${name} has ${round(o.fontSize)} pt text`, o.id);
  }
  // Inherited objects share the slide's fonts.
  for (const o of inheritedObjects(deck, slide)) {
    const fields = textFields(o);
    if (fields && !o.hidden) for (const f of textFonts(fields.content, fields.style.fontFamily)) fonts.set(resolveFont(theme, f), o.id);
  }
  if (fonts.size > MAX_FONTS) add('mixed-fonts', `${fonts.size} fonts on one slide (${[...fonts.keys()].join(', ')}); two at most reads calmer`);
  return out;
}

function describe(o: SlideObject): string {
  const kind = o.type === 'text' ? 'text box' : o.type === 'image' ? 'picture' : o.type === 'symbol' ? 'symbol instance' : o.type;
  return o.name ? `${kind} "${o.name}"` : `${kind} "${o.id}"`;
}

const round = (x: number) => Math.round(x * 10) / 10;

function isEmpty(doc: RichNode): boolean {
  return plainText(doc).trim() === '';
}

function visitText(n: RichNode, f: (t: RichNode) => void): void {
  if (n.type === 'text' || n.type === 'inlineMath') f(n);
  n.content?.forEach((c) => visitText(c, f));
}

/** Point sizes of the text runs (heading levels scale as the renderer draws them). */
function textSizes(doc: RichNode, base: number): number[] {
  const sizes: number[] = [];
  const walk = (n: RichNode, scale: number) => {
    const s = n.type === 'heading' ? [1, 1.6, 1.3, 1.1][Number(n.attrs?.['level'] ?? 1)] ?? 1 : scale;
    if (n.type === 'text' && n.text?.trim()) {
      const style = n.marks?.find((m) => m.type === 'textStyle')?.attrs?.['fontSize'];
      const pt = typeof style === 'string' ? parseFloat(style) : NaN;
      const sub = n.marks?.some((m) => m.type === 'subscript' || m.type === 'superscript');
      // Sub/superscripts are small on purpose.
      if (!sub) sizes.push(Number.isFinite(pt) ? pt : base * s);
    }
    n.content?.forEach((c) => walk(c, s));
  };
  walk(doc, 1);
  return sizes;
}

function textFonts(doc: RichNode, base: string): Set<string> {
  const fonts = new Set<string>();
  visitText(doc, (t) => {
    if (t.type !== 'text' || !t.text?.trim()) return;
    if (t.marks?.some((m) => m.type === 'code')) return;
    const f = t.marks?.find((m) => m.type === 'textStyle')?.attrs?.['fontFamily'];
    fonts.add(typeof f === 'string' ? f : base);
  });
  return fonts;
}

function textColors(doc: RichNode, base: string): Set<string> {
  const colors = new Set<string>();
  visitText(doc, (t) => {
    const c = t.marks?.find((m) => m.type === 'textStyle')?.attrs?.['color'];
    colors.add(typeof c === 'string' ? c : base);
  });
  return colors;
}

/** Rough wrapped height: average glyph 0.5 em wide; display math and headings take more room. */
function estimateHeight(doc: RichNode, size: number, lineHeight: number, width: number, gap = 0): number {
  let h = 0;
  const block = (n: RichNode, scale: number) => {
    if (n.type === 'bulletList' || n.type === 'orderedList' || n.type === 'listItem' || n.type === 'doc') {
      n.content?.forEach((c) => block(c, scale));
      return;
    }
    if (n.type === 'displayMath') {
      h += size * 2.2;
      return;
    }
    const s = n.type === 'heading' ? [1, 1.6, 1.3, 1.1][Number(n.attrs?.['level'] ?? 1)] ?? 1 : scale;
    const chars = [...plainText(n)].length;
    const perLine = Math.max(1, Math.floor(width / (size * s * 0.5)));
    h += Math.max(1, Math.ceil(chars / perLine)) * size * s * lineHeight + gap;
  };
  block(doc, 1);
  return h;
}

/** WCAG contrast ratio of two `#rrggbb` colours (null if either is not one). */
export function contrast(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function luminance(hex: string): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
