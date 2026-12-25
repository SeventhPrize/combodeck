/**
 * In-place editor for the text of one text box or shape, mounted only while it is being edited. It
 * is uncontrolled: edits flow out as `object.update` commands (one undo step per editing session);
 * a change to the text from elsewhere (an external file edit) is loaded back in.
 */
import { compactDoc, contentProps, deepEqual, emptyDoc, textFields, type RichDoc, type TextHost } from '@combodeck/core';
import { EditorContent, useEditor as useTiptap, type JSONContent } from '@tiptap/react';
import { useEffect, useRef, type ReactElement } from 'react';
import { dispatch, stopEditing, useEditor } from '../editor/store.ts';
import { bumpEditor, setActiveEditor } from './active.ts';
import { noteArrowKey } from './mathNodes.tsx';
import { TEXT_EXTENSIONS } from './extensions.ts';

let sessions = 0;

export function TextEditor({ slideId, object }: { slideId: string; object: TextHost }): ReactElement {
  const content = textFields(object)?.content ?? emptyDoc();
  /** The content as last sent to (or loaded from) the document. Compared by value: key order differs. */
  const lastSent = useRef<RichDoc>(content);
  /** The object as last rendered, for building the update (shape text keeps its other fields). */
  const latest = useRef(object);
  latest.current = object;
  const key = useRef(`text-edit-${++sessions}`);
  const editor = useTiptap({
    extensions: TEXT_EXTENSIONS,
    content: content as JSONContent,
    editorProps: {
      attributes: { class: 'cd-flow', 'aria-label': object.type === 'text' ? 'Text box' : 'Shape text', spellcheck: 'true', 'data-editing-id': object.id },
      handleKeyDown: (_view, e) => {
        if (e.key === 'Escape') {
          // Handled here: the window's keys must not also see it (Escape there deselects).
          e.preventDefault();
          stopEditing();
          return true;
        }
        noteArrowKey(e);
        return false;
      },
    },
    onCreate: ({ editor: ed }) => {
      const at = useEditor.getState().editCaret;
      const pos = at && at !== 'all' && 'x' in at ? ed.view.posAtCoords({ left: at.x, top: at.y }) : null;
      if (pos) ed.chain().focus().setTextSelection(pos.pos).run();
      else if (at === 'all') ed.chain().focus().selectAll().run();
      else ed.commands.focus('end');
    },
    onUpdate: ({ editor: ed }) => {
      const doc = compactDoc(ed.getJSON() as RichDoc);
      if (deepEqual(doc, lastSent.current)) return;
      lastSent.current = doc;
      dispatch('object.update', { slide: slideId, id: object.id, props: contentProps(latest.current, doc) }, { coalesceKey: key.current, label: 'Edit text' });
    },
    onTransaction: bumpEditor,
  });

  useEffect(() => {
    setActiveEditor(editor);
    return () => setActiveEditor(null);
  }, [editor]);

  // The box changed outside the editor (e.g. the slide file was edited): show that.
  useEffect(() => {
    if (!deepEqual(content, lastSent.current)) {
      lastSent.current = content;
      editor.commands.setContent(content as JSONContent, { emitUpdate: false });
    }
  }, [editor, content]);

  return <EditorContent editor={editor} className="cd-editor" />;
}
