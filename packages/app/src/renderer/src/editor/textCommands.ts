/**
 * Text formatting from the ribbon. While a text box or shape is being edited they format the
 * editor's selection (TipTap commands, which reach the document as `object.update`); otherwise they
 * format the text of the selected text boxes and shapes as a whole (`text.setStyle`, `text.setList`,
 * `object.update`).
 */
import {
  canHoldText,
  emptyShapeText,
  hasMarkEverywhere,
  listKind,
  setMarkEverywhere,
  textFields,
  textProps,
  type TextFields,
  type TextHost,
  type TextStyle,
  walkObjects,
} from '@combodeck/core';
import { activeEditor } from '../text/active.ts';
import { dispatch, select, startEditing, useEditor, type EditorState } from './store.ts';

export type MarkType = 'bold' | 'italic' | 'underline' | 'strike' | 'subscript' | 'superscript' | 'code' | 'alert';
export type Align = TextStyle['align'];

export const FONT_FAMILIES = ['Source Sans 3', 'Source Serif 4', 'Source Code Pro'] as const;
export const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72] as const;

const state = () => useEditor.getState();

/** Selected objects that hold text on the current slide: text boxes, rectangles and ovals. */
export function selectedTextHosts(s: EditorState = state()): TextHost[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  if (!slide) return [];
  return [...walkObjects(slide.objects)].filter((o): o is TextHost => canHoldText(o) && s.selection.includes(o.id));
}

/** A host's text fields; a shape without text yet reports the defaults it would get. */
function fieldsOf(o: TextHost): TextFields {
  return textFields(o) ?? { ...emptyShapeText(), autoHeight: false };
}

export const hasText = (s: EditorState): boolean => s.editingId !== null || selectedTextHosts(s).length > 0;

let counter = 0;
/** Change the content of each selected host that has text. */
function eachContent(change: (f: TextFields) => TextFields['content']): void {
  const { currentSlideId } = state();
  const key = `format-${++counter}`;
  for (const o of selectedTextHosts()) {
    const f = textFields(o);
    if (f) dispatch('object.update', { slide: currentSlideId, id: o.id, props: textProps(o, { content: change(f) }) }, { coalesceKey: key });
  }
}

function setStyle(style: Partial<TextStyle>): void {
  const { currentSlideId } = state();
  const ids = selectedTextHosts().map((o) => o.id);
  if (currentSlideId && ids.length) dispatch('text.setStyle', { slide: currentSlideId, ids, ...style });
}

export function toggleMark(type: MarkType): void {
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().toggleMark(type).run();
    return;
  }
  const host = selectedTextHosts()[0];
  if (!host) return;
  const first = fieldsOf(host);
  if (type === 'bold' || type === 'italic') {
    setStyle({ [type]: !(first.style[type] || hasMarkEverywhere(first.content, type)) });
    return;
  }
  const on = !hasMarkEverywhere(first.content, type);
  eachContent((f) => setMarkEverywhere(f.content, type, on));
}

export function setFontSize(pt: number): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setFontSize(`${pt}pt`).run();
  else setStyle({ fontSize: pt });
}

/** Ctrl+Shift+> and <: the next size up or down the size list (past its ends: 25% steps). */
export function nextFontSize(pt: number, direction: 1 | -1): number {
  if (direction > 0) return FONT_SIZES.find((n) => n > pt + 1e-6) ?? Math.round(pt * 1.25);
  return [...FONT_SIZES].reverse().find((n) => n < pt - 1e-6) ?? Math.max(1, Math.round(pt * 0.8));
}

export function stepFontSize(direction: 1 | -1): void {
  const editor = activeEditor();
  if (editor) {
    const size = textState()?.fontSize;
    if (size) setFontSize(nextFontSize(size, direction));
    return;
  }
  // Each selected box or shape steps from its own size.
  const { currentSlideId } = state();
  if (!currentSlideId) return;
  const key = `font-step-${++counter}`;
  for (const o of selectedTextHosts()) {
    const size = nextFontSize(fieldsOf(o).style.fontSize, direction);
    dispatch('text.setStyle', { slide: currentSlideId, ids: [o.id], fontSize: size }, { coalesceKey: key });
  }
}

export function setFontFamily(family: string): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setFontFamily(family).run();
  else setStyle({ fontFamily: family });
}

export function setColor(color: string): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setColor(color).run();
  else setStyle({ color });
}

/**
 * Text opacity (panel review): of the selected text while editing, else of the whole text of the
 * selected boxes and shapes. `key` makes one slider drag one undo step.
 */
export function setColorOpacity(opacity: number, key: string): void {
  const value = opacity >= 1 ? null : opacity;
  const editor = activeEditor();
  if (editor) {
    // No focus(): the slider keeps it while it is dragged.
    editor.chain().setMark('textStyle', { colorOpacity: value }).removeEmptyTextStyle().run();
    return;
  }
  const { currentSlideId } = state();
  const ids = selectedTextHosts().map((o) => o.id);
  if (currentSlideId && ids.length) dispatch('text.setStyle', { slide: currentSlideId, ids, colorOpacity: value }, { label: 'Text opacity', coalesceKey: key });
}

export function setAlign(align: Align): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setTextAlign(align).run();
  else setStyle({ align });
}

/**
 * Where the text sits in its box, top to bottom (decision 0034): the selected text boxes and shapes,
 * or the selected cells of a table.
 */
export function setVerticalAlign(v: 'top' | 'middle' | 'bottom'): void {
  const s = state();
  if (!s.currentSlideId) return;
  const key = `valign-${Date.now()}`;
  for (const o of selectedTextHosts(s)) {
    dispatch('object.update', { slide: s.currentSlideId, id: o.id, props: textProps(o, { verticalAlign: v }) }, { label: 'Vertical alignment', coalesceKey: key });
  }
}

/** The vertical alignment the selected text boxes and shapes share, or null. */
export function verticalAlignOf(s: EditorState): 'top' | 'middle' | 'bottom' | null {
  const hosts = selectedTextHosts(s);
  const vs = new Set(hosts.map((o) => (o.type === 'text' ? o.verticalAlign : (o.text?.verticalAlign ?? 'middle'))));
  return vs.size === 1 ? [...vs][0]! : null;
}

export function toggleList(kind: 'bullet' | 'ordered'): void {
  const editor = activeEditor();
  if (editor) {
    const chain = editor.chain().focus();
    (kind === 'bullet' ? chain.toggleBulletList() : chain.toggleOrderedList()).run();
    return;
  }
  const { currentSlideId } = state();
  const hosts = selectedTextHosts();
  if (!currentSlideId || !hosts[0]) return;
  const list = listKind(fieldsOf(hosts[0]).content) === kind ? 'none' : kind;
  dispatch('text.setList', { slide: currentSlideId, ids: hosts.map((o) => o.id), list });
}

export function indent(more: boolean): void {
  const editor = activeEditor();
  if (!editor) return;
  const chain = editor.chain().focus();
  (more ? chain.sinkListItem('listItem') : chain.liftListItem('listItem')).run();
}

/** Insert an equation: into the text being edited, or as a new text box in the middle of the slide. */
export function insertEquation(display = false): void {
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().insertMath('', display).run();
    return;
  }
  const s = state();
  if (!s.currentSlideId) return;
  const width = 288;
  const { width: W, height: H } = s.deck.slideSize;
  const object = {
    type: 'text',
    x: (W - width) / 2,
    y: H / 2 - 20,
    width,
    height: 40,
    autoHeight: false,
    style: { align: 'center' },
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'inlineMath', attrs: { latex: '' } }] }] },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object });
  if (r) startEditing(r.id, null, true);
}

/**
 * Insert a slide-number field (decision 0012): at the cursor while editing text, else as a small
 * right-aligned text box in the bottom-right corner (put it on a master to number every slide).
 */
export function insertSlideNumber(): void {
  insertField('slideNumber');
}

/** Insert a section field (decision 0021): at the cursor, else as a footer box in the bottom-left corner. */
export function insertSectionField(): void {
  insertField('section');
}

/**
 * Insert an agenda (decision 0021): at the cursor while editing text, else as a text box holding
 * the deck's sections.
 */
export function insertAgenda(): void {
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().insertContent({ type: 'agenda' }).run();
    return;
  }
  const s = state();
  if (!s.currentSlideId) return;
  const { width: W, height: H } = s.deck.slideSize;
  const object = {
    type: 'text',
    name: 'Agenda',
    x: W * 0.1,
    y: H * 0.25,
    width: W * 0.8,
    height: H * 0.6,
    autoHeight: false,
    style: { fontSize: 24 },
    content: { type: 'doc', content: [{ type: 'agenda' }] },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object });
  if (r) select([r.id]);
}

function insertField(kind: 'slideNumber' | 'section'): void {
  const field = { type: 'field', attrs: { kind } };
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().insertContent(field).run();
    return;
  }
  const s = state();
  if (!s.currentSlideId) return;
  const { width: W, height: H } = s.deck.slideSize;
  const fontSize = 12;
  const width = kind === 'section' ? W * 0.4 : 72;
  const height = fontSize * 1.2 + 7.2;
  const object = {
    type: 'text',
    name: kind === 'section' ? 'Section' : 'Slide number',
    x: kind === 'section' ? 24 : W - width - 24,
    y: H - height - 18,
    width,
    height,
    autoHeight: false,
    verticalAlign: 'bottom',
    style: { align: kind === 'section' ? 'left' : 'right', fontSize },
    content: { type: 'doc', content: [{ type: 'paragraph', content: [field] }] },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object });
  if (r) select([r.id]);
}

/** What the Font and Paragraph groups show: the editor's selection, else the first selected box. */
export interface TextState {
  fontFamily: string;
  fontSize: number;
  color: string;
  /** 0–1. */
  colorOpacity: number;
  marks: Record<MarkType, boolean>;
  align: Align;
  list: 'bullet' | 'ordered' | 'none';
}

export function textState(): TextState | null {
  const host = selectedTextHosts()[0];
  if (!host) return null;
  const box = fieldsOf(host);
  const editor = activeEditor();
  const marks = {} as Record<MarkType, boolean>;
  for (const m of ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'alert'] as const) {
    marks[m] = editor ? editor.isActive(m) : hasMarkEverywhere(box.content, m);
  }
  marks.bold ||= box.style.bold;
  marks.italic ||= box.style.italic;
  if (editor) {
    const ts = editor.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string; color?: string; colorOpacity?: number | null };
    const para = editor.getAttributes('paragraph') as { textAlign?: Align | null };
    return {
      fontFamily: ts.fontFamily ?? box.style.fontFamily,
      fontSize: ts.fontSize ? parseFloat(ts.fontSize) : box.style.fontSize,
      color: ts.color ?? box.style.color,
      colorOpacity: ts.colorOpacity ?? box.style.colorOpacity ?? 1,
      marks,
      align: para.textAlign ?? box.style.align,
      list: editor.isActive('bulletList') ? 'bullet' : editor.isActive('orderedList') ? 'ordered' : 'none',
    };
  }
  return {
    fontFamily: box.style.fontFamily,
    fontSize: box.style.fontSize,
    color: box.style.color,
    colorOpacity: box.style.colorOpacity ?? 1,
    marks,
    align: box.style.align,
    list: listKind(box.content),
  };
}
