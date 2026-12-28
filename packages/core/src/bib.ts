/**
 * Citations (SCOPE §6.2/§6.4, decisions 0014 and 0021): a BibTeX reader, the two built-in styles
 * `author-year-footer` and `numeric`, and CSL styles through `csl.ts`. Pure: the bibliography text
 * comes from `core/node`.
 */
import type { Deck, RichNode } from './schema.ts';
import { slideObjects, visibleSlides } from './inherit.ts';
import { walkObjects } from './schema.ts';
import { objectDocs } from './textHost.ts';
import { CSL_STYLE_NAMES, cslFormatter, cslStyleXml, type CiteItem, type CslFormatter } from './csl.ts';

export interface BibEntry {
  /** Entry type, lower case: `article`, `inproceedings`, `misc`, … */
  type: string;
  /** Field values with TeX markup turned into plain text (braces, accents, dashes). */
  fields: Record<string, string>;
}

export type Bibliography = Record<string, BibEntry>;

/**
 * The entry for `key`, or undefined. Only the bibliography's own, well-formed entries: a deck can
 * cite `constructor` or `toString`, and a deck's `snapshots/project.json` is not validated
 * (v1 review, second round).
 */
export function bibEntry(bib: Bibliography, key: string): BibEntry | undefined {
  if (!Object.hasOwn(bib, key)) return undefined;
  const e = bib[key];
  return e && typeof e === 'object' && e.fields && typeof e.fields === 'object' ? e : undefined;
}

/** ComboDeck's own styles; a project may also name a CSL style (`CSL_STYLE_NAMES`) or a `.csl` file. */
export const CITE_STYLES = ['author-year-footer', 'numeric'] as const;
export type CiteStyle = (typeof CITE_STYLES)[number];

/** Whether `name` is a style ComboDeck knows by name. */
export const isKnownCiteStyle = (name: string): boolean => (CITE_STYLES as readonly string[]).includes(name) || (CSL_STYLE_NAMES as readonly string[]).includes(name);

const ACCENTS: Record<string, Record<string, string>> = {
  '"': { a: 'ä', o: 'ö', u: 'ü', e: 'ë', i: 'ï', A: 'Ä', O: 'Ö', U: 'Ü', y: 'ÿ' },
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', N: 'Ñ' },
  c: { c: 'ç', C: 'Ç', s: 'ş' },
  v: { c: 'č', s: 'š', z: 'ž', r: 'ř', e: 'ě', C: 'Č', S: 'Š', Z: 'Ž' },
  u: { a: 'ă', g: 'ğ' },
  H: { o: 'ő', u: 'ű' },
};
const SYMBOLS: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', '&': '&', '%': '%', _: '_', '#': '#', $: '$' };

/** A BibTeX field value as plain text: accents, dashes and ties converted, braces dropped. */
export function texToText(s: string): string {
  return s
    .replace(/\\([`'^"~=.]|[cvuH](?=[\s{]))\s*\{?\\?([A-Za-z])\}?/g, (m, acc: string, ch: string) => ACCENTS[acc]?.[ch] ?? ch)
    .replace(/\\(ss|ae|AE|aa|AA|o|O|l|L|i)\b\s?|\\([&%_#$])/g, (m, w?: string, p?: string) => SYMBOLS[w ?? p ?? ''] ?? m)
    .replace(/\\(?:textit|textbf|emph|textsc|texttt|mathrm|text)\s*/g, '')
    .replace(/\\(La)?TeX\b\s?/g, (m, la?: string) => (la ? 'LaTeX' : 'TeX'))
    .replace(/---/g, '\u2014')
    .replace(/--/g, '\u2013')
    .replace(/~/g, '\u00a0')
    .replace(/[{}]/g, '')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim();
}

/** Read a `.bib` file. Unreadable entries are skipped; `@string` abbreviations are expanded. */
export function parseBib(text: string): Bibliography {
  const out: Bibliography = {};
  const strings: Record<string, string> = { jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June', jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December' };
  let i = 0;
  const n = text.length;
  const skipSpace = () => {
    while (i < n && /\s/.test(text[i]!)) i++;
  };
  /** A braced or quoted value, or a bare word/number, with `#` concatenation. */
  const value = (): string => {
    const parts: string[] = [];
    for (;;) {
      skipSpace();
      const c = text[i];
      if (c === '{') {
        let depth = 0;
        const start = i;
        for (; i < n; i++) {
          if (text[i] === '\\') i++;
          else if (text[i] === '{') depth++;
          else if (text[i] === '}' && --depth === 0) break;
        }
        parts.push(text.slice(start + 1, i));
        i++;
      } else if (c === '"') {
        let depth = 0;
        const start = ++i;
        for (; i < n; i++) {
          if (text[i] === '\\') i++;
          else if (text[i] === '{') depth++;
          else if (text[i] === '}') depth--;
          else if (text[i] === '"' && depth === 0) break;
        }
        parts.push(text.slice(start, i));
        i++;
      } else {
        const m = /^[^\s,#})]+/.exec(text.slice(i));
        const word = m ? m[0] : '';
        i += word.length;
        parts.push(strings[word.toLowerCase()] ?? word);
      }
      skipSpace();
      if (text[i] === '#') {
        i++;
        continue;
      }
      return parts.join('');
    }
  };
  while (i < n) {
    const at = text.indexOf('@', i);
    if (at < 0) break;
    i = at + 1;
    const typeMatch = /^([A-Za-z]+)\s*([{(])/.exec(text.slice(i));
    if (!typeMatch) continue;
    const type = typeMatch[1]!.toLowerCase();
    i += typeMatch[0].length;
    const close = typeMatch[2] === '{' ? '}' : ')';
    if (type === 'comment' || type === 'preamble') {
      // Skip to the matching close.
      let depth = 1;
      for (; i < n && depth > 0; i++) {
        if (text[i] === '{' || text[i] === '(') depth++;
        else if (text[i] === '}' || text[i] === ')') depth--;
      }
      continue;
    }
    if (type === 'string') {
      skipSpace();
      const m = /^([A-Za-z][\w-]*)\s*=/.exec(text.slice(i));
      if (!m) continue;
      i += m[0].length;
      strings[m[1]!.toLowerCase()] = value();
      skipSpace();
      if (text[i] === close) i++;
      continue;
    }
    skipSpace();
    const keyMatch = /^([^\s,{}]+)\s*,/.exec(text.slice(i));
    if (!keyMatch) continue;
    const key = keyMatch[1]!;
    i += keyMatch[0].length;
    const fields: Record<string, string> = {};
    for (;;) {
      skipSpace();
      if (i >= n || text[i] === close) {
        i++;
        break;
      }
      const f = /^([A-Za-z][\w:.-]*)\s*=/.exec(text.slice(i));
      if (!f) {
        // Malformed: skip to the next field or the end of the entry.
        while (i < n && text[i] !== ',' && text[i] !== close && text[i] !== '@') i++;
        if (text[i] === ',') i++;
        if (text[i] === '@' || text[i] === undefined) break;
        continue;
      }
      i += f[0].length;
      fields[f[1]!.toLowerCase()] = texToText(value());
      skipSpace();
      if (text[i] === ',') i++;
    }
    out[key] = { type, fields };
  }
  return out;
}

/** Family names of the authors (or editors) of an entry. */
export function authorNames(e: BibEntry): string[] {
  const list = e.fields['author'] ?? e.fields['editor'] ?? '';
  if (!list.trim()) return [];
  return list
    .split(/\s+and\s+/)
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => {
      if (a.includes(',')) return a.split(',')[0]!.trim();
      const words = a.split(/\s+/);
      // "Ludwig van Beethoven": keep lower-case particles with the family name.
      let k = words.length - 1;
      while (k > 0 && /^[a-z]/.test(words[k - 1]!)) k--;
      return words.slice(k).join(' ');
    });
}

const year = (e: BibEntry) => e.fields['year'] ?? (e.fields['date']?.slice(0, 4) || 'n.d.');

/** "Smith", "Smith & Lee", "Smith et al." */
function shortAuthors(e: BibEntry): string {
  const names = authorNames(e);
  if (names.length === 0) return e.fields['title']?.split(' ').slice(0, 3).join(' ') ?? '?';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]} et al.`;
}

function venue(e: BibEntry): string {
  return e.fields['journal'] ?? e.fields['booktitle'] ?? e.fields['publisher'] ?? e.fields['howpublished'] ?? e.fields['eprint'] ?? '';
}

export interface CitationScheme {
  /** A built-in style, or `csl` (then `csl` formats). */
  style: CiteStyle | 'csl';
  bib: Bibliography;
  /** Numeric style: the number of each key, by first citation in the deck. */
  numbers: Map<string, number>;
  csl?: CslFormatter;
}

/** A citation's optional notes: `\cite[see][p. 3]{key}` has prefix "see" and locator "p. 3". */
export interface CiteNotes {
  locator?: string | undefined;
  prefix?: string | undefined;
}

/**
 * The inline label of a citation of `keys`, e.g. "(Smith et al., 2020; Lee, 2019)" or "[1, 3]". A
 * locator goes with the last key ("[1, p. 3]"), a prefix before the first.
 */
export function citeLabel(keys: readonly string[], s: CitationScheme, notes: CiteNotes = {}): string {
  if (s.csl) {
    const items: CiteItem[] = keys.map((key, i) => ({ key, ...(i === keys.length - 1 && notes.locator ? { locator: notes.locator } : {}), ...(i === 0 && notes.prefix ? { prefix: notes.prefix } : {}) }));
    return s.csl.cite(items);
  }
  const pre = notes.prefix ? `${notes.prefix} ` : '';
  const loc = notes.locator ? `, ${notes.locator}` : '';
  if (s.style === 'numeric') return `[${pre}${keys.map((k) => (s.numbers.get(k) ?? '?')).join(', ')}${loc}]`;
  return `(${pre}${keys.map((k) => ((e) => (e ? `${shortAuthors(e)}, ${year(e)}` : `${k}?`))(bibEntry(s.bib, k))).join('; ')}${loc})`;
}

/** Whether the style puts each slide's references in a footer (author-year styles; numeric ones use a references slide). */
export function footerCitations(s: CitationScheme): boolean {
  return s.csl ? !s.csl.numeric : s.style === 'author-year-footer';
}

const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** References as HTML, for a footer (`keys`) or the references list (every cited key), in the style's order. */
export function referencesHtml(s: CitationScheme, cited: readonly string[], keys?: readonly string[]): { key: string; html: string }[] {
  if (s.csl) return s.csl.references(keys);
  const list = (keys ?? cited).map((k) => ({ key: k, html: escapeHtml(referenceText(k, s)) }));
  // The references list: numbered in citation order, author-year alphabetically.
  if (!keys && s.style !== 'numeric') list.sort((a, b) => a.html.localeCompare(b.html));
  return list;
}

/** A one-line reference for a footer or the references list. */
export function referenceText(key: string, s: CitationScheme): string {
  const e = bibEntry(s.bib, key);
  if (!e) return s.style === 'numeric' ? `[${s.numbers.get(key) ?? '?'}] ${key}: not in the bibliography` : `${key}: not in the bibliography`;
  const title = e.fields['title'] ?? '';
  const where = venue(e);
  const authors = authorNames(e);
  const who = authors.length > 3 ? `${authors.slice(0, 3).join(', ')} et al.` : authors.join(', ');
  if (s.style === 'numeric') return `[${s.numbers.get(key) ?? '?'}] ${who}. ${title}.${where ? ` ${where},` : ''} ${year(e)}.`;
  return `${shortAuthors(e)} (${year(e)}). ${title}.${where ? ` ${where}.` : ''}`;
}

/** Keys cited in a rich-text node, in order (repeats kept). */
export function citeKeys(node: RichNode, out: string[] = []): string[] {
  if (node.type === 'cite') {
    const keys = node.attrs?.['keys'];
    if (Array.isArray(keys)) for (const k of keys) if (typeof k === 'string') out.push(k);
  }
  for (const c of node.content ?? []) citeKeys(c, out);
  return out;
}

const docKeys = new WeakMap<RichNode, string[]>();

/** `citeKeys(doc)`, cached per frozen document, so an edit rescans only the text it changed (M27). */
function docCiteKeys(doc: RichNode): string[] {
  const frozen = Object.isFrozen(doc);
  let keys = frozen ? docKeys.get(doc) : undefined;
  if (!keys) {
    keys = citeKeys(doc);
    if (frozen) docKeys.set(doc, keys);
  }
  return keys;
}

/** Keys cited on a slide (its own and inherited objects), first citation first, no repeats. */
export function slideCitations(deck: Pick<Deck, 'slides'>, slide: Deck['slides'][number]): string[] {
  const keys: string[] = [];
  for (const o of walkObjects(slideObjects(deck, slide))) for (const doc of objectDocs(o)) keys.push(...docCiteKeys(doc));
  return [...new Set(keys)];
}

/** Keys cited in the deck's visible slides, by first citation (the numeric style's order). */
export function deckCitations(deck: Pick<Deck, 'slides'>): string[] {
  const keys: string[] = [];
  for (const slide of visibleSlides(deck)) keys.push(...slideCitations(deck, slide));
  return [...new Set(keys)];
}

/** The scheme for a deck: its style (unknown styles fall back to author-year) and numbering. */
export function citationScheme(deck: Pick<Deck, 'slides'>, bib: Bibliography, style: string | undefined): CitationScheme {
  const cited = deckCitations(deck);
  const numbers = new Map(cited.map((k, i) => [k, i + 1]));
  const xml = cslStyleXml(style);
  if (xml) {
    try {
      return { style: 'csl', bib, numbers, csl: cslFormatter(xml, bib, cited) };
    } catch {
      // An unusable style falls back to the built-in author-year style (`check` reports it).
    }
  }
  return { style: style === 'numeric' ? 'numeric' : 'author-year-footer', bib, numbers };
}

/** A citation node's notes (`attrs.locator`, `attrs.prefix`). */
export function citeNotes(node: RichNode): CiteNotes {
  const a = node.attrs ?? {};
  return { ...(typeof a['locator'] === 'string' && a['locator'] ? { locator: a['locator'] } : {}), ...(typeof a['prefix'] === 'string' && a['prefix'] ? { prefix: a['prefix'] } : {}) };
}

/** A citation node for `keys`, with optional notes. */
export function citeNode(keys: string[], notes: CiteNotes = {}): RichNode {
  return { type: 'cite', attrs: { keys, ...citeNotes({ type: 'cite', attrs: { ...notes } }) } };
}

