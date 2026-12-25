/**
 * In-place editors for rich text, mounted only while editing: a text box or shape's text
 * (`TextEditor`) and a table cell (`CellEditor`). They are uncontrolled: edits flow out as commands
 * (one undo step per editing session); a change to the text from elsewhere (an external file edit)
 * is loaded back in.
 */
import { compactDoc, contentProps, deepEqual, emptyDoc, textFields, type RichDoc, type TableObject, type TextHost } from '@combodeck/core';
import { EditorContent, useEditor as useTiptap, type JSONContent } from '@tiptap/react';
import { useEffect, useRef, type ReactElement } from 'react';
import { dispatch, stopEditing, useEditor } from '../editor/store.ts';
import { bumpEditor, setActiveEditor } from './active.ts';
import { noteArrowKey } from './mathNodes.tsx';
import { TEXT_EXTENSIONS } from './extensions.ts';

let sessions = 0;

interface RichEditorProps {
  /** Tags the editable element (`data-editing-id`) for tests and hit testing. */
  editId: string;
  label: string;
  content: RichDoc;
  /** Send the edited document out; `key` is the same for one editing session (one undo step). */
  commit: (doc: RichDoc, key: string) => void;
  /** Keys before the editor's own handling; return true when handled. */
  onKey?: (e: KeyboardEvent) => boolean;
}

function RichEditor({ editId, label, content, commit, onKey }: RichEditorProps): ReactElement {
  /** The content as last sent to (or loaded from) the document. Compared by value: key order differs. */
  const lastSent = useRef<RichDoc>(content);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  const key = useRef(`text-edit-${++sessions}`);
  const editor = useTiptap({
    extensions: TEXT_EXTENSIONS,
    content: content as JSONContent,
    editorProps: {
      attributes: { class: 'cd-flow', 'aria-label': label, spellcheck: 'true', 'data-editing-id': editId },
      handleKeyDown: (_view, e) => {
        if (keyRef.current?.(e)) {
          e.preventDefault();
          return true;
        }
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
      commitRef.current(doc, key.current);
    },
    onTransaction: bumpEditor,
  });

  useEffect(() => {
    setActiveEditor(editor);
    return () => setActiveEditor(null);
  }, [editor]);

  // The text changed outside the editor (e.g. the slide file was edited): show that.
  useEffect(() => {
    if (!deepEqual(content, lastSent.current)) {
      lastSent.current = content;
      editor.commands.setContent(content as JSONContent, { emitUpdate: false });
    }
  }, [editor, content]);

  return <EditorContent editor={editor} className="cd-editor" />;
}

export function TextEditor({ slideId, object }: { slideId: string; object: TextHost }): ReactElement {
  /** The object as last rendered, for building the update (shape text keeps its other fields). */
  const latest = useRef(object);
  latest.current = object;
  return (
    <RichEditor
      editId={object.id}
      label={object.type === 'text' ? 'Text box' : 'Shape text'}
      content={textFields(object)?.content ?? emptyDoc()}
      commit={(doc, key) =>
        dispatch('object.update', { slide: slideId, id: object.id, props: contentProps(latest.current, doc) }, { coalesceKey: key, label: 'Edit text' })
      }
    />
  );
}

/**
 * A table cell's editor. Tab and Shift+Tab move to the next and previous cell (Tab in the last cell
 * adds a row, as in PowerPoint).
 */
export function CellEditor({
  slideId,
  table,
  row,
  col,
  onMove,
}: {
  slideId: string;
  table: TableObject;
  row: number;
  col: number;
  onMove: (direction: 1 | -1) => void;
}): ReactElement {
  const cell = table.rows[row]?.cells[col];
  return (
    <RichEditor
      editId={`${table.id}:${row}:${col}`}
      label={`Cell ${row + 1}, ${col + 1}`}
      content={cell?.content ?? emptyDoc()}
      commit={(doc, key) => dispatch('table.setCell', { slide: slideId, id: table.id, row, col, content: doc }, { coalesceKey: key, label: 'Edit cell' })}
      onKey={(e) => {
        if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return false;
        onMove(e.shiftKey ? -1 : 1);
        return true;
      }}
    />
  );
}
