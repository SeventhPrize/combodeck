/**
 * In-place editors for rich text, mounted only while editing: a text box or shape's text
 * (`TextEditor`) and a table cell (`CellEditor`). They are uncontrolled: edits flow out as commands
 * (one undo step per editing session); a change to the text from elsewhere (an external file edit)
 * is loaded back in.
 */
import { compactDoc, contentProps, deepEqual, emptyDoc, hasMarkdownStructures, markdownToDoc, splitLeadingText, textFields, type RichDoc, type TableObject, type TextHost } from '@combodeck/core';
import { Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { EditorContent, useEditor as useTiptap, type JSONContent } from '@tiptap/react';
import { useEffect, useRef, type ReactElement } from 'react';
import { dispatch, session, stopEditing, undo, useEditor } from '../editor/store.ts';
import { bumpEditor, placeCaret, setActiveEditor } from './active.ts';
import { noteArrowKey } from './mathNodes.tsx';
import { CELL_EXTENSIONS, TEXT_EXTENSIONS } from './extensions.ts';

let sessions = 0;

/** Text that uses Markdown or TeX: headings, list items, emphasis, code, math or citations. */
const MARKDOWN = /^\s*(#{1,3} |[-*+] |\d+[.)] )|\*\*|__|~~|`|\$|\\cite|\]\{/m;

/**
 * Paste Markdown as rich text (SCOPE §5.3): plain text with Markdown or math is converted with the
 * same dialect as scripts use. Rich text copied from this app or another program keeps its own
 * formatting, unless its plain form is Markdown and it is not from this editor.
 */
function pasteMarkdown(view: EditorView, e: ClipboardEvent, onStructures?: (rest: string) => void): boolean {
  const data = e.clipboardData;
  let text = data?.getData('text/plain') ?? '';
  const html = data?.getData('text/html') ?? '';
  if (!text || html.includes('data-pm-slice')) return false;
  // Tables, code and callouts become their own objects; the text before them goes in here.
  if (onStructures && hasMarkdownStructures(text)) {
    const { lead, rest } = splitLeadingText(text);
    onStructures(rest);
    if (!lead.trim()) return true;
    text = lead;
  } else if (!MARKDOWN.test(text)) return false;
  const doc = markdownToDoc(text.replace(/\n+$/, ''));
  const node = view.state.schema.nodeFromJSON(doc);
  // Open paragraph ends join the text around the caret; lists and display math stay blocks.
  const open = (n: typeof node.firstChild) => (n?.type.name === 'paragraph' ? 1 : 0);
  const slice = new Slice(node.content, open(node.firstChild), open(node.lastChild));
  view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
  return true;
}

interface RichEditorProps {
  /** Tags the editable element (`data-editing-id`) for tests and hit testing. */
  editId: string;
  label: string;
  content: RichDoc;
  /** Send the edited document out; `key` is the same for one editing session (one undo step). */
  commit: (doc: RichDoc, key: string) => void;
  /** Keys before the editor's own handling; return true when handled. */
  onKey?: (e: KeyboardEvent) => boolean;
  /** A table cell (equations alone in a paragraph stay inline). */
  cell?: boolean;
  /**
   * Always on screen (the speaker notes): not the ribbon's editor, no focus when it appears, Escape
   * leaves it, and each visit is its own undo step.
   */
  standalone?: boolean;
  /** Markdown pasted with tables, code or callouts: the text after its leading plain text (decision 0022). */
  onPasteStructures?: (rest: string) => void;
}

function RichEditor({ editId, label, content, commit, onKey, cell = false, standalone = false, onPasteStructures }: RichEditorProps): ReactElement {
  const structuresRef = useRef(onPasteStructures);
  structuresRef.current = onPasteStructures;
  /** The content as last sent to (or loaded from) the document. Compared by value: key order differs. */
  const lastSent = useRef<RichDoc>(content);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  const key = useRef(`text-edit-${++sessions}`);
  const editor = useTiptap({
    extensions: cell ? CELL_EXTENSIONS : TEXT_EXTENSIONS,
    content: content as JSONContent,
    editorProps: {
      attributes: { class: 'cd-flow', 'aria-label': label, spellcheck: 'true', 'data-editing-id': editId },
      handlePaste: (view, e) => pasteMarkdown(view, e, structuresRef.current),
      handleDOMEvents: standalone
        ? {
            focus: () => {
              key.current = `text-edit-${++sessions}`;
              return false;
            },
          }
        : {},
      handleKeyDown: (_view, e) => {
        // Ctrl+Z undoes this editor's typing; when the last change was something else (a command run
        // from the ribbon while the text was open, such as Detach from Parent) it undoes that instead.
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && session.undoLabel !== undefined && session.undoKey !== key.current) {
          e.preventDefault();
          undo();
          return true;
        }
        if (keyRef.current?.(e)) {
          e.preventDefault();
          return true;
        }
        if (e.key === 'Escape') {
          // Handled here: the window's keys must not also see it (Escape there deselects).
          e.preventDefault();
          if (standalone) (e.target as HTMLElement).blur();
          else stopEditing();
          return true;
        }
        noteArrowKey(e);
        return false;
      },
    },
    onCreate: ({ editor: ed }) => {
      if (standalone) return;
      const at = useEditor.getState().editCaret;
      if (at && at !== 'all' && 'x' in at && placeCaret(ed, at.x, at.y)) return;
      if (at === 'all') ed.chain().focus().selectAll().run();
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
    if (standalone) return;
    setActiveEditor(editor);
    return () => setActiveEditor(null);
  }, [editor, standalone]);

  // The text changed outside the editor (e.g. the slide file was edited): show that.
  useEffect(() => {
    if (!deepEqual(content, lastSent.current)) {
      lastSent.current = content;
      editor.commands.setContent(content as JSONContent, { emitUpdate: false });
    }
  }, [editor, content]);

  return <EditorContent editor={editor} className="cd-editor" />;
}

/** The speaker notes of the current slide, under the canvas (decision 0022). */
export function NotesEditor({ slideId, notes }: { slideId: string; notes: RichDoc | undefined }): ReactElement {
  return (
    <RichEditor
      key={slideId}
      editId={`notes-${slideId}`}
      label="Speaker notes"
      content={notes ?? emptyDoc()}
      standalone
      commit={(doc, key) => dispatch('slide.setNotes', { id: slideId, notes: doc }, { coalesceKey: key, label: 'Edit notes' })}
    />
  );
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
      onPasteStructures={(rest) => {
        // Below the box, as wide as it (decision 0022).
        const o = latest.current;
        const at = 'width' in o ? { x: o.x, y: o.y + o.height + 12, width: o.width } : {};
        dispatch('slide.addMarkdown', { slide: slideId, markdown: rest, ...at }, { label: 'Paste' });
      }}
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
      cell
    />
  );
}
