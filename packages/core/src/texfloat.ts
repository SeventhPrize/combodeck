/**
 * Live LaTeX floats (SCOPE §6.9, decision 0025), the pure part: find a float of the paper by its
 * `\label` or a marked region (`% combodeck:begin name` … `% combodeck:end`), and build the document
 * that renders it with the paper's own class and preamble, cropped by the `preview` package, with
 * the numbers and references of the paper's `.aux`. Reading files and compiling is the host's job.
 */
import type { LatexFloat } from './schema.ts';

/** Environments a label usually belongs to (the outermost one around the label is taken). */
const FLOAT_LIKE = new Set(['figure', 'table', 'algorithm', 'listing', 'lstlisting', 'wrapfigure', 'wraptable', 'equation', 'align', 'gather', 'multline', 'flalign', 'alignat']);
/** Environments the `preview` package's `floats` option crops by itself. */
const FLOATS = new Set(['figure', 'table', 'algorithm', 'listing']);

const base = (env: string) => env.replace(/\*$/, '');

/** `text` with comments blanked out (same length), so positions match the original. */
export function maskComments(text: string): string {
  return text.replace(/(^|[^\\])(\\\\)*%[^\n]*/g, (all: string, pre: string, slashes: string | undefined) => pre + (slashes ?? '') + ' '.repeat(all.length - pre.length - (slashes ?? '').length));
}

/** The files `\input` and `\include` name (in order), as written. */
export function texInputs(text: string): string[] {
  return [...maskComments(text).matchAll(/\\(?:input|include)\s*\{([^{}]+)\}/g)].map((m) => m[1]!.trim());
}

/**
 * `text` with its `\input{…}` and `\include{…}` replaced by the files' text (`read` returns a
 * file's text, or undefined when it cannot), at most `depth` levels deep.
 */
export async function expandInputs(text: string, read: (name: string) => Promise<string | undefined>, depth = 8): Promise<string> {
  if (depth <= 0) return text;
  const masked = maskComments(text);
  const re = /\\(?:input|include)\s*\{([^{}]+)\}/g;
  let out = '';
  let last = 0;
  for (const m of masked.matchAll(re)) {
    const inner = await read(m[1]!.trim());
    if (inner === undefined) continue;
    out += text.slice(last, m.index) + (await expandInputs(inner, read, depth - 1));
    last = m.index! + m[0].length;
  }
  return out + text.slice(last);
}

/** The paper's preamble (from `\documentclass` up to `\begin{document}`) and body; null without `\begin{document}`. */
export function paperParts(text: string): { preamble: string; body: string; bodyStart: number } | null {
  const m = /\\begin\s*\{document\}/.exec(maskComments(text));
  if (!m) return null;
  return { preamble: text.slice(0, m.index), body: text.slice(m.index + m[0].length), bodyStart: m.index + m[0].length };
}

interface Span {
  env: string;
  start: number;
  end: number;
}

/** Every environment's span (from `\begin` to the end of `\end`), properly nested ones only. */
function envSpans(masked: string): Span[] {
  const spans: Span[] = [];
  const stack: { env: string; start: number }[] = [];
  for (const m of masked.matchAll(/\\(begin|end)\s*\{([^{}]+)\}/g)) {
    const env = m[2]!.trim();
    if (m[1] === 'begin') stack.push({ env, start: m.index! });
    else {
      const i = stack.map((s) => s.env).lastIndexOf(env);
      if (i < 0) continue;
      const open = stack[i]!;
      stack.length = i;
      spans.push({ env, start: open.start, end: m.index! + m[0].length });
    }
  }
  return spans;
}

/** Where the region or labelled environment is in `text`: its source and environment, or null. */
export function findFloat(text: string, target: Pick<LatexFloat, 'label' | 'region'>): { source: string; env?: string } | null {
  if (target.region !== undefined) {
    const name = target.region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`^[ \\t]*%+\\s*combodeck:begin\\s+${name}[ \\t]*\\r?\\n([\\s\\S]*?)^[ \\t]*%+\\s*combodeck:end\\b`, 'm').exec(text);
    if (!m) return null;
    const source = m[1]!.replace(/\s+$/, '');
    const only = envSpans(maskComments(source));
    const outer = only.find((s) => s.start === source.search(/\S/) && s.end === source.length);
    return { source, ...(outer ? { env: outer.env } : {}) };
  }
  const label = target.label!;
  const masked = maskComments(text);
  const key = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const at = new RegExp(`\\\\label\\s*\\{\\s*${key}\\s*\\}|\\blabel\\s*=\\s*\\{?${key}\\}?(?=[\\s,\\]}])`).exec(masked);
  if (!at) return null;
  const around = envSpans(masked)
    .filter((s) => s.start <= at.index && at.index < s.end && s.env !== 'document')
    .sort((a, b) => a.start - b.start);
  const span = around.find((s) => FLOAT_LIKE.has(base(s.env))) ?? around[around.length - 1];
  if (!span) return null;
  return { source: text.slice(span.start, span.end), env: span.env };
}

/** The labels the paper defines, with the environment each is in (for picking one). */
export function paperLabels(text: string): { label: string; env?: string; caption?: string }[] {
  const masked = maskComments(text);
  const spans = envSpans(masked);
  const out: { label: string; env?: string; caption?: string }[] = [];
  for (const m of masked.matchAll(/\\label\s*\{([^{}]+)\}/g)) {
    const label = m[1]!.trim();
    const around = spans.filter((s) => s.start <= m.index! && m.index! < s.end && s.env !== 'document').sort((a, b) => a.start - b.start);
    const span = around.find((s) => FLOAT_LIKE.has(base(s.env))) ?? around[around.length - 1];
    const caption = span ? captionText(text.slice(span.start, span.end)) : undefined;
    out.push({ label, ...(span ? { env: span.env } : {}), ...(caption ? { caption } : {}) });
  }
  return out;
}

/** The marked regions of the paper (`% combodeck:begin name`). */
export function paperRegions(text: string): string[] {
  return [...text.matchAll(/^[ \t]*%+\s*combodeck:begin\s+(\S+)/gm)].map((m) => m[1]!);
}

/** The end (exclusive) of the brace group starting at `open` (a `{`), or -1. */
function groupEnd(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

const CAPTION = /\\caption(?:of\s*\{[^{}]*\})?\s*(\[[^\]]*\])?\s*\{/g;

/** A caption's text (first 80 characters), for picking a float. */
function captionText(source: string): string | undefined {
  CAPTION.lastIndex = 0;
  const m = CAPTION.exec(source);
  if (!m) return undefined;
  const open = m.index + m[0].length - 1;
  const end = groupEnd(source, open);
  if (end < 0) return undefined;
  const t = source.slice(open + 1, end - 1).replace(/\\label\s*\{[^{}]*\}/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 80 ? `${t.slice(0, 79)}…` : t;
}

/** `source` without its `\caption{…}` (and `\captionof`). */
export function stripCaptions(source: string): string {
  let out = source;
  for (;;) {
    CAPTION.lastIndex = 0;
    const m = CAPTION.exec(out);
    if (!m) return out;
    const end = groupEnd(out, m.index + m[0].length - 1);
    if (end < 0) return out;
    out = out.slice(0, m.index) + out.slice(end);
  }
}

/** The lines of an `.aux` file that define labels and citations (`\newlabel`, `\bibcite`). */
export function auxDefinitions(aux: string): string[] {
  return aux.split(/\r?\n/).filter((l) => /^\\(newlabel|bibcite)\{/.test(l));
}

/** The number the paper gives `label` (`\newlabel{label}{{3}{5}…}` → `3`), if its `.aux` has it. */
export function auxNumber(aux: string, label: string): string | undefined {
  const key = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\\\newlabel\\{${key}\\}\\{\\{([^{}]*)\\}`, 'm').exec(aux)?.[1];
}

/** The counter an environment numbers with. */
function counterOf(env: string): string | undefined {
  const b = base(env);
  if (['figure', 'wrapfigure'].includes(b)) return 'figure';
  if (['table', 'wraptable'].includes(b)) return 'table';
  if (['equation', 'align', 'gather', 'multline', 'flalign', 'alignat'].includes(b)) return 'equation';
  if (['algorithm', 'lstlisting', 'listing'].includes(b)) return b;
  return undefined;
}

export interface FloatDocumentOptions {
  /** The paper's preamble, `\documentclass` included. */
  preamble: string;
  /** The float's source, as found. */
  source: string;
  env?: string | undefined;
  float: LatexFloat;
  /** The paper's `.aux` text, for numbers and references. */
  aux?: string | undefined;
  /** With `width: "box"`: the box width in points (1/72 in) at the box's scale; the text is set this wide, less the border. */
  boxWidth?: number | undefined;
}

/** The document that renders one float of the paper, and the line its source starts on. */
export function floatDocument(o: FloatDocumentOptions): { tex: string; sourceLine: number } {
  const source = o.float.caption ? o.source : stripCaptions(o.source);
  const env = o.env ? base(o.env) : undefined;
  const isFloat = env !== undefined && FLOATS.has(env);
  const label = o.float.label ?? /\\label\s*\{([^{}]+)\}/.exec(maskComments(o.source))?.[1]?.trim();
  const number = label && o.aux ? auxNumber(o.aux, label) : undefined;
  const counter = o.env ? counterOf(o.env) : undefined;
  // Big points, the unit of the render's size, so the render is exactly as wide as the box.
  const w = o.float.width === 'box' && o.boxWidth ? `${Math.max(36, Math.round((o.boxWidth - 2) * 10) / 10)}bp` : undefined;
  const head = [
    o.preamble.trimEnd(),
    '\\usepackage[active,tightpage,floats]{preview}',
    '\\setlength\\PreviewBorder{1bp}',
    // The paper's labels and citations, as its .aux defines them (preamble-only commands).
    ...(o.aux ? ['\\makeatletter', ...auxDefinitions(o.aux), '\\makeatother'] : []),
    '\\begin{document}',
    '\\pagestyle{empty}',
    ...(w ? [`\\setlength\\textwidth{${w}}\\setlength\\columnwidth{${w}}\\setlength\\linewidth{${w}}\\setlength\\hsize{${w}}`] : []),
    // The paper's number for this float (whatever its format, e.g. 3.2).
    ...(number && counter ? [`\\expandafter\\def\\csname the${counter}\\endcsname{${number}}`] : []),
    ...(isFloat ? [] : ['\\begin{preview}']),
  ];
  const sourceLine = head.join('\n').split('\n').length + 1;
  const tail = [...(isFloat ? [] : ['\\end{preview}']), '\\end{document}', ''];
  return { tex: `${head.join('\n')}\n${source}\n${tail.join('\n')}`, sourceLine };
}
