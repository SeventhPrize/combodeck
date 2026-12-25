/**
 * Text formatting from the ribbon. While a text box is being edited they format the editor's
 * selection (TipTap commands, which reach the document as `object.update`); otherwise they format
 * the selected text boxes as a whole (`text.setStyle`, `text.setList`, `object.update`).
 */
import { hasMarkEverywhere, listKind, setMarkEverywhere, type TextBox, type TextStyle } from '@combodeck/core';
import { activeEditor } from '../text/active.ts';
import { dispatch, startEditing, useEditor, type EditorState } from './store.ts';

export type MarkType = 'bold' | 'italic' | 'underline' | 'strike' | 'subscript' | 'superscript' | 'code';
export type Align = TextStyle['align'];

export const FONT_FAMILIES = ['Source Sans 3', 'Source Serif 4', 'Source Code Pro'] as const;
export const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72] as const;

const state = () => useEditor.getState();

/** Selected text boxes on the current slide (the edited one while editing). */
export function selectedTextBoxes(s: EditorState = state()): TextBox[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  if (!slide) return [];
  return slide.objects.filter((o): o is TextBox => o.type === 'text' && s.selection.includes(o.id));
}

export const hasText = (s: EditorState): boolean => s.editingId !== null || selectedTextBoxes(s).length > 0;

let counter = 0;
function eachBox(props: (o: TextBox) => Record<string, unknown>): void {
  const { currentSlideId } = state();
  const key = `format-${++counter}`;
  for (const o of selectedTextBoxes()) dispatch('object.update', { slide: currentSlideId, id: o.id, props: props(o) }, { coalesceKey: key });
}

function setStyle(style: Partial<TextStyle>): void {
  const { currentSlideId } = state();
  const ids = selectedTextBoxes().map((o) => o.id);
  if (currentSlideId && ids.length) dispatch('text.setStyle', { slide: currentSlideId, ids, ...style });
}

export function toggleMark(type: MarkType): void {
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().toggleMark(type).run();
    return;
  }
  const boxes = selectedTextBoxes();
  const first = boxes[0];
  if (!first) return;
  if (type === 'bold' || type === 'italic') {
    setStyle({ [type]: !(first.style[type] || hasMarkEverywhere(first.content, type)) });
    return;
  }
  const on = !hasMarkEverywhere(first.content, type);
  eachBox((o) => ({ content: setMarkEverywhere(o.content, type, on) }));
}

export function setFontSize(pt: number): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setFontSize(`${pt}pt`).run();
  else setStyle({ fontSize: pt });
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

export function setAlign(align: Align): void {
  const editor = activeEditor();
  if (editor) editor.chain().focus().setTextAlign(align).run();
  else setStyle({ align });
}

export function toggleList(kind: 'bullet' | 'ordered'): void {
  const editor = activeEditor();
  if (editor) {
    const chain = editor.chain().focus();
    (kind === 'bullet' ? chain.toggleBulletList() : chain.toggleOrderedList()).run();
    return;
  }
  const { currentSlideId } = state();
  const boxes = selectedTextBoxes();
  if (!currentSlideId || !boxes[0]) return;
  const list = listKind(boxes[0].content) === kind ? 'none' : kind;
  dispatch('text.setList', { slide: currentSlideId, ids: boxes.map((o) => o.id), list });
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
    autoHeight: true,
    style: { align: 'center' },
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'inlineMath', attrs: { latex: '' } }] }] },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object });
  if (r) startEditing(r.id, null, true);
}

/** What the Font and Paragraph groups show: the editor's selection, else the first selected box. */
export interface TextState {
  fontFamily: string;
  fontSize: number;
  color: string;
  marks: Record<MarkType, boolean>;
  align: Align;
  list: 'bullet' | 'ordered' | 'none';
}

export function textState(): TextState | null {
  const box = selectedTextBoxes()[0];
  if (!box) return null;
  const editor = activeEditor();
  const marks = {} as Record<MarkType, boolean>;
  for (const m of ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code'] as const) {
    marks[m] = editor ? editor.isActive(m) : hasMarkEverywhere(box.content, m);
  }
  marks.bold ||= box.style.bold;
  marks.italic ||= box.style.italic;
  if (editor) {
    const ts = editor.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string; color?: string };
    const para = editor.getAttributes('paragraph') as { textAlign?: Align | null };
    return {
      fontFamily: ts.fontFamily ?? box.style.fontFamily,
      fontSize: ts.fontSize ? parseFloat(ts.fontSize) : box.style.fontSize,
      color: ts.color ?? box.style.color,
      marks,
      align: para.textAlign ?? box.style.align,
      list: editor.isActive('bulletList') ? 'bullet' : editor.isActive('orderedList') ? 'ordered' : 'none',
    };
  }
  return {
    fontFamily: box.style.fontFamily,
    fontSize: box.style.fontSize,
    color: box.style.color,
    marks,
    align: box.style.align,
    list: listKind(box.content),
  };
}
