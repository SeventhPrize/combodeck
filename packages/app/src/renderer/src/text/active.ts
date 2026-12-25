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
