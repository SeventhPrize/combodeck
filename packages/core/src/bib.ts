/**
 * Citations (SCOPE §6.2/§6.4, decision 0014): a BibTeX reader and the two built-in styles,
 * `author-year-footer` and `numeric`. Pure: the bibliography text comes from `core/node`.
 */
import type { Deck, RichNode } from './schema.ts';
import { slideObjects, visibleSlides } from './inherit.ts';
import { walkObjects } from './schema.ts';
import { objectDocs } from './textHost.ts';

export interface BibEntry {
  /** Entry type, lower case: `article`, `inproceedings`, `misc`, … */
  type: string;
  /** Field values with TeX markup turned into plain text (braces, accents, dashes). */
  fields: Record<string, string>;
}

export type Bibliography = Record<string, BibEntry>;

export const CITE_STYLES = ['author-year-footer', 'numeric'] as const;
export type CiteStyle = (typeof CITE_STYLES)[number];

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
  style: CiteStyle;
  bib: Bibliography;
  /** Numeric style: the number of each key, by first citation in the deck. */
  numbers: Map<string, number>;
}

/** The inline label of a citation of `keys`, e.g. "(Smith et al., 2020; Lee, 2019)" or "[1, 3]". */
export function citeLabel(keys: readonly string[], s: CitationScheme): string {
  if (s.style === 'numeric') return `[${keys.map((k) => (s.numbers.get(k) ?? '?')).join(', ')}]`;
  return `(${keys.map((k) => (s.bib[k] ? `${shortAuthors(s.bib[k])}, ${year(s.bib[k])}` : `${k}?`)).join('; ')})`;
}

/** A one-line reference for a footer or the references list. */
export function referenceText(key: string, s: CitationScheme): string {
  const e = s.bib[key];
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

/** Keys cited on a slide (its own and inherited objects), first citation first, no repeats. */
export function slideCitations(deck: Pick<Deck, 'slides'>, slide: Deck['slides'][number]): string[] {
  const keys: string[] = [];
  for (const o of walkObjects(slideObjects(deck, slide))) for (const doc of objectDocs(o)) citeKeys(doc, keys);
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
  const s: CiteStyle = style === 'numeric' ? 'numeric' : 'author-year-footer';
  return { style: s, bib, numbers: new Map(deckCitations(deck).map((k, i) => [k, i + 1])) };
}

/** A citation node for `keys`. */
export function citeNode(keys: string[]): RichNode {
  return { type: 'cite', attrs: { keys } };
}

