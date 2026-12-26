/**
 * Data merge (decision 0024), in the manner of nanDeck: a template slide's `merge` names a CSV or
 * TSV file; each row makes a child slide (more with a copies column) whose `mergeRow` holds the
 * row. The objects a merged slide inherits show their `{{column}}` placeholders filled from it;
 * `{{#}}` is the slide's number in the merge and `{{##}}` how many slides it makes. An object whose
 * text is only placeholders that are all empty in the row, or a picture whose file name uses an
 * empty field, is not drawn. Pure functions; reading the file is the host's business.
 */
import { mapDoc, plainText } from './richtext.ts';
import { dataGrid } from './table.ts';
import { slidesById } from './inherit.ts';
import type { Deck, Merge, MergeRow, RichDoc, RichNode, Slide, SlideObject } from './schema.ts';
import { HEX_COLOR, type Theme } from './theme.ts';

/** `{{name}}`, `{{#}}` or `{{##}}` (spaces inside the braces are ignored). */
export const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** What a placeholder name shows, or undefined to leave it as written. */
export type Lookup = (name: string) => string | undefined;

/** The value a placeholder shows: the column's value, the counters, or undefined for an unknown name. */
function valueOf(name: string, row: MergeRow): string | undefined {
  if (name === '#') return String(row.number);
  if (name === '##') return String(row.total);
  return Object.hasOwn(row.values, name) ? row.values[name] : undefined;
}

/** A merge row as a lookup. */
export const rowLookup = (row: MergeRow): Lookup => (name) => valueOf(name, row);

/** `text` with its placeholders filled; unknown names stay as written, so mistakes show. */
export function fillPlaceholders(text: string, row: MergeRow | Lookup): string {
  const look = typeof row === 'function' ? row : rowLookup(row);
  return text.replace(PLACEHOLDER, (all, name: string) => look(name) ?? all);
}

/** The names of the placeholders in `text`, in order. */
export function placeholderNames(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!);
}

/** Whether `text` is only placeholders (and spaces), every one of them empty. */
function onlyEmptyPlaceholders(text: string, look: Lookup): boolean {
  const names = placeholderNames(text);
  return names.length > 0 && text.replace(PLACEHOLDER, '').trim() === '' && names.every((n) => look(n) === '');
}

function fillDoc(doc: RichDoc, look: Lookup): RichDoc {
  return mapDoc(doc, (n: RichNode): RichNode => {
    if (n.type === 'text' && n.text && n.text.includes('{{')) return { ...n, text: fillPlaceholders(n.text, look) };
    if ((n.type === 'inlineMath' || n.type === 'displayMath') && typeof n.attrs?.['latex'] === 'string' && n.attrs['latex'].includes('{{')) {
      return { ...n, attrs: { ...n.attrs, latex: fillPlaceholders(n.attrs['latex'], look) } };
    }
    return n;
  });
}

/** The object with the row filled in, or null when the row leaves it empty (not drawn). */
export function mergeObject(o: SlideObject, row: MergeRow): SlideObject | null {
  return fillObject(o, rowLookup(row));
}

/**
 * The object with its placeholders filled through `look` (a merge row, live values; decision
 * 0024 and 0025), or null when every placeholder of its text is empty (not drawn).
 */
export function fillObject(o: SlideObject, look: Lookup): SlideObject | null {
  const named = o.name?.includes('{{') ? { ...o, name: fillPlaceholders(o.name, look) } : o;
  switch (named.type) {
    case 'text':
      if (onlyEmptyPlaceholders(plainText(named.content), look)) return null;
      return { ...named, content: fillDoc(named.content, look) };
    case 'rect':
    case 'ellipse':
    case 'shape':
    case 'path':
      if (!named.text) return named;
      if (onlyEmptyPlaceholders(plainText(named.text.content), look)) return null;
      return { ...named, text: { ...named.text, content: fillDoc(named.text.content, look) } };
    case 'table':
      return { ...named, rows: named.rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c ? { ...c, content: fillDoc(c.content, look) } : c)) })) };
    case 'code':
      return named.source.includes('{{') ? { ...named, source: fillPlaceholders(named.source, look) } : named;
    case 'image': {
      if (!named.src?.includes('{{')) return named;
      if (placeholderNames(named.src).some((n) => look(n) === '')) return null;
      return { ...named, src: fillPlaceholders(named.src, look) };
    }
    case 'symbol':
      if (!named.text) return named;
      return { ...named, text: Object.fromEntries(Object.entries(named.text).map(([k, d]) => [k, fillDoc(d, look)])) };
    case 'group': {
      const children = named.children.map((c) => fillObject(c, look)).filter((c): c is SlideObject => c !== null);
      return children.length ? { ...named, children } : null;
    }
    default:
      return named;
  }
}

/** The objects with the row filled in, leaving out those it empties. */
export function mergeObjects(objects: readonly SlideObject[], row: MergeRow): SlideObject[] {
  return objects.map((o) => mergeObject(o, row)).filter((o): o is SlideObject => o !== null);
}

/**
 * A merge column named `theme:<colour>` (decision 0040) sets that theme colour on each merged slide:
 * a `#rrggbb` code or another theme colour's name. An empty cell keeps the theme's colour.
 */
export const THEME_COLUMN = 'theme:';

/** A `theme:` column the theme cannot take: a colour the theme lacks, or a value that is not a colour. */
export interface RowThemeIssue {
  column: string;
  value: string;
  problem: 'unknown-color' | 'bad-value';
}

/** The theme colours a merge row sets (as `#rrggbb` codes), and the `theme:` cells it cannot use. */
export function rowThemeColors(row: MergeRow, theme: Pick<Theme, 'colors'>): { colors: Record<string, string>; issues: RowThemeIssue[] } {
  const colors: Record<string, string> = {};
  const issues: RowThemeIssue[] = [];
  for (const [column, raw] of Object.entries(row.values)) {
    if (!column.startsWith(THEME_COLUMN)) continue;
    const name = column.slice(THEME_COLUMN.length).trim();
    const value = raw.trim();
    if (!Object.hasOwn(theme.colors, name)) {
      issues.push({ column, value, problem: 'unknown-color' });
      continue;
    }
    if (value === '') continue;
    if (HEX_COLOR.test(value)) colors[name] = value;
    else if (Object.hasOwn(theme.colors, value)) colors[name] = theme.colors[value]!;
    else issues.push({ column, value, problem: 'bad-value' });
  }
  return { colors, issues };
}

/**
 * The theme a slide is drawn in: the deck's, with the colours its merge row sets (decision 0040).
 * The same object when the row sets none, so callers can compare.
 */
export function slideTheme<T extends Pick<Theme, 'colors'>>(theme: T, deck: Pick<Deck, 'slides'>, slide: Slide): T {
  const row = mergeRowOf(deck, slide);
  return row ? rowTheme(theme, row) : theme;
}

/** `theme` with the colours `row` sets; the same object when it sets none. */
export function rowTheme<T extends Pick<Theme, 'colors'>>(theme: T, row: MergeRow): T {
  if (!Object.keys(row.values).some((c) => c.startsWith(THEME_COLUMN))) return theme;
  const { colors } = rowThemeColors(row, theme);
  return Object.keys(colors).length ? { ...theme, colors: { ...theme.colors, ...colors } } : theme;
}

/** The row a slide shows: its own, else the nearest one up its parent chain (a build step of a merged slide). */
export function mergeRowOf(deck: Pick<Deck, 'slides'>, slide: Slide): MergeRow | undefined {
  const seen = new Set<string>();
  if (slide.mergeRow) return slide.mergeRow;
  if (slide.parent === undefined) return undefined;
  const byId = slidesById(deck);
  for (let s: Slide | undefined = slide; s && !seen.has(s.id); s = s.parent === undefined ? undefined : byId.get(s.parent)) {
    seen.add(s.id);
    if (s.mergeRow) return s.mergeRow;
  }
  return undefined;
}


/** The rows of a CSV, TSV or JSON text (by `source`'s extension) as column → value records. */
export function mergeRecords(text: string, source: string, delimiter?: string): { columns: string[]; rows: Record<string, string>[] } {
  const [head = [], ...body] = dataGrid(text, source, delimiter).filter((r) => r.some((c) => c.trim() !== ''));
  const columns = head.map((c) => c.trim());
  const rows = body.map((cells) => Object.fromEntries(columns.map((c, i) => [c, (cells[i] ?? '').trim()])));
  return { columns, rows };
}

/** An id-safe form of a key value (`Ada Lovelace` → `ada-lovelace`). */
function slug(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

export interface MergedSlide {
  id: string;
  row: MergeRow;
}

/**
 * The slides a merge makes from `rows`, in order: one per row, or as many as the copies column
 * says. With a key column, a slide's id comes from its row's key (`<template>-<key>`; copies add
 * `-2`, `-3`…), so the slide keeps its id (and what was added to it) when rows move; without one,
 * from the row's position.
 */
/** Limits that stop a typo in the copies column from making a huge deck. */
export const MAX_COPIES = 1000;
export const MAX_MERGED = 5000;

export function mergePlan(template: string, rows: readonly Record<string, string>[], merge: Pick<Merge, 'key' | 'copies'>): MergedSlide[] {
  const plan: { id: string; values: Record<string, string> }[] = [];
  const used = new Set<string>();
  rows.forEach((values, i) => {
    const raw = merge.copies === undefined ? '' : (values[merge.copies] ?? '').trim();
    const n = raw === '' ? 1 : Math.max(0, Math.floor(Number(raw)) || 0);
    if (n > MAX_COPIES) throw new Error(`row ${i + 1} asks for ${raw} copies in column "${merge.copies}"; a row makes at most ${MAX_COPIES}`);
    if (plan.length + n > MAX_MERGED) throw new Error(`the merge would make more than ${MAX_MERGED} slides`);
    const keyValue = merge.key === undefined ? '' : slug(values[merge.key] ?? '');
    let base = keyValue ? `${template}-${keyValue}` : `${template}-row${i + 1}`;
    if (used.has(base)) base = `${base}-r${i + 1}`;
    for (let c = 1; c <= n; c++) {
      const id = c === 1 ? base : `${base}-${c}`;
      used.add(id);
      plan.push({ id, values });
    }
  });
  return plan.map((p, i) => ({ id: p.id, row: { values: p.values, number: i + 1, total: plan.length } }));
}
