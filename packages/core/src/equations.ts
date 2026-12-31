/**
 * Numbered equations and cross-references (decision 0021). A display equation is numbered when it
 * has a `\label{key}`, as LaTeX's `equation` environment would number it; one without a label is
 * not (like `equation*`). An explicit `\tag{…}` sets the number itself. Numbers run through the
 * deck's visible slides in order; an equation a build step inherits keeps its number. `\eqref{key}`
 * and `\ref{key}` in any equation, and `ref` nodes in text, show the number.
 *
 * Rows of a multi-line environment (`align`, `gather`) are numbered one by one; an equation with
 * `aligned` inside is one equation with one number.
 */
import { slideObjects, visibleSlides } from './inherit.ts';
import { walkObjects, type Deck, type RichNode, type SlideObject } from './schema.ts';
import { objectDocs, objectMath } from './textHost.ts';

const LABEL = /\\label\{([^{}]+)\}/g;
const TAG = /\\tag\*?\{([^{}]*)\}/;
/** `\\` ending a row (not `\\[2pt]` spacing, which still ends the row; not inside a word). */
const ROW = /\\\\(?![a-zA-Z])/;

/** Environments whose rows are numbered one by one (`aligned` and the like sit inside one equation). */
const MULTI = /\\begin\{(?:align|alignat|gather|flalign|eqnarray)\*?\}/;

/**
 * The numbered parts of an equation's source, with the `\\` separators kept for joining back: the
 * rows of an `align` or `gather`, or the whole equation.
 */
function rows(latex: string): string[] {
  return MULTI.test(latex) ? latex.split(new RegExp(`(${ROW.source})`)) : [latex];
}

/** The rows of an object's display equations that carry labels: their keys, and their `\tag` if any. */
type LabelRow = { keys: string[]; tag: string | null };
const rowsCache = new WeakMap<object, LabelRow[]>();

/**
 * `o`'s labelled rows, cached per object (v1 review): numbering runs after every change, and only the
 * changed objects need reading again. Only frozen objects (deck states) are cached; a draft can change.
 */
function labelRows(o: SlideObject): LabelRow[] {
  const frozen = Object.isFrozen(o);
  let out = frozen ? rowsCache.get(o) : undefined;
  if (out) return out;
  out = [];
  for (const eq of objectMath(o)) {
    if (!eq.display) continue;
    for (const row of rows(eq.latex)) {
      const keys = [...row.matchAll(LABEL)].map((m) => m[1]!.trim());
      if (keys.length) out.push({ keys, tag: TAG.exec(row)?.[1] ?? null });
    }
  }
  if (frozen) rowsCache.set(o, out);
  return out;
}

/**
 * The number of every equation label in the deck: `\label{key}` → "3" (or the `\tag` text). The first
 * use of a label wins; `duplicates` lists labels used again.
 */
export function equationNumbers(deck: Pick<Deck, 'slides'>): { labels: Map<string, string>; duplicates: string[] } {
  const labels = new Map<string, string>();
  const duplicates: string[] = [];
  const seen = new Set<string>();
  let n = 0;
  for (const slide of visibleSlides(deck)) {
    for (const o of walkObjects(slideObjects(deck, slide))) {
      // An inherited object is the same equation on every step of its frame.
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      for (const row of labelRows(o)) {
        const number = row.tag ?? String(++n);
        for (const k of row.keys) {
          if (labels.has(k)) duplicates.push(k);
          else labels.set(k, number);
        }
      }
    }
  }
  return { labels, duplicates };
}

const cache = new WeakMap<object, ReturnType<typeof equationNumbers>>();

/** `equationNumbers(deck)`, cached per slide list (decks are immutable). */
export function equationIndex(deck: Pick<Deck, 'slides'>): ReturnType<typeof equationNumbers> {
  let m = cache.get(deck.slides);
  if (!m) cache.set(deck.slides, (m = equationNumbers(deck)));
  return m;
}

/** The number of every equation label in the deck (see `equationNumbers`). */
export function equationLabels(deck: Pick<Deck, 'slides'>): Map<string, string> {
  return equationIndex(deck).labels;
}

/** The label keys an object refers to: `ref` nodes in its text and `\eqref`/`\ref` in its equations. */
export function objectRefs(o: SlideObject): string[] {
  const out: string[] = [];
  const visit = (n: RichNode) => {
    if (n.type === 'ref') out.push(String(n.attrs?.['key'] ?? ''));
    if (n.type === 'inlineMath' || n.type === 'displayMath')
      for (const m of String(n.attrs?.['latex'] ?? '').matchAll(/\\(?:eq)?ref\{([^{}]+)\}/g)) out.push(m[1]!.trim());
    n.content?.forEach(visit);
  };
  objectDocs(o).forEach(visit);
  return out;
}

/** What a reference to `key` shows: its number, or "??" (LaTeX's mark for an unknown label). */
export function refText(key: string, labels: ReadonlyMap<string, string>, paren: boolean): string {
  const n = labels.get(key.trim()) ?? '??';
  return paren ? `(${n})` : n;
}

/**
 * The TeX MathJax draws for an equation: in display math a row's `\label` becomes `\tag{n}` (unless
 * it has a `\tag`); labels in inline math go; `\eqref` and `\ref` become their numbers.
 */
export function equationTeX(latex: string, display: boolean, labels: ReadonlyMap<string, string>): string {
  if (!latex.includes('\\label') && !latex.includes('ref{')) return latex;
  let out = latex;
  if (out.includes('\\label')) {
    out = rows(out)
      .map((row) => {
        if (!display || row === '\\\\' || !row.match(LABEL)) return row.replace(LABEL, '');
        const keys = [...row.matchAll(LABEL)].map((m) => m[1]!.trim());
        const stripped = row.replace(LABEL, '');
        return TAG.test(row) ? stripped : `${stripped}\\tag{${labels.get(keys[0]!) ?? '??'}}`;
      })
      .join('');
  }
  return out.replace(/\\(eqref|ref)\{([^{}]+)\}/g, (_m, kind: string, key: string) => `\\text{${refText(key, labels, kind === 'eqref')}}`);
}

/**
 * TeX typed into an equation's field without the math delimiters around it (M28): `$x$`, `$$x$$`,
 * `\(x\)` and `\[x\]` become `x`. Anything else is left as typed.
 */
export function stripMathDelimiters(tex: string): string {
  const t = tex.trim();
  for (const [open, close] of [['$$', '$$'], ['\\[', '\\]'], ['\\(', '\\)'], ['$', '$']] as const) {
    if (t.length > open.length + close.length && t.startsWith(open) && t.endsWith(close)) {
      const inner = t.slice(open.length, t.length - close.length);
      // `$a$ and $b$` is two pieces of math, not one wrapped in dollars.
      if (open === '$' && inner.includes('$')) return tex;
      return inner.trim();
    }
  }
  return tex;
}
