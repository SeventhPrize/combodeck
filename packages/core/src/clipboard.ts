/**
 * Copy and paste of slide objects (decisions 0041 and 0046). Copying writes the objects as JSON in a
 * clipboard format of ComboDeck's own, which other apps do not read. Other apps get only what has a
 * clean meaning for them: the objects' visible text, as plain text and HTML, or a lone picture's
 * image. Shapes without text give them one plain sentence, the signpost, saying how to copy a
 * picture (decision 0049), so a paste elsewhere explains itself instead of doing nothing. Pasting also accepts JSON text: the app's own payload, a slide file, a single slide
 * object or a list of them (as in `slide.schema.json`), so objects can be edited in a text editor or
 * by an LLM and pasted back.
 */
import { autoDisplayMath, plainText } from './richtext.ts';
import { SlideObjectSchema, type RichMark, type RichNode, type SlideObject } from './schema.ts';
import { expandShorthand, textFields } from './textHost.ts';
import { alertColor, resolveColor, resolveFont, type Theme } from './theme.ts';
import { objectBounds } from './transform.ts';

export const CLIPBOARD_FORMAT = 'combodeck-objects';

/**
 * The clipboard type that holds copied objects (`clipboardText`). Written as a web custom format
 * (`web application/x-combodeck`), which Chromium supports on every desktop platform and which
 * other apps cannot paste.
 */
export const CLIPBOARD_MIME = 'application/x-combodeck';

export interface ClipboardPayload {
  format: typeof CLIPBOARD_FORMAT;
  version: 1;
  /** Folder of the deck the objects came from, so pictures stored in it can be brought along. */
  deck?: string;
  objects: SlideObject[];
}

/** Clipboard text for these objects. */
export function clipboardText(objects: readonly SlideObject[], deckDir?: string | null): string {
  const payload: ClipboardPayload = {
    format: CLIPBOARD_FORMAT,
    version: 1,
    ...(deckDir ? { deck: deckDir } : {}),
    objects: [...objects],
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** A copy of an object with every `id` removed (group children too), so pasting makes fresh ones. */
export function withoutIds(o: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, ...rest } = o;
  if (Array.isArray(rest['children'])) {
    rest['children'] = (rest['children'] as Record<string, unknown>[]).map((c) => withoutIds(c));
  }
  return rest;
}

function withTempIds(o: Record<string, unknown>, n = { i: 0 }): Record<string, unknown> {
  const out: Record<string, unknown> = { ...o, id: `paste-${n.i++}` };
  if (Array.isArray(o['children'])) out['children'] = (o['children'] as Record<string, unknown>[]).map((c) => withTempIds(c, n));
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Objects to paste from clipboard text (without ids), or null if the text is not slide objects.
 * Each object must be valid as in `slide.schema.json` (ids aside).
 */
export function parseClipboardObjects(text: string): { objects: Record<string, unknown>[]; deck?: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return null;
  }
  let list: unknown[];
  let deck: string | undefined;
  if (isRecord(raw) && raw['format'] === CLIPBOARD_FORMAT && Array.isArray(raw['objects'])) {
    list = raw['objects'];
    if (typeof raw['deck'] === 'string') deck = raw['deck'];
  } else if (isRecord(raw) && Array.isArray(raw['objects'])) {
    list = raw['objects']; // a whole slide file
  } else {
    list = Array.isArray(raw) ? raw : [raw];
  }
  if (list.length === 0 || !list.every(isRecord)) return null;
  const objects = list.map((o) => expandShorthand(withoutIds(o)));
  if (!objects.every((o) => SlideObjectSchema.safeParse(withTempIds(o)).success)) return null;
  return deck !== undefined ? { objects, deck } : { objects };
}

// --- text, HTML and pictures for other apps (decisions 0041 and 0046) -----------------------------

/**
 * The picture whose image other apps get when these objects are copied: only when the copy is a
 * single picture, so a mixed selection gives other apps its text alone. Null otherwise.
 */
export function clipboardPicture(objects: readonly SlideObject[]): Extract<SlideObject, { type: 'image' }> | null {
  const [only] = objects;
  return objects.length === 1 && only?.type === 'image' && (only.src !== undefined || only.live !== undefined) ? only : null;
}

/**
 * The plain text Copy writes when the objects give other apps nothing else: no text and no lone
 * picture. Pasted into another app, it says where a picture of the objects comes from. ComboDeck's
 * own paste ignores it (`isClipboardSignpost`). Decision 0049.
 */
export const CLIPBOARD_SIGNPOST =
  'Copied ComboDeck objects. To paste as a picture, right-click the objects in ComboDeck and choose Copy as PNG, or press Ctrl+Shift+C.';

/** Whether pasted text is the signpost, which ComboDeck's own text editors do not insert. */
export function isClipboardSignpost(text: string): boolean {
  return text.trim() === CLIPBOARD_SIGNPOST;
}

/**
 * The plain text Copy writes for other apps: the objects' visible text, nothing for a lone picture
 * (other apps get its image), and the signpost for objects that show neither.
 */
export function clipboardPlainText(objects: readonly SlideObject[]): string {
  if (!objects.length) return '';
  const text = objectsPlainText(objects);
  return text || clipboardPicture(objects) ? text : CLIPBOARD_SIGNPOST;
}

/** Objects in reading order: top to bottom, then left to right (rows within a few points). */
function readingOrder(objects: readonly SlideObject[]): SlideObject[] {
  const keyed = objects.map((o, i) => ({ o, i, b: objectBounds(o) }));
  keyed.sort((p, q) => (Math.abs(p.b.minY - q.b.minY) > 4 ? p.b.minY - q.b.minY : p.b.minX - q.b.minX || p.i - q.i));
  return keyed.map((k) => k.o);
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();

/** The visible text of one object, or '' if it shows none. */
function objectPlainText(o: SlideObject): string {
  if (o.type === 'group') return objectsPlainText(o.children);
  if (o.type === 'table') {
    return o.rows.map((r) => r.cells.map((c) => (c ? oneLine(plainText(c.content)) : '')).join('\t')).join('\n');
  }
  if (o.type === 'code' || o.type === 'latex') return o.source.replace(/\n+$/, '');
  const fields = textFields(o);
  return fields ? plainText(fields.content).trim() : '';
}

/**
 * The text a reader sees in these objects, for pasting into another app: objects in reading order
 * separated by blank lines, a table's cells tab-separated, math as `$…$`.
 */
export function objectsPlainText(objects: readonly SlideObject[]): string {
  return readingOrder(objects)
    .map(objectPlainText)
    .filter((t) => t !== '')
    .join('\n\n');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const SIMPLE_MARKS: Record<string, string> = { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code', subscript: 'sub', superscript: 'sup' };

function styleAttr(parts: (string | false | undefined)[]): string {
  const css = parts.filter(Boolean).join(';');
  return css ? ` style="${escapeHtml(css)}"` : '';
}

/** A run of text with its marks as HTML tags, colours resolved through the theme. */
function markedHtml(inner: string, marks: readonly RichMark[] | undefined, theme: Theme): string {
  let out = inner;
  for (const m of marks ?? []) {
    const tag = SIMPLE_MARKS[m.type];
    if (tag) out = `<${tag}>${out}</${tag}>`;
    else if (m.type === 'textStyle') {
      const a = m.attrs ?? {};
      const css = styleAttr([
        typeof a['color'] === 'string' && `color:${resolveColor(theme, a['color'])}`,
        typeof a['fontSize'] === 'string' && `font-size:${a['fontSize']}`,
        typeof a['fontFamily'] === 'string' && `font-family:'${resolveFont(theme, a['fontFamily'])}'`,
      ]);
      if (css) out = `<span${css}>${out}</span>`;
    } else if (m.type === 'alert') out = `<span style="color:${alertColor(theme)}">${out}</span>`;
  }
  return out;
}

/** Rich text as plain HTML other apps understand; math stays as `$…$` TeX. */
export function richHtml(node: RichNode, theme: Theme): string {
  const inner = () => (node.content ?? []).map((c) => richHtml(c, theme)).join('');
  const align = typeof node.attrs?.['textAlign'] === 'string' && node.attrs['textAlign'] !== 'left' ? `text-align:${node.attrs['textAlign']}` : undefined;
  switch (node.type) {
    case 'doc':
      return inner();
    case 'text':
      return markedHtml(escapeHtml(node.text ?? ''), node.marks, theme);
    case 'hardBreak':
      return '<br>';
    case 'paragraph': {
      const display = autoDisplayMath(node);
      if (display) return `<p${styleAttr(['text-align:center'])}>${escapeHtml(`$$${String(display.attrs?.['latex'] ?? '')}$$`)}</p>`;
      return `<p${styleAttr([align])}>${inner() || '<br>'}</p>`;
    }
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.['level']) || 1));
      return `<h${level}${styleAttr([align])}>${inner()}</h${level}>`;
    }
    case 'bulletList':
      return `<ul>${inner()}</ul>`;
    case 'orderedList':
      return `<ol>${inner()}</ol>`;
    case 'listItem':
      return `<li>${inner()}</li>`;
    case 'displayMath':
      return `<p style="text-align:center">${escapeHtml(plainText(node))}</p>`;
    default:
      return markedHtml(escapeHtml(plainText(node)), node.marks, theme);
  }
}

function objectHtml(o: SlideObject, theme: Theme): string {
  if (o.type === 'group') return readingOrder(o.children).map((c) => objectHtml(c, theme)).join('');
  if (o.type === 'table') {
    const rows = o.rows.map((r) => {
      const cells = r.cells.flatMap((c) => {
        if (!c) return [];
        const span = `${(c.rowSpan ?? 1) > 1 ? ` rowspan="${c.rowSpan}"` : ''}${(c.colSpan ?? 1) > 1 ? ` colspan="${c.colSpan}"` : ''}`;
        return [`<td${span}>${richHtml(c.content, theme)}</td>`];
      });
      return `<tr>${cells.join('')}</tr>`;
    });
    return `<table border="1" style="border-collapse:collapse">${rows.join('')}</table>`;
  }
  if (o.type === 'code' || o.type === 'latex') return `<pre><code>${escapeHtml(o.source.replace(/\n+$/, ''))}</code></pre>`;
  const fields = textFields(o);
  if (!fields) return '';
  const s = fields.style;
  const css = styleAttr([
    `font-family:'${resolveFont(theme, s.fontFamily)}'`,
    `font-size:${s.fontSize}pt`,
    s.color !== 'text' && `color:${resolveColor(theme, s.color)}`,
    s.bold && 'font-weight:bold',
    s.italic && 'font-style:italic',
    s.align !== 'left' && `text-align:${s.align}`,
  ]);
  return `<div${css}>${richHtml(fields.content, theme)}</div>`;
}

/**
 * The formatted text of these objects as HTML for other apps, or '' when they show no text (other
 * apps then get no HTML at all).
 */
export function clipboardHtml(objects: readonly SlideObject[], theme: Theme): string {
  const body = readingOrder(objects).map((o) => objectHtml(o, theme)).join('');
  return body ? `<div>${body}</div>` : '';
}
