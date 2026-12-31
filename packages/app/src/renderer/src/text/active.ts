/**
 * The TipTap editor of the text box being edited, if any, so the ribbon can format the selection
 * and show its state. `tick` changes on every editor transaction.
 */
import type { Editor } from '@tiptap/react';
import { create } from 'zustand';

export const useTextEditor = create<{ editor: Editor | null; tick: number }>(() => ({ editor: null, tick: 0 }));

export function setActiveEditor(editor: Editor | null): void {
  useTextEditor.setState({ editor });
}

export function bumpEditor(): void {
  useTextEditor.setState((s) => ({ tick: s.tick + 1 }));
}

export function activeEditor(): Editor | null {
  return useTextEditor.getState().editor;
}

/**
 * Put the caret at the text nearest a screen point, focusing the editor. A point outside the text
 * (a cell's padding, the space above vertically centered text) is pulled to the text's edge first.
 * Returns false if there was no position to put it at.
 */
export function placeCaret(editor: Editor, x: number, y: number): boolean {
  const r = editor.view.dom.getBoundingClientRect();
  const left = Math.min(Math.max(x, r.left + 1), r.right - 1);
  const top = Math.min(Math.max(y, r.top + 1), r.bottom - 1);
  const pos = editor.view.posAtCoords({ left, top });
  if (!pos) return false;
  editor.chain().focus().setTextSelection(pos.pos).run();
  return true;
}
