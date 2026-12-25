/**
 * Markdown in (SCOPE §6.11, decision 0017): the string form of text content, as scripts, agents,
 * the SDK and paste write it. A slide-sized dialect:
 *
 * - Each line is its own paragraph (slides rarely soft-wrap; a blank line is an empty paragraph).
 * - `#`, `##`, `###` headings; `-`, `*`, `+` bullets and `1.` / `1)` numbered items, nested by
 *   indenting two spaces (or a tab) per level.
 * - `**bold**` / `__bold__`, `*italic*` / `_italic_`, `~~strike~~`, `` `code` ``, `^sup^`, `~sub~`,
 *   `[text](url)` (the text is kept), `$math$`, a line `$$…$$` (or `$$` lines around a block) for
 *   display math, `\cite{key}`, `\eqref{label}`, and `\` before punctuation for a literal character.
 * - Fields: `{slideNumber}`, `{slideCount}`, `{title}`, `{section}`.
 * - A line `{agenda}` lists the deck's sections (decision 0021).
 * - Alerts (decision 0021): `\alert{text}`, `[text]{.alert}`, and from a build step on
 *   `\alert<2>{text}` or `[text]{alert=2}`.
 * - Attributes: `[text]{color=accent1 size=24 font=mono}` styles a span; a line ending in
 *   `{align=center}` (left, center, right, justify) aligns its paragraph.
 *
 * Plain text without Markdown comes out as one paragraph per line, as before.
 */
import { CITE_COMMAND, FIELD_KINDS, REF_COMMAND, fieldNode, mergeTextRuns, splitCites, type FieldKind } from './richtext.ts';
import type { RichDoc, RichMark, RichNode } from './schema.ts';

const ALIGNS = new Set(['left', 'center', 'right', 'justify']);

/** Rich text from Markdown (see the module comment for the dialect). */
export function markdownToDoc(text: string): RichDoc {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: RichNode[] = [];
  // Open lists, outermost first: the list node and its indent level.
  let lists: { node: RichNode; level: number; ordered: boolean }[] = [];
  const closeLists = () => {
    lists = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    // Display math: one line `$$…$$`, or a block between `$$` lines.
    const one = /^\s*\$\$(.+)\$\$\s*$/.exec(raw);
    if (one) {
      closeLists();
      blocks.push({ type: 'displayMath', attrs: { latex: one[1]!.trim() } });
      continue;
    }
    if (/^\s*\$\$\s*$/.test(raw)) {
      const end = lines.findIndex((l, j) => j > i && /^\s*\$\$\s*$/.test(l));
      if (end > i) {
        closeLists();
        blocks.push({ type: 'displayMath', attrs: { latex: lines.slice(i + 1, end).join('\n').trim() } });
        i = end;
        continue;
      }
    }
    // An agenda: the deck's sections (decision 0021).
    if (/^\s*\{agenda\}\s*$/.test(raw)) {
      closeLists();
      blocks.push({ type: 'agenda' });
      continue;
    }
    // A code fence inside one text box: its lines in monospace (decision 0022; on a slide it is a code listing).
    const fence = /^\s*(`{3,}|~{3,})/.exec(raw);
    if (fence) {
      const end = lines.findIndex((l, j) => j > i && l.trim().startsWith(fence[1]!) && l.trim().replace(/[`~]/g, '') === '');
      if (end > i) {
        closeLists();
        for (const l of lines.slice(i + 1, end)) blocks.push(l ? { type: 'paragraph', content: [{ type: 'text', text: l, marks: [{ type: 'code' }] }] } : { type: 'paragraph' });
        i = end;
        continue;
      }
    }
    const { body, attrs } = lineAttributes(raw);
    const heading = /^(#{1,3})\s+(.*)$/.exec(body);
    if (heading) {
      closeLists();
      blocks.push(block('heading', { level: heading[1]!.length, ...attrs }, heading[2]!));
      continue;
    }
    const item = /^(\s*)([-*+]|(\d{1,9})[.)])\s+(.*)$/.exec(body);
    if (item) {
      const level = indentLevel(item[1]!);
      const ordered = item[3] !== undefined;
      // Close deeper lists, and a list of the other kind at this level.
      while (lists.length && (lists.at(-1)!.level > level || (lists.at(-1)!.level === level && lists.at(-1)!.ordered !== ordered))) lists.pop();
      let list = lists.at(-1);
      if (!list || list.level < level) {
        const node: RichNode = { type: ordered ? 'orderedList' : 'bulletList', content: [], ...(ordered && item[3] !== '1' ? { attrs: { start: Number(item[3]) } } : {}) };
        if (list) {
          // Nested: inside the last item of the enclosing list.
          const parent = list.node.content!.at(-1)!;
          parent.content!.push(node);
        } else blocks.push(node);
        list = { node, level, ordered };
        lists.push(list);
      }
      list.node.content!.push({ type: 'listItem', content: [block('paragraph', attrs, item[4]!)] });
      continue;
    }
    closeLists();
    blocks.push(block('paragraph', attrs, body));
  }
  return mergeTextRuns({ type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] });
}

function indentLevel(ws: string): number {
  let n = 0;
  for (const c of ws) n += c === '\t' ? 2 : 1;
  return Math.floor(n / 2);
}

/** A trailing `{align=center}` on a line. */
function lineAttributes(line: string): { body: string; attrs: Record<string, unknown> } {
  const m = /\s*\{([^{}]*)\}\s*$/.exec(line);
  // `[text]{…}` at the end of a line is a span, not the line's attributes.
  if (!m || line[m.index - 1] === ']') return { body: line, attrs: {} };
  const align = parseAttrs(m[1]!)['align'];
  if (!align || !ALIGNS.has(align)) return { body: line, attrs: {} };
  return { body: line.slice(0, m.index), attrs: { textAlign: align } };
}

function parseAttrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([A-Za-z]+)\s*=\s*("([^"]*)"|[^\s]+)/g)) out[m[1]!.toLowerCase()] = m[3] ?? m[2]!;
  return out;
}

function block(type: string, attrs: Record<string, unknown>, text: string): RichNode {
  const content = inline(text, []);
  return { type, ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) };
}

const PUNCT = /[\\`*_{}[\]()#+\-.!|~^$<>]/;

/** Index of the closing `delim` at or after `from`, skipping math, code and escapes; -1 if none. */
function findClose(s: string, from: number, delim: string, check?: (at: number) => boolean): number {
  for (let i = from; i < s.length; i++) {
    const c = s[i]!;
    if (c === '\\') {
      i++;
      continue;
    }
    if (s.startsWith(delim, i) && (!check || check(i))) return i;
    if (c === '$' && delim !== '$') {
      const end = findClose(s, i + 1, '$');
      if (end > 0) i = end;
    } else if (c === '`' && delim !== '`') {
      const end = s.indexOf('`', i + 1);
      if (end > 0) i = end;
    }
  }
  return -1;
}

const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

const FIELD_AT = new RegExp(`^\\{(${FIELD_KINDS.join('|')})\\}`);
const CITE_AT = new RegExp(`^(?:${CITE_COMMAND.source})`);
const REF_AT = new RegExp(`^(?:${REF_COMMAND.source})`);

/** Inline Markdown with the marks already in force. */
function inline(s: string, marks: RichMark[]): RichNode[] {
  const out: RichNode[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push(...splitCites({ type: 'text', text: buf, ...(marks.length ? { marks } : {}) }));
    buf = '';
  };
  const wrap = (inner: string, mark: RichMark | RichMark[]) => {
    flush();
    out.push(...inline(inner, [...marks, ...(Array.isArray(mark) ? mark : [mark])]));
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    const next = s[i + 1];
    // A citation (notes and all) or an equation reference stays text here; `splitCites` makes the node.
    const cite =
      c === '\\' && next === 'c' ? CITE_AT.exec(s.slice(i)) : c === '\\' && (next === 'r' || next === 'e') ? REF_AT.exec(s.slice(i)) : null;
    if (cite) {
      buf += cite[0];
      i += cite[0].length - 1;
      continue;
    }
    // A field: `{slideNumber}`, `{slideCount}`, `{title}`, `{section}` (decisions 0012, 0021).
    const field = c === '{' ? FIELD_AT.exec(s.slice(i)) : null;
    if (field) {
      flush();
      out.push(fieldNode(field[1] as FieldKind));
      i += field[0].length - 1;
      continue;
    }
    // Beamer's `\alert{…}`, optionally `\alert<2>{…}` or `\alert<2->{…}` (from step 2 on).
    const alert = c === '\\' && next === 'a' ? /^\\alert(?:<(\d+)-?>)?\{/.exec(s.slice(i)) : null;
    if (alert) {
      const close = findClose(s, i + alert[0].length, '}');
      if (close > 0) {
        wrap(s.slice(i + alert[0].length, close), alertMark(alert[1]));
        i = close;
        continue;
      }
    }
    if (c === '\\' && next !== undefined && PUNCT.test(next)) {
      buf += next;
      i++;
      continue;
    }
    // Pandoc's rule: no space just inside the dollars, no digit right after the closing one ("$5 and $10" is text).
    if (c === '$' && !isSpace(next)) {
      const end = findClose(s, i + 1, '$', (at) => !isSpace(s[at - 1]) && !/\d/.test(s[at + 1] ?? ''));
      if (end > i + 1) {
        flush();
        out.push({ type: 'inlineMath', attrs: { latex: s.slice(i + 1, end) } });
        i = end;
        continue;
      }
    }
    if (c === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'text', text: s.slice(i + 1, end), marks: [...marks, { type: 'code' }] });
        i = end;
        continue;
      }
    }
    const pair = s.slice(i, i + 2);
    if ((pair === '**' || pair === '__' || pair === '~~') && !isSpace(s[i + 2])) {
      const end = findClose(s, i + 2, pair, (at) => !isSpace(s[at - 1]) && s[at + 2] !== pair[0] && (pair !== '__' || !isWord(s[at + 2])));
      if (end > i + 2 && (pair !== '__' || !isWord(s[i - 1]))) {
        wrap(s.slice(i + 2, end), { type: pair === '~~' ? 'strike' : 'bold' });
        i = end + 1;
        continue;
      }
    }
    if ((c === '*' || c === '_') && !isSpace(next) && !(c === '_' && isWord(s[i - 1]))) {
      const end = findClose(s, i + 1, c, (at) => !isSpace(s[at - 1]) && s[at + 1] !== c && s[at - 1] !== c && (c !== '_' || !isWord(s[at + 1])));
      if (end > i + 1) {
        wrap(s.slice(i + 1, end), { type: 'italic' });
        i = end;
        continue;
      }
    }
    if ((c === '^' || c === '~') && next !== c && !isSpace(next)) {
      const end = s.indexOf(c, i + 1);
      if (end > i + 1 && !/\s/.test(s.slice(i + 1, end))) {
        wrap(s.slice(i + 1, end), { type: c === '^' ? 'superscript' : 'subscript' });
        i = end;
        continue;
      }
    }
    if (c === '[') {
      const close = findClose(s, i + 1, ']');
      if (close > i) {
        const label = s.slice(i + 1, close);
        const link = /^\(([^()\s]*)\)/.exec(s.slice(close + 1));
        const attrs = /^\{([^{}]*)\}/.exec(s.slice(close + 1));
        if (link) {
          flush();
          out.push(...inline(label, marks));
          i = close + link[0].length;
          continue;
        }
        if (attrs) {
          const style = spanStyle(attrs[1]!);
          if (style.length) {
            wrap(label, style);
            i = close + attrs[0].length;
            continue;
          }
        }
      }
    }
    buf += c;
  }
  flush();
  return out;
}

/** An alert mark (decision 0021), from build step `from` on when given. */
function alertMark(from: string | undefined): RichMark {
  const n = Number(from);
  return from && Number.isInteger(n) && n > 1 ? { type: 'alert', attrs: { from: n } } : { type: 'alert' };
}

/** `[text]{color=… size=… font=…}` as a textStyle mark; `{.alert}` or `{alert=2}` as an alert mark. */
function spanStyle(spec: string): RichMark[] {
  const kv = parseAttrs(spec);
  const marks: RichMark[] = [];
  if (/(^|\s)\.alert(\s|$)/.test(spec)) marks.push(alertMark(undefined));
  else if (kv['alert']) marks.push(alertMark(kv['alert']));
  const attrs: Record<string, string> = {};
  if (kv['color']) attrs['color'] = kv['color'];
  if (kv['size'] && Number.isFinite(Number(kv['size'].replace(/pt$/, '')))) attrs['fontSize'] = `${Number(kv['size'].replace(/pt$/, ''))}pt`;
  if (kv['font']) attrs['fontFamily'] = kv['font'];
  if (Object.keys(attrs).length) marks.push({ type: 'textStyle', attrs });
  return marks;
}
