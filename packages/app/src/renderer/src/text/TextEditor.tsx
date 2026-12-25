/**
 * In-place editor for one text box, mounted only while the box is being edited. It is
 * uncontrolled: edits flow out as `object.update` commands (one undo step per editing session);
 * a change to the box from elsewhere (an external file edit) is loaded back in.
 */
import { compactDoc, deepEqual, type RichDoc, type TextBox } from '@combodeck/core';
import { EditorContent, useEditor as useTiptap, type JSONContent } from '@tiptap/react';
import { useEffect, useRef, type ReactElement } from 'react';
import { dispatch, stopEditing, useEditor } from '../editor/store.ts';
import { bumpEditor, setActiveEditor } from './active.ts';
import { TEXT_EXTENSIONS } from './extensions.ts';

let sessions = 0;

export function TextEditor({ slideId, object }: { slideId: string; object: TextBox }): ReactElement {
  /** The content as last sent to (or loaded from) the document. Compared by value: key order differs. */
  const lastSent = useRef<RichDoc>(object.content);
  const key = useRef(`text-edit-${++sessions}`);
  const caret = useRef(useEditor.getState().editCaret);
  const editor = useTiptap({
    extensions: TEXT_EXTENSIONS,
    content: object.content as JSONContent,
    editorProps: {
      attributes: { class: 'cd-flow', 'aria-label': 'Text box', spellcheck: 'true', 'data-editing-id': object.id },
      handleKeyDown: (_view, e) => {
        if (e.key === 'Escape') {
          stopEditing();
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor: ed }) => {
      const at = caret.current;
      const pos = at && at !== 'all' ? ed.view.posAtCoords({ left: at.x, top: at.y }) : null;
      if (pos) ed.chain().focus().setTextSelection(pos.pos).run();
      else if (at === 'all') ed.chain().focus().selectAll().run();
      else ed.commands.focus('end');
    },
    onUpdate: ({ editor: ed }) => {
      const doc = compactDoc(ed.getJSON() as RichDoc);
      if (deepEqual(doc, lastSent.current)) return;
      lastSent.current = doc;
      dispatch('object.update', { slide: slideId, id: object.id, props: { content: doc } }, { coalesceKey: key.current, label: 'Edit text' });
    },
    onTransaction: bumpEditor,
  });

  useEffect(() => {
    setActiveEditor(editor);
    return () => setActiveEditor(null);
  }, [editor]);

  // The box changed outside the editor (e.g. the slide file was edited): show that.
  useEffect(() => {
    if (!deepEqual(object.content, lastSent.current)) {
      lastSent.current = object.content;
      editor.commands.setContent(object.content as JSONContent, { emitUpdate: false });
    }
  }, [editor, object.content]);

  return <EditorContent editor={editor} className="cd-editor" />;
}
