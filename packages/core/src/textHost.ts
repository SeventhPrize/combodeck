/**
 * Objects that hold rich text: text boxes, and rectangles and ovals with `text` (as in PowerPoint,
 * any shape can take text). The editor, the formatting commands and the renderer treat them alike
 * through these helpers.
 */
import type { Box } from './geometry.ts';
import { markdownToDoc } from './markdown.ts';
import { ShapeTextSchema, type Ellipse, type Rect, type RichDoc, type ShapeText, type SlideObject, type TextBox } from './schema.ts';
import { expandTableShorthand } from './table.ts';

export type TextHost = TextBox | Rect | Ellipse;

/** The text-related fields shared by text boxes and shape text. */
export type TextFields = Pick<TextBox, 'content' | 'style' | 'padding' | 'verticalAlign' | 'autoHeight'>;

/** Whether the object can take text (it may not have any yet). */
export function canHoldText(o: SlideObject): o is TextHost {
  return o.type === 'text' || o.type === 'rect' || o.type === 'ellipse';
}

/** The object's text, or null if it has none. Shapes never auto-fit. */
export function textFields(o: SlideObject): TextFields | null {
  if (o.type === 'text') return o;
  if ((o.type === 'rect' || o.type === 'ellipse') && o.text) return { ...o.text, autoHeight: false };
  return null;
}

/** Every rich-text document the object holds: its text, or each cell of a table. */
export function objectDocs(o: SlideObject): RichDoc[] {
  if (o.type === 'table') return o.rows.flatMap((r) => r.cells.flatMap((c) => (c ? [c.content] : [])));
  const fields = textFields(o);
  return fields ? [fields.content] : [];
}

/** Text for a shape that has none yet: centred both ways, like PowerPoint. */
export function emptyShapeText(): ShapeText {
  return ShapeTextSchema.parse({});
}

/** `object.update` props that set the object's text content (creating shape text if needed). */
export function contentProps(o: TextHost, content: RichDoc): Record<string, unknown> {
  if (o.type === 'text') return { content };
  return { text: { ...(o.text ?? emptyShapeText()), content } };
}

/** `object.update` props that change text fields (`style`, `padding`, `verticalAlign`, `content`). */
export function textProps(o: TextHost, patch: Partial<ShapeText>): Record<string, unknown> {
  if (o.type === 'text') return patch;
  return { text: { ...(o.text ?? emptyShapeText()), ...patch } };
}

/**
 * Shorthand that scripts and LLMs may write in an object, expanded to the stored form: a text
 * box's `content` as a string, a shape's `text` as a string, or a shape's `text.content` as a
 * string. Strings are Markdown (`markdownToDoc`: one paragraph per line, lists, emphasis, `$…$` math). Group children
 * are expanded too.
 */
export function expandShorthand(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  if (out['type'] === 'text' && typeof out['content'] === 'string') out['content'] = markdownToDoc(out['content']);
  if (out['type'] === 'rect' || out['type'] === 'ellipse') {
    const text = out['text'];
    if (typeof text === 'string') out['text'] = { content: markdownToDoc(text) };
    else if (typeof text === 'object' && text !== null && typeof (text as Record<string, unknown>)['content'] === 'string') {
      out['text'] = { ...text, content: markdownToDoc((text as Record<string, string>)['content']!) };
    }
  }
  if (Array.isArray(out['children'])) {
    out['children'] = (out['children'] as Record<string, unknown>[]).map((c) => expandShorthand(c));
  }
  if (out['type'] === 'table') return expandTableShorthand(out);
  return out;
}

/**
 * The same shorthand in `object.update` props, for an existing object: a text box's `content`, or a
 * shape's `text` (or `text.content`) as a Markdown string. A shape keeps its text style.
 */
export function expandUpdateShorthand(object: SlideObject, props: Record<string, unknown>): Record<string, unknown> {
  const out = { ...props };
  if (object.type === 'text' && typeof out['content'] === 'string') out['content'] = markdownToDoc(out['content']);
  if (object.type === 'rect' || object.type === 'ellipse') {
    const text = out['text'];
    const base = object.text ?? emptyShapeText();
    if (typeof text === 'string') out['text'] = { ...base, content: markdownToDoc(text) };
    else if (typeof text === 'object' && text !== null && typeof (text as Record<string, unknown>)['content'] === 'string') {
      out['text'] = { ...base, ...text, content: markdownToDoc((text as Record<string, string>)['content']!) };
    }
  }
  return out;
}

/** 1 − 1/√2: an oval's inscribed rectangle leaves this fraction of each axis outside. */
const OVAL_INSET = 1 - Math.SQRT1_2;

/** Where the text goes, in the object's unrotated frame: the box, or an oval's inscribed rectangle. */
export function textArea(o: TextHost): Box {
  if (o.type !== 'ellipse') return { x: o.x, y: o.y, width: o.width, height: o.height, rotation: o.rotation };
  const dx = (o.width * OVAL_INSET) / 2;
  const dy = (o.height * OVAL_INSET) / 2;
  return { x: o.x + dx, y: o.y + dy, width: o.width - 2 * dx, height: o.height - 2 * dy, rotation: o.rotation };
}
