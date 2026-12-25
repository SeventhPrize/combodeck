/**
 * Pure operations on rich-text JSON (see `RichNode` in schema.ts), shared by commands, the CLI and
 * the app. They never mutate their input.
 */
import type { RichDoc, RichMark, RichNode } from './schema.ts';

export function emptyDoc(): RichDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

/** One paragraph per line of `text`. */
export function docFromText(text: string): RichDoc {
  const lines = text.split(/\r?\n/);
  return {
    type: 'doc',
    content: lines.map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
  };
}

/**
 * Rich text from plain text with math, the inverse of `plainText`: one paragraph per line,
 * `$…$` is inline math, a line that is only `$$…$$` is display math, and `\$` is a literal dollar.
 * (Full Markdown input comes later, M12.)
 */
export function docFromPlainText(text: string): RichDoc {
  const blocks: RichNode[] = text.split(/\r?\n/).map((line) => {
    const display = /^\s*\$\$(.+)\$\$\s*$/.exec(line);
    if (display) return { type: 'displayMath', attrs: { latex: display[1]!.trim() } };
    const content: RichNode[] = [];
    let buf = '';
    const flush = () => {
      if (buf) content.push({ type: 'text', text: buf });
      buf = '';
    };
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (c === '\\' && line[i + 1] === '$') {
        buf += '$';
        i++;
      } else if (c === '$') {
        const end = line.indexOf('$', i + 1);
        if (end < 0) {
          buf += line.slice(i);
          break;
        }
        flush();
        content.push({ type: 'inlineMath', attrs: { latex: line.slice(i + 1, end) } });
        i = end;
      } else buf += c;
    }
    flush();
    const parts = content.flatMap(splitCites);
    return parts.length ? { type: 'paragraph', content: parts } : { type: 'paragraph' };
  });
  return { type: 'doc', content: blocks };
}

/**
 * `\cite{a, b}` (or `\citep`, `\citet`) in text, with natbib's optional notes: `\cite[p. 3]{a}` (a
 * locator) and `\cite[see][p. 3]{a}` (a prefix, then the locator).
 */
export const CITE_COMMAND = /\\cite[pt]?(?:\[([^\]\n]*)\])?(?:\[([^\]\n]*)\])?\{([^{}]+)\}/g;

/** A citation node from a `CITE_COMMAND` match. */
export function citeFromMatch(m: RegExpMatchArray): RichNode {
  const [first, second, keys] = [m[1], m[2], m[3]!];
  const locator = (second ?? first)?.trim();
  const prefix = second !== undefined ? first?.trim() : undefined;
  return {
    type: 'cite',
    attrs: { keys: keys.split(',').map((k) => k.trim()).filter(Boolean), ...(locator ? { locator } : {}), ...(prefix ? { prefix } : {}) },
  };
}

/** `\eqref{key}` (the number in parentheses) or `\ref{key}` (the bare number) in text (decision 0021). */
export const REF_COMMAND = /\\(eqref|ref)\{([^{}\s]+)\}/g;
export type RefKind = 'eqref' | 'ref';

/** A reference to a labelled equation: `{ type: 'ref', attrs: { key, kind } }`. */
export function refNode(key: string, kind: RefKind = 'eqref'): RichNode {
  return { type: 'ref', attrs: { key, kind } };
}

function splitAt(n: RichNode, re: RegExp, make: (m: RegExpMatchArray) => RichNode): RichNode[] {
  const text = n.text ?? '';
  const out: RichNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ ...n, text: text.slice(last, m.index) });
    out.push(make(m));
    last = m.index + m[0].length;
  }
  if (last === 0) return [n];
  if (last < text.length) out.push({ ...n, text: text.slice(last) });
  return out;
}

/**
 * Split a text run at its `\cite{…}` commands into citation nodes (decision 0014), and at its
 * `\eqref{…}`/`\ref{…}` commands into equation references (decision 0021).
 */
export function splitCites(n: RichNode): RichNode[] {
  if (n.type !== 'text' || !n.text?.includes('\\')) return [n];
  return splitAt(n, CITE_COMMAND, citeFromMatch).flatMap((p) =>
    p.type === 'text' ? splitAt(p, REF_COMMAND, (m) => refNode(m[2]!, m[1] as RefKind)) : [p],
  );
}

/**
 * Pandoc-style dollar math inside typed text: no space just inside either dollar, the opening one
 * not escaped or doubled, the closing one not followed by a digit. "$5 and $10" stays text.
 */
const DOLLAR_MATH = /(^|[^\\$])\$([^\s$](?:[^$\n]*[^\s$\\])?)\$(?!\d)/g;
/** A paragraph that is only `$$…$$`. */
const DOLLAR_DISPLAY = /^\s*\$\$([^$]+)\$\$\s*$/;

/** Split one text run at its `$…$` spans into text and inline-math nodes (marks stay on the text). */
function splitDollarMath(n: RichNode): RichNode[] {
  const text = n.text ?? '';
  const out: RichNode[] = [];
  let last = 0;
  const run = (s: string) => {
    if (s) out.push({ ...n, text: s });
  };
  for (const m of text.matchAll(DOLLAR_MATH)) {
    const start = m.index + m[1]!.length;
    run(text.slice(last, start));
    out.push({ type: 'inlineMath', attrs: { latex: m[2]! } });
    last = m.index + m[0].length;
  }
  if (last === 0) return [n];
  run(text.slice(last));
  return out;
}

/**
 * Turn dollar math still typed out as text into equations: `$…$` runs become inline math and a
 * paragraph that is only `$$…$$` becomes display math. The editor converts as you type the closing
 * dollar; this catches the rest (text edited into shape, pasted text) when editing ends.
 */
export function convertDollarMath(doc: RichDoc): RichDoc {
  let changed = false;
  const next = mapDoc(doc, (n) => {
    if (n.type === 'paragraph' && n.content?.length && n.content.every((c) => c.type === 'text')) {
      const display = DOLLAR_DISPLAY.exec(n.content.map((c) => c.text ?? '').join(''));
      if (display) {
        changed = true;
        return { type: 'displayMath', attrs: { latex: display[1]!.trim() } };
      }
    }
    if (!n.content?.some((c) => c.type === 'text' && c.text?.includes('$'))) return n;
    let split = false;
    const content = n.content.flatMap((c) => {
      if (c.type !== 'text') return [c];
      const parts = splitDollarMath(c);
      if (parts[0] !== c) split = true;
      return parts;
    });
    if (!split) return n;
    changed = true;
    return { ...n, content };
  });
  return changed ? next : doc;
}

const BLOCKS = new Set(['paragraph', 'heading', 'listItem', 'displayMath']);

/**
 * What a `field` node shows (decision 0012): the frame number, the frame count, the deck title, or
 * the title of the slide's section (decision 0021).
 */
export const FIELD_KINDS = ['slideNumber', 'slideCount', 'title', 'section'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** A rich-text field node, e.g. `{ type: 'field', attrs: { kind: 'slideNumber' } }`. */
export function fieldNode(kind: FieldKind): RichNode {
  return { type: 'field', attrs: { kind } };
}

/** An agenda block: the deck's sections as a list, the slide's own section stressed (decision 0021). */
export function agendaNode(): RichNode {
  return { type: 'agenda' };
}

/** True when the document shows nothing: no text, math or fields (empty paragraphs only). */
export function isEmptyDoc(node: RichNode): boolean {
  if (node.type === 'text') return !node.text;
  if (node.type === 'inlineMath' || node.type === 'displayMath' || node.type === 'field' || node.type === 'cite' || node.type === 'ref' || node.type === 'agenda') return false;
  return (node.content ?? []).every(isEmptyDoc);
}

/** The text a reader sees, with blocks on separate lines and math as `$…$`. */
export function plainText(node: RichNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'inlineMath') return `$${String(node.attrs?.['latex'] ?? '')}$`;
  if (node.type === 'displayMath') return `$$${String(node.attrs?.['latex'] ?? '')}$$`;
  if (node.type === 'field') return `{${String(node.attrs?.['kind'] ?? 'field')}}`;
  if (node.type === 'agenda') return '{agenda}';
  if (node.type === 'ref') return `\\${node.attrs?.['kind'] === 'ref' ? 'ref' : 'eqref'}{${String(node.attrs?.['key'] ?? '')}}`;
  if (node.type === 'cite') {
    const a = node.attrs ?? {};
    const notes = typeof a['prefix'] === 'string' ? `[${a['prefix']}][${String(a['locator'] ?? '')}]` : typeof a['locator'] === 'string' ? `[${a['locator']}]` : '';
    return `\\cite${notes}{${(Array.isArray(a['keys']) ? (a['keys'] as unknown[]) : []).join(',')}}`;
  }
  const parts = (node.content ?? []).map(plainText);
  if (node.type === 'doc' || node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'listItem') {
    return parts.filter((p) => p !== '').join('\n');
  }
  return parts.join('');
}

/** Rebuild the tree bottom-up with `f` applied to every node. */
export function mapNodes(node: RichNode, f: (n: RichNode) => RichNode): RichNode {
  const content = node.content?.map((c) => mapNodes(c, f));
  return f(content ? { ...node, content } : node);
}

export function mapDoc(doc: RichDoc, f: (n: RichNode) => RichNode): RichDoc {
  return mapNodes(doc, f) as RichDoc;
}

/**
 * The equation a paragraph shows as display math (decision 0020): its only content is one inline
 * equation (spaces aside) that is not marked `inline: true`. Null otherwise.
 */
export function autoDisplayMath(paragraph: RichNode): RichNode | null {
  if (paragraph.type !== 'paragraph' || !paragraph.content) return null;
  let math: RichNode | null = null;
  for (const c of paragraph.content) {
    if (c.type === 'text' && !(c.text ?? '').trim()) continue;
    if (c.type !== 'inlineMath' || math) return null;
    math = c;
  }
  return math && math.attrs?.['inline'] !== true ? math : null;
}

/** Every TeX source in the document, with whether it is display math and rendered with full LaTeX. */
export function collectMath(
  node: RichNode,
  out: { latex: string; display: boolean; full?: boolean }[] = [],
  /** False for table cells, where an equation alone in its paragraph stays inline. */
  autoDisplay = true,
): { latex: string; display: boolean; full?: boolean }[] {
  const auto = autoDisplay ? autoDisplayMath(node) : null;
  if (node.type === 'inlineMath' || node.type === 'displayMath') {
    out.push({ latex: String(node.attrs?.['latex'] ?? ''), display: node.type === 'displayMath', ...(node.attrs?.['full'] === true ? { full: true } : {}) });
  }
  for (const c of node.content ?? []) {
    if (c === auto) out.push({ latex: String(c.attrs?.['latex'] ?? ''), display: true, ...(c.attrs?.['full'] === true ? { full: true } : {}) });
    else collectMath(c, out, autoDisplay);
  }
  return out;
}

const sameMarks = (a: RichNode, b: RichNode): boolean => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

/** Join neighbouring text runs that carry the same marks. */
export function mergeTextRuns(doc: RichDoc): RichDoc {
  return mapDoc(doc, (n) => {
    if (!n.content?.some((c, i) => i > 0 && c.type === 'text' && n.content![i - 1]!.type === 'text')) return n;
    const content: RichNode[] = [];
    for (const c of n.content) {
      const prev = content.at(-1);
      if (prev && prev.type === 'text' && c.type === 'text' && sameMarks(prev, c)) {
        content[content.length - 1] = { ...prev, text: (prev.text ?? '') + (c.text ?? '') };
      } else content.push(c);
    }
    return { ...n, content };
  });
}

/**
 * Remove marks of the given types, and the given `textStyle` attributes (dropping a `textStyle`
 * mark left with none), so box-level style shows through.
 */
export function stripMarks(doc: RichDoc, types: readonly string[], textStyleAttrs: readonly string[] = []): RichDoc {
  const drop = new Set(types);
  return mergeTextRuns(mapDoc(doc, (n) => {
    if (!n.marks) return n;
    const marks: RichMark[] = [];
    for (const m of n.marks) {
      if (drop.has(m.type)) continue;
      if (m.type === 'textStyle' && textStyleAttrs.length && m.attrs) {
        const attrs = Object.fromEntries(Object.entries(m.attrs).filter(([k, v]) => !textStyleAttrs.includes(k) && v != null));
        if (Object.keys(attrs).length) marks.push({ ...m, attrs });
        continue;
      }
      marks.push(m);
    }
    const { marks: _old, ...rest } = n;
    return marks.length ? { ...rest, marks } : rest;
  }));
}

/** Remove per-paragraph alignment so the box's alignment applies. */
export function clearParagraphAlign(doc: RichDoc): RichDoc {
  return mapDoc(doc, (n) => {
    if ((n.type !== 'paragraph' && n.type !== 'heading') || !n.attrs || !('textAlign' in n.attrs)) return n;
    const { textAlign: _a, ...attrs } = n.attrs;
    const { attrs: _old, ...rest } = n;
    return Object.keys(attrs).length ? { ...rest, attrs } : rest;
  });
}

export type ListKind = 'bullet' | 'ordered' | 'none';

/** Paragraph-like blocks of the document in order, lists flattened (nesting is lost). */
function flatBlocks(nodes: readonly RichNode[]): RichNode[] {
  const out: RichNode[] = [];
  for (const n of nodes) {
    if (n.type === 'bulletList' || n.type === 'orderedList' || n.type === 'listItem') out.push(...flatBlocks(n.content ?? []));
    else out.push(n);
  }
  return out;
}

/** Make every paragraph of the box one list (or no list). */
export function setList(doc: RichDoc, kind: ListKind): RichDoc {
  const blocks = flatBlocks(doc.content);
  if (kind === 'none') return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
  const items = blocks.map((b) => ({ type: 'listItem', content: [b.type === 'heading' ? { ...b, type: 'paragraph' } : b] }));
  return { type: 'doc', content: [{ type: kind === 'bullet' ? 'bulletList' : 'orderedList', content: items }] };
}

/** The list kind if the whole document is one list. */
export function listKind(doc: RichDoc): ListKind {
  if (doc.content.length !== 1) return 'none';
  const t = doc.content[0]!.type;
  return t === 'bulletList' ? 'bullet' : t === 'orderedList' ? 'ordered' : 'none';
}

/**
 * Tidy a document coming from the editor: drop null/undefined attributes, empty `attrs` objects
 * and `textStyle` marks left with no attributes, so the file holds only what was set.
 */
export function compactDoc(doc: RichDoc): RichDoc {
  const clean = (attrs: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
    if (!attrs) return undefined;
    const kept = Object.entries(attrs).filter(([, v]) => v !== null && v !== undefined);
    return kept.length ? Object.fromEntries(kept) : undefined;
  };
  return mergeTextRuns(mapDoc(doc, (n) => {
    const { attrs: rawAttrs, marks: rawMarks, ...rest } = n;
    const out: RichNode = { ...rest };
    const attrs = clean(rawAttrs);
    if (attrs && n.type === 'orderedList' && attrs['start'] === 1) delete attrs['start']; // the default
    if (attrs && Object.keys(attrs).length) out.attrs = attrs;
    if (rawMarks) {
      const marks: RichMark[] = [];
      for (const m of rawMarks) {
        const a = clean(m.attrs);
        if (m.type === 'textStyle' && !a) continue;
        marks.push(a ? { type: m.type, attrs: a } : { type: m.type });
      }
      if (marks.length) out.marks = marks;
    }
    return out;
  }));
}

/** Whether every text run of the document carries a mark of this type (false if there is no text). */
export function hasMarkEverywhere(doc: RichDoc, type: string): boolean {
  let runs = 0;
  let marked = 0;
  mapDoc(doc, (n) => {
    if (n.type === 'text') {
      runs++;
      if (n.marks?.some((m) => m.type === type)) marked++;
    }
    return n;
  });
  return runs > 0 && runs === marked;
}

/** Add a mark (e.g. `underline`) to every text run, or remove it from all. */
export function setMarkEverywhere(doc: RichDoc, type: string, on: boolean): RichDoc {
  if (!on) return stripMarks(doc, [type]);
  return mapDoc(doc, (n) => {
    if (n.type !== 'text' || n.marks?.some((m) => m.type === type)) return n;
    return { ...n, marks: [...(n.marks ?? []), { type }] };
  });
}

/** List layout of a text box: `indent` (left margin of items) and `hanging` (bullet to text), in pt. */
export interface ListLayout {
  indent?: number | undefined;
  hanging?: number | undefined;
}

/** The layout of the first list in the document, if any. */
export function listLayout(doc: RichDoc): ListLayout | null {
  let found: ListLayout | null = null;
  mapDoc(doc, (n) => {
    if (!found && (n.type === 'bulletList' || n.type === 'orderedList')) {
      const indent = n.attrs?.['indent'];
      const hanging = n.attrs?.['hanging'];
      found = { indent: typeof indent === 'number' ? indent : undefined, hanging: typeof hanging === 'number' ? hanging : undefined };
    }
    return n;
  });
  return found;
}

/** Set indent and/or hanging on every list of the document. */
export function setListLayout(doc: RichDoc, layout: ListLayout): RichDoc {
  return mapDoc(doc, (n) => {
    if (n.type !== 'bulletList' && n.type !== 'orderedList') return n;
    const attrs = { ...n.attrs };
    if (layout.indent !== undefined) attrs['indent'] = layout.indent;
    if (layout.hanging !== undefined) attrs['hanging'] = layout.hanging;
    return { ...n, attrs };
  });
}
