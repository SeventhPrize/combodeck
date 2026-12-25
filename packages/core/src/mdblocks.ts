/**
 * Markdown structures (decision 0022): pipe tables, fenced code and callouts (`> [!theorem] Title`)
 * become their own objects (a table, a code listing, a styled block) when Markdown makes slide
 * content: `slide.addMarkdown`, and Markdown pasted on a slide. Inside one text box the same
 * Markdown keeps a single box: a fence becomes monospace lines, and a box whose whole text is one
 * callout becomes that styled block.
 */
import { BLOCK_KINDS, type BlockKind } from './schema.ts';
import { blockPreset, CODE_LINE_HEIGHT, CODE_PADDING } from './blocks.ts';
import { expandTableShorthand } from './table.ts';

export type MarkdownSegment =
  | { kind: 'text'; markdown: string }
  | { kind: 'table'; header: string[]; aligns: ('left' | 'center' | 'right')[]; rows: string[][] }
  | { kind: 'code'; language: string; source: string }
  | { kind: 'callout'; block: BlockKind; title?: string; heading?: string; markdown: string };

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)[^\n`]*$/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const CALLOUT = /^\s*>\s*\[!([A-Za-z]+)\][+-]?\s*(.*)$/;

/** GitHub and Obsidian callout names that are not block kinds: shown as remarks under their own name. */
const CALLOUT_ALIASES: Record<string, BlockKind> = {
  thm: 'theorem',
  lem: 'lemma',
  prop: 'proposition',
  cor: 'corollary',
  def: 'definition',
  defn: 'definition',
  algo: 'algorithm',
};

function calloutKind(name: string): { block: BlockKind; heading?: string } {
  const n = name.toLowerCase();
  if ((BLOCK_KINDS as readonly string[]).includes(n)) return { block: n as BlockKind };
  if (CALLOUT_ALIASES[n]) return { block: CALLOUT_ALIASES[n] };
  // note, tip, warning, …: a remark headed by the callout's own name.
  return { block: 'remark', heading: n.charAt(0).toUpperCase() + n.slice(1) };
}

/** The cells of a table row, split at `|` outside math, code and escapes. */
export function tableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cell = '';
  let math = false;
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === '\\' && s[i + 1] === '|') {
      cell += '|';
      i++;
      continue;
    }
    if (c === '`' && !math) code = !code;
    else if (c === '$' && !code) math = !math;
    if (c === '|' && !math && !code) {
      cells.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

function aligns(delimiter: string): ('left' | 'center' | 'right')[] {
  return tableCells(delimiter).map((d) => (d.startsWith(':') && d.endsWith(':') ? 'center' : d.endsWith(':') ? 'right' : 'left'));
}

/** The structure starting at line `i` and the line after it, or null when line `i` is plain text. */
function structureAt(lines: readonly string[], i: number): { segment: MarkdownSegment; next: number } | null {
  const line = lines[i]!;
  const fence = FENCE.exec(line);
  if (fence) {
    const close = lines.findIndex((l, j) => j > i && l.trim().startsWith(fence[1]!) && l.trim().replace(/[`~]/g, '') === '');
    if (close > i) return { segment: { kind: 'code', language: fence[2] || 'plaintext', source: lines.slice(i + 1, close).join('\n') }, next: close + 1 };
  }
  const rule = lines[i + 1] ?? '';
  if (line.includes('|') && DELIMITER.test(rule) && rule.includes('-')) {
    const header = tableCells(line);
    const al = aligns(rule);
    if (al.length === header.length || (rule.includes('|') && header.length > 1)) {
      const rows: string[][] = [];
      let j = i + 2;
      for (; j < lines.length && lines[j]!.includes('|') && lines[j]!.trim(); j++) rows.push(tableCells(lines[j]!));
      return { segment: { kind: 'table', header, aligns: header.map((_, k) => al[k] ?? 'left'), rows }, next: j };
    }
  }
  const callout = CALLOUT.exec(line);
  if (callout) {
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length && /^\s*>/.test(lines[j]!); j++) body.push(lines[j]!.replace(/^\s*>\s?/, ''));
    const { block, heading } = calloutKind(callout[1]!);
    const title = callout[2]!.trim();
    return { segment: { kind: 'callout', block, ...(title ? { title } : {}), ...(heading ? { heading } : {}), markdown: body.join('\n').trim() }, next: j };
  }
  return null;
}

const splitLines = (markdown: string) => markdown.replace(/\r\n?/g, '\n').split('\n');

/** Split Markdown into plain text and the structures that become their own objects. */
export function markdownSegments(markdown: string): MarkdownSegment[] {
  const lines = splitLines(markdown);
  const out: MarkdownSegment[] = [];
  let text: string[] = [];
  const flush = () => {
    const md = text.join('\n').replace(/^\n+|\n+$/g, '');
    if (md.trim()) out.push({ kind: 'text', markdown: md });
    text = [];
  };
  for (let i = 0; i < lines.length; ) {
    const found = structureAt(lines, i);
    if (found) {
      flush();
      out.push(found.segment);
      i = found.next;
    } else text.push(lines[i++]!);
  }
  flush();
  return out;
}

/** Markdown cut where its first structure starts: the plain text before it, and the rest. */
export function splitLeadingText(markdown: string): { lead: string; rest: string } {
  const lines = splitLines(markdown);
  for (let i = 0; i < lines.length; i++) {
    if (structureAt(lines, i)) return { lead: lines.slice(0, i).join('\n').replace(/\n+$/, ''), rest: lines.slice(i).join('\n') };
  }
  return { lead: markdown, rest: '' };
}

/** True when the Markdown holds a table, a code fence or a callout. */
export function hasMarkdownStructures(markdown: string): boolean {
  return markdownSegments(markdown).some((s) => s.kind !== 'text');
}

/** Where `markdownToObjects` puts what it makes: a column `width` wide from (x, y). */
export interface MarkdownColumn {
  x: number;
  y: number;
  width: number;
  /** Text size in points (default 20). */
  fontSize?: number;
  /** Space between objects, in points (default 12). */
  gap?: number;
}

/** Rough height of Markdown text set `width` wide at `size` (no layout engine in core). */
function textHeight(markdown: string, width: number, size: number): number {
  const perLine = Math.max(8, Math.floor(width / (size * 0.5)));
  const lines = markdown.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return lines * size * 1.2 + 7.2;
}

/**
 * The objects Markdown makes, stacked down a column (object shorthand for `object.add`): text boxes
 * for plain text, a table per pipe table (first row a header, alignment from the colons), a code
 * listing per fence, a styled block per callout. Heights are estimates; text boxes grow to fit.
 */
export function markdownToObjects(markdown: string, column: MarkdownColumn): Record<string, unknown>[] {
  const size = column.fontSize ?? 20;
  const gap = column.gap ?? 12;
  const { x, width } = column;
  let y = column.y;
  const out: Record<string, unknown>[] = [];
  for (const seg of markdownSegments(markdown)) {
    let o: Record<string, unknown>;
    if (seg.kind === 'text') {
      o = { type: 'text', x, y, width, height: textHeight(seg.markdown, width, size), autoHeight: true, style: { fontSize: size }, content: seg.markdown };
    } else if (seg.kind === 'table') {
      const n = seg.header.length;
      const rowHeight = Math.round(size * 0.8 * 1.15 + 10);
      const fit = (r: string[]) => [...r.slice(0, n), ...Array.from({ length: Math.max(0, n - r.length) }, () => '')];
      o = expandTableShorthand({
        type: 'table',
        x,
        y,
        width,
        columns: seg.aligns.map((align) => ({ align })),
        rows: [seg.header, ...seg.rows].map((cells) => ({ height: rowHeight, cells: fit(cells) })),
        style: { fontSize: Math.round(size * 0.8) },
      });
    } else if (seg.kind === 'code') {
      const fontSize = Math.round(size * 0.7);
      const lines = seg.source.split('\n').length;
      o = { type: 'code', x, y, width, height: lines * fontSize * CODE_LINE_HEIGHT + 2 * fontSize * CODE_PADDING, language: seg.language, fontSize, source: seg.source };
    } else {
      const preset = blockPreset(seg.block);
      const block = { ...preset.block, ...(seg.title ? { title: seg.title } : {}), ...(seg.heading ? { heading: seg.heading } : {}) };
      o = {
        type: 'text',
        x,
        y,
        width,
        height: textHeight(seg.markdown, width, size) + size * 1.4,
        autoHeight: true,
        block,
        style: { ...preset.style, fontSize: size },
        padding: preset.padding,
        content: seg.markdown,
      };
    }
    out.push(o);
    y += (o['height'] as number) + gap;
  }
  return out;
}

/** A text box's Markdown that is one callout and nothing else: the block it makes, else null. */
export function soleCallout(markdown: string): Extract<MarkdownSegment, { kind: 'callout' }> | null {
  const [only, ...rest] = markdownSegments(markdown);
  return only?.kind === 'callout' && !rest.length ? only : null;
}
