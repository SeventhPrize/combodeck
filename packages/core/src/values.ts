/**
 * Live values (decision 0025): `{{results.json#/test/acc | .2%}}` in text shows one value from a
 * data file, formatted. The deck keeps the last values read (`deck.values`: source → pointer →
 * value), so it renders without the files; `deck.setValues` reads a file's text into it. The
 * placeholder stays in the text, and the editor shows it while editing. Pure functions.
 */
import { PLACEHOLDER, type Lookup } from './merge.ts';
import type { Deck, LiveValue } from './schema.ts';
import { dataGrid, jsonPointer } from './table.ts';

/** Files a value can come from. */
export const VALUE_SOURCE = /\.(json|csv|tsv|txt)$/i;

export interface ValueRef {
  /** The data file: relative to the deck folder (forward slashes), or absolute. */
  source: string;
  /** A JSON Pointer (`/test/acc`); `''` for the whole file (a `.txt` file). */
  pointer: string;
  /** A format such as `.2%`, `.3f`, `,d` or `.2e`; undefined shows the value as it is. */
  format: string | undefined;
}

/** The value reference in a placeholder name (`results.json#/test/acc | .2%`), or null when it names none. */
export function parseValueRef(name: string): ValueRef | null {
  const m = /^([^#|]+?)\s*(?:#\s*([^|]*?))?\s*(?:\|\s*(.*?))?\s*$/.exec(name.trim());
  if (!m) return null;
  const source = m[1]!.trim();
  if (!VALUE_SOURCE.test(source) || /\s/.test(source)) return null;
  const raw = (m[2] ?? '').trim();
  return { source, pointer: raw === '' || raw.startsWith('/') ? raw : `/${raw}`, format: m[3]?.trim() || undefined };
}

const refsCache = new WeakMap<object, { symbols: unknown; refs: Map<string, ValueRef[]> }>();
const partCache = new WeakMap<object, ValueRef[]>();

/**
 * The value references in one slide or the symbol list. The placeholders are in text runs, names,
 * code and image paths: scanning the JSON finds them all. Cached per frozen part, so an edit scans
 * only the slide it changed (M27).
 */
function refsIn(part: object): ValueRef[] {
  const frozen = Object.isFrozen(part);
  const cached = frozen ? partCache.get(part) : undefined;
  if (cached) return cached;
  const out: ValueRef[] = [];
  for (const m of JSON.stringify(part).matchAll(PLACEHOLDER)) {
    let name: string;
    try {
      name = JSON.parse(`"${m[1]!}"`) as string;
    } catch {
      continue; // braces in two different strings
    }
    const ref = parseValueRef(name);
    if (ref) out.push(ref);
  }
  if (frozen) partCache.set(part, out);
  return out;
}

/** Every value reference in the deck's slides and symbols, by source (pointers in order of first use). */
export function valueRefs(deck: Pick<Deck, 'slides'> & { symbols?: Deck['symbols'] }): Map<string, ValueRef[]> {
  const cached = refsCache.get(deck.slides);
  if (cached && cached.symbols === deck.symbols) return cached.refs;
  const out = new Map<string, ValueRef[]>();
  if (Object.isFrozen(deck.slides)) refsCache.set(deck.slides, { symbols: deck.symbols, refs: out });
  for (const part of [...deck.slides, deck.symbols ?? {}]) {
    for (const ref of refsIn(part)) {
      const list = out.get(ref.source) ?? [];
      list.push(ref);
      out.set(ref.source, list);
    }
  }
  return out;
}

const scalar = (v: unknown): LiveValue => (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : JSON.stringify(v));

/**
 * Read the values at `pointers` from a data file's `text`. JSON uses the pointer as it is; in a
 * CSV or TSV file the rows are a list of records (`/0/acc`), and a row may also be named by its
 * first column (`/adam/acc`); a `.txt` file is one value (its trimmed text). Throws when the file
 * cannot be read; pointers with nothing there are listed in `missing`.
 */
export function readValues(text: string, source: string, pointers: readonly string[]): { values: Record<string, LiveValue>; missing: string[] } {
  const values: Record<string, LiveValue> = {};
  const missing: string[] = [];
  if (/\.txt$/i.test(source)) {
    for (const p of pointers) (p === '' ? (values[p] = text.trim()) : missing.push(p));
    return { values, missing };
  }
  let data: unknown;
  if (/\.json$/i.test(source)) {
    try {
      data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    } catch (e) {
      throw new Error(`${source} is not valid JSON (${e instanceof Error ? e.message : String(e)})`);
    }
  } else {
    const [head = [], ...body] = dataGrid(text, source);
    const columns = head.map((h) => h.trim());
    const records = body.map((r) => Object.fromEntries(columns.map((c, i) => [c, (r[i] ?? '').trim()])));
    // Rows by number (from 0), and by the value of their first column.
    const rows: Record<string, unknown> = {};
    records.forEach((r, i) => (rows[String(i)] = r));
    const first = columns[0];
    for (const r of records) if (first && r[first] && !Object.hasOwn(rows, r[first]!)) rows[r[first]!] = r;
    data = rows;
  }
  for (const p of pointers) {
    const v = p === '' ? undefined : jsonPointer(data, p);
    if (v === undefined) missing.push(p);
    else values[p] = scalar(numeric(v));
  }
  return { values, missing };
}

/** A number written as text (from a CSV file) as a number, so formats apply. */
function numeric(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : v;
}

/** `[+][,][.N][type]` with type `f` (fixed), `%`, `e` (scientific), `g` (significant digits), `d` (integer) or `s`. */
const FORMAT = /^(\+)?(,)?(?:\.(\d{1,2}))?([f%egds])?$/;

/** Whether `format` is one `formatValue` understands. */
export const isValueFormat = (format: string): boolean => FORMAT.test(format);

/** A value as text, formatted (Python-style format specs). Null for a format it does not know. */
export function formatValue(v: LiveValue, format: string | undefined): string | null {
  if (v === null) return '';
  if (format === undefined) return typeof v === 'number' ? signed(String(v)) : String(v);
  const m = FORMAT.exec(format);
  if (!m) return null;
  const [, plus, comma, digits, type = digits === undefined ? '' : 'f'] = m;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(numeric(v)) : NaN;
  if (type === 's' || typeof v === 'boolean' || !Number.isFinite(n)) return String(v);
  const d = digits === undefined ? undefined : Number(digits);
  let out: string;
  switch (type) {
    case '%':
      out = `${(n * 100).toFixed(d ?? 0)}%`;
      break;
    case 'e':
      out = n.toExponential(d ?? 6);
      break;
    case 'g':
      out = String(Number(n.toPrecision(Math.max(1, d ?? 6))));
      break;
    case 'd':
      out = Math.round(n).toFixed(0);
      break;
    case 'f':
      out = n.toFixed(d ?? 6);
      break;
    default:
      out = String(n);
  }
  if (comma) out = out.replace(/^(-?)(\d+)/, (_all, sign: string, int: string) => sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  if (plus && n >= 0) out = `+${out}`;
  return signed(out);
}

/** A typographic minus sign for negative numbers. */
const MINUS_SIGN = '\u2212';
const signed = (s: string): string => s.replace(/^-(?=[\d.])/, MINUS_SIGN);

/** A lookup that shows live values from `values` (unknown or unread references stay as written). */
export function valueLookup(values: NonNullable<Deck['values']>): Lookup {
  return (name) => {
    const ref = parseValueRef(name);
    if (!ref) return undefined;
    const v = values[ref.source]?.[ref.pointer];
    return v === undefined ? undefined : (formatValue(v, ref.format) ?? undefined);
  };
}

/** The pointer of a key path (`['test', 'acc']` → `/test/acc`). */
const pointerOf = (keys: readonly string[]): string => keys.map((k) => `/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');

/**
 * The values a data file offers, for picking one (at most `limit`): the leaves of a JSON file, each
 * cell of a CSV or TSV file by its row's first column and the column name, or a `.txt` file whole.
 * Throws when the file cannot be read.
 */
export function valueChoices(text: string, source: string, limit = 500): { pointer: string; value: LiveValue }[] {
  if (/\.txt$/i.test(source)) return [{ pointer: '', value: text.trim() }];
  const out: { pointer: string; value: LiveValue }[] = [];
  if (/\.json$/i.test(source)) {
    let data: unknown;
    try {
      data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    } catch (e) {
      throw new Error(`${source} is not valid JSON (${e instanceof Error ? e.message : String(e)})`);
    }
    const walk = (v: unknown, keys: string[]): void => {
      if (out.length >= limit) return;
      if (v !== null && typeof v === 'object') {
        for (const [k, c] of Object.entries(v)) walk(c, [...keys, k]);
      } else out.push({ pointer: pointerOf(keys), value: v as LiveValue });
    };
    walk(data, []);
    return out;
  }
  const [head = [], ...body] = dataGrid(text, source);
  const columns = head.map((h) => h.trim());
  const seen = new Set<string>();
  body.forEach((row, i) => {
    const key = (row[0] ?? '').trim();
    const name = key && !/^\d+$/.test(key) && !seen.has(key) ? key : String(i);
    seen.add(name);
    columns.forEach((c, j) => {
      if (j === 0 && name === key) return;
      if (out.length < limit) out.push({ pointer: pointerOf([name, c]), value: numeric((row[j] ?? '').trim()) as LiveValue });
    });
  });
  return out;
}
