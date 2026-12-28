/// <reference path="./citeproc.d.ts" />
/**
 * CSL citation styles (decision 0021): citeproc-js formats citations and references in any
 * Citation Style Language style. Eight styles come built in: APA, Vancouver and Harvard from
 * `@citation-js/plugin-csl`, and IEEE, MLA, Chicago (author-date), ACM and Nature from the CSL
 * project's style repository (M24, `csl-styles.json`; each style's XML carries its CC BY-SA 3.0
 * notice). A project can name any `.csl` file. The bibliography is the BibTeX read by `bib.ts`,
 * converted to CSL-JSON here.
 */
import CSL from 'citeproc';
import bundledLocales from '@citation-js/plugin-csl/lib-mjs/locales.json' with { type: 'json' };
import bundledStyles from '@citation-js/plugin-csl/lib-mjs/styles.json' with { type: 'json' };
import moreStyles from './csl-styles.json' with { type: 'json' };
import { bibEntry, type BibEntry, type Bibliography } from './bib.ts';

/** CSL styles built in by name (besides ComboDeck's own `author-year-footer` and `numeric`). */
export const CSL_STYLE_NAMES = ['apa', 'mla', 'chicago', 'ieee', 'acm', 'vancouver', 'harvard1', 'nature'] as const;
const STYLES = { ...(bundledStyles as Record<string, string>), ...(moreStyles as Record<string, string>) };

/** What the style menu calls each built-in style (M24). */
export const CITE_STYLE_LABELS: Record<string, string> = {
  'author-year-footer': 'Author–year, with a footer',
  numeric: 'Numbered',
  apa: 'APA',
  mla: 'MLA',
  chicago: 'Chicago (author–date)',
  ieee: 'IEEE',
  acm: 'ACM',
  vancouver: 'Vancouver',
  harvard1: 'Harvard',
  nature: 'Nature',
};
const LOCALES = bundledLocales as Record<string, string>;

/** The CSL XML for a style name or the XML itself; undefined for ComboDeck's own styles. */
export function cslStyleXml(style: string | undefined): string | undefined {
  if (!style) return undefined;
  if (style.trimStart().startsWith('<')) return style;
  return STYLES[style];
}

/** A style's title, for showing which style is in use: a name, or the `<title>` of CSL XML. */
export function citeStyleTitle(style: string): string {
  if (!style.trimStart().startsWith('<')) return style;
  return /<title>([^<]*)<\/title>/.exec(style)?.[1]?.trim() || 'a CSL style';
}

/** One cited item: its key, an optional locator ("p. 3") and a prefix ("see"). */
export interface CiteItem {
  key: string;
  locator?: string | undefined;
  prefix?: string | undefined;
}

/** CSL locator labels by the abbreviations people type. */
const LOCATOR_LABELS: Record<string, string> = {
  p: 'page', pp: 'page', page: 'page', pages: 'page',
  ch: 'chapter', chap: 'chapter', chapter: 'chapter',
  sec: 'section', section: 'section', '§': 'section', '§§': 'section',
  fig: 'figure', figure: 'figure', figs: 'figure',
  tab: 'table', table: 'table',
  eq: 'equation', eqs: 'equation', equation: 'equation',
  para: 'paragraph', paragraph: 'paragraph', '¶': 'paragraph',
  vol: 'volume', volume: 'volume',
  app: 'appendix', appendix: 'appendix',
  l: 'line', ll: 'line', line: 'line',
  n: 'note', note: 'note',
};

/**
 * A locator as CSL wants it: `{ label, locator }` for "p. 3", "ch. 2" or a bare "12"; text CSL has
 * no label for ("Thm. 3") becomes a suffix instead.
 */
export function parseLocator(text: string): { label: string; locator: string } | { suffix: string } {
  const t = text.trim();
  if (/^\d/.test(t)) return { label: 'page', locator: t };
  const m = /^([A-Za-z§¶]+)\.?\s*(.+)$/.exec(t);
  const label = m ? LOCATOR_LABELS[m[1]!.toLowerCase()] : undefined;
  return label && m ? { label, locator: m[2]!.trim() } : { suffix: `, ${t}` };
}

const TYPES: Record<string, string> = {
  article: 'article-journal',
  inproceedings: 'paper-conference',
  conference: 'paper-conference',
  proceedings: 'book',
  book: 'book',
  inbook: 'chapter',
  incollection: 'chapter',
  phdthesis: 'thesis',
  mastersthesis: 'thesis',
  techreport: 'report',
  report: 'report',
  unpublished: 'manuscript',
  manual: 'book',
  online: 'webpage',
  electronic: 'webpage',
};

/** "Smith, John" or "John van Smith" as CSL's family and given names. */
function cslName(raw: string): Record<string, string> {
  const a = raw.trim();
  if (a.includes(',')) {
    const [family, ...given] = a.split(',');
    return { family: family!.trim(), given: given.join(',').trim() };
  }
  const words = a.split(/\s+/);
  let k = words.length - 1;
  while (k > 0 && /^[a-z]/.test(words[k - 1]!)) k--;
  return k === 0 ? { literal: a } : { family: words.slice(k).join(' '), given: words.slice(0, k).join(' ') };
}

const names = (list: string | undefined) => (list?.trim() ? list.split(/\s+and\s+/).filter((s) => s.trim()).map(cslName) : undefined);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A BibTeX entry as a CSL-JSON item. */
export function bibToCsl(key: string, e: BibEntry): Record<string, unknown> {
  const f = e.fields;
  const item: Record<string, unknown> = { id: key, type: TYPES[e.type] ?? (f['url'] ? 'webpage' : 'document') };
  const author = names(f['author']);
  const editor = names(f['editor']);
  if (author) item['author'] = author;
  if (editor) item['editor'] = editor;
  const set = (csl: string, value: string | undefined) => {
    if (value) item[csl] = value;
  };
  set('title', f['title']);
  set('container-title', f['journal'] ?? f['booktitle'] ?? f['journaltitle']);
  set('publisher', f['publisher'] ?? f['school'] ?? f['institution'] ?? f['organization']);
  set('publisher-place', f['address'] ?? f['location']);
  set('volume', f['volume']);
  set('issue', f['number'] ?? f['issue']);
  set('page', f['pages']?.replace(/\u2013/g, '-'));
  set('edition', f['edition']);
  set('DOI', f['doi']);
  set('URL', f['url']);
  set('note', f['note']);
  if (e.type === 'phdthesis') item['genre'] = 'PhD thesis';
  if (e.type === 'mastersthesis') item['genre'] = "Master's thesis";
  if (f['eprint'] && !f['journal']) item['container-title'] = f['archiveprefix'] ? `${f['archiveprefix']} ${f['eprint']}` : f['eprint'];
  const year = Number.parseInt(f['year'] ?? f['date']?.slice(0, 4) ?? '', 10);
  if (Number.isFinite(year)) {
    const month = f['month'] ? MONTHS.indexOf(f['month'].slice(0, 3).toLowerCase()) + 1 || Number.parseInt(f['month'], 10) : 0;
    item['issued'] = { 'date-parts': [month > 0 ? [year, month] : [year]] };
  }
  return item;
}

/** Formats citations and references for one style and bibliography. */
export interface CslFormatter {
  /** Numeric styles number references by first citation and draw no slide footer. */
  numeric: boolean;
  /** The inline citation, as plain text. */
  cite(items: readonly CiteItem[]): string;
  /** References as HTML (italics kept), in the style's order: every cited key, or just `keys`. */
  references(keys?: readonly string[]): { key: string; html: string }[];
}

interface Engine {
  updateItems(ids: string[]): void;
  setOutputFormat(f: string): void;
  makeCitationCluster(items: Record<string, unknown>[]): string;
  makeBibliography(): [{ entry_ids: string[][] }, string[]] | false;
}

const cache = new WeakMap<Bibliography, Map<string, { engine: Engine; cited: string; refs: Map<string, string>; order: string[] }>>();

const SUPERSCRIPT: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '–': '⁻' };

/** Digits and dashes as Unicode superscripts (other characters unchanged). */
export function superscript(text: string): string {
  return [...text].map((c) => SUPERSCRIPT[c] ?? c).join('');
}

/** Flatten citeproc's entry HTML: drop the wrapping div; margin and body divs become inline. */
function entryHtml(html: string): string {
  return html
    .trim()
    .replace(/^<div class="csl-entry">([\s\S]*)<\/div>$/, '$1')
    .replace(/<div class="csl-left-margin">([\s\S]*?)<\/div>/g, '<span class="csl-left-margin">$1</span> ')
    .replace(/<div class="csl-right-inline">([\s\S]*?)<\/div>/g, '$1')
    .trim();
}

/**
 * A formatter for CSL style `xml`. `cited` (every key the deck cites, first citation first) sets the
 * numbering of numeric styles and what the reference list holds. Engines are cached per
 * bibliography and style.
 */
export function cslFormatter(xml: string, bib: Bibliography, cited: readonly string[]): CslFormatter {
  let byStyle = cache.get(bib);
  if (!byStyle) cache.set(bib, (byStyle = new Map()));
  let entry = byStyle.get(xml);
  if (!entry) {
    const items = new Map<string, Record<string, unknown>>();
    const sys = {
      retrieveLocale: (lang: string) => LOCALES[lang] ?? LOCALES['en-US'],
      retrieveItem: (id: string) => {
        let it = items.get(id);
        if (!it) items.set(id, (it = ((e) => (e ? bibToCsl(id, e) : { id, type: 'document', title: `${id}?` }))(bibEntry(bib, id))));
        return it;
      },
    };
    const engine = new CSL.Engine(sys, xml, 'en-US') as Engine;
    entry = { engine, cited: '', refs: new Map(), order: [] };
    byStyle.set(xml, entry);
  }
  const e = entry;
  const key = cited.join('\u0000');
  if (e.cited !== key) {
    e.engine.updateItems([...cited]);
    e.cited = key;
    e.engine.setOutputFormat('html');
    const bibl = cited.length ? e.engine.makeBibliography() : false;
    e.refs = new Map();
    e.order = [];
    if (bibl) {
      bibl[0].entry_ids.forEach((ids, i) => {
        const id = ids[0]!;
        e.order.push(id);
        e.refs.set(id, entryHtml(bibl[1][i] ?? ''));
      });
    }
  }
  const numeric = /citation-format="(numeric|label)"/.test(xml);
  // A style that raises its citation numbers (Nature): the inline label is text, so use superscript digits.
  const raised = /<citation[\s\S]*?<layout[^>]*vertical-align="sup"/.test(xml);
  return {
    numeric,
    cite(items) {
      e.engine.setOutputFormat('text');
      const list = items.map((it) => {
        const loc = it.locator ? parseLocator(it.locator) : undefined;
        return { id: it.key, ...(loc ?? {}), ...(it.prefix ? { prefix: `${it.prefix} ` } : {}) };
      });
      try {
        const text = e.engine.makeCitationCluster(list);
        return raised ? superscript(text) : text;
      } catch {
        return `(${items.map((i) => i.key).join('; ')})`;
      }
    },
    references(keys) {
      const wanted = keys ?? e.order;
      const set = new Set(wanted);
      return e.order.filter((k) => set.has(k)).map((k) => ({ key: k, html: e.refs.get(k) ?? '' }));
    },
  };
}
