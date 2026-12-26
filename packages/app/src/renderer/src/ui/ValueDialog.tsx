import { formatValue, valueChoices, type LiveValue } from '@combodeck/core';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { dispatch, select, useEditor } from '../editor/store.ts';
import { activeEditor } from '../text/active.ts';
import { useEscape } from './useEscape.ts';

/** Open the Insert Value dialog (decision 0025), optionally on a data file (absolute path). */
export function openValueDialog(file: string | null = null): void {
  useEditor.setState({ valueDialog: { file } });
}

/** The placeholder text for a live value. */
export function valuePlaceholder(path: string, pointer: string, format: string): string {
  return `{{${path}${pointer ? `#${pointer}` : ''}${format ? ` | ${format}` : ''}}}`;
}

/** Put `text` at the cursor while editing text, else in a new text box in the middle of the slide. */
function insertText(text: string): void {
  const editor = activeEditor();
  if (editor) {
    editor.chain().focus().insertContent({ type: 'text', text }).run();
    return;
  }
  const s = useEditor.getState();
  if (!s.currentSlideId) return;
  const { width: W, height: H } = s.deck.slideSize;
  const width = 240;
  const object = { type: 'text', x: (W - width) / 2, y: H / 2 - 20, width, height: 40, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert Value' });
  if (r) select([r.id]);
}

/**
 * Insert a live value (decision 0025): pick a data file and one of its values, give a format, and
 * the text gets a `{{file#/pointer | format}}` placeholder that shows the value and follows the file.
 */
export function ValueDialog(): ReactElement | null {
  const open = useEditor((s) => s.valueDialog);
  if (!open) return null;
  return <ValueForm initial={open.file} />;
}

const show = (v: LiveValue): string => (v === null ? '(empty)' : String(v));

function ValueForm({ initial }: { initial: string | null }): ReactElement {
  const [file, setFile] = useState<{ path: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pointer, setPointer] = useState('');
  const [format, setFormat] = useState('');
  const close = () => useEditor.setState({ valueDialog: null });
  useEscape(close);
  const load = async (abs: string) => {
    try {
      const f = await window.combodeck.table.read(abs);
      const first = valueChoices(f.text, f.path)[0];
      setFile({ path: f.path, text: f.text });
      setPointer(first?.pointer ?? '');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const choose = async () => {
    const abs = await window.combodeck.table.choose();
    if (abs) await load(abs);
  };
  useEffect(() => {
    if (initial) void load(initial);
  }, [initial]);
  const choices = useMemo(() => {
    if (!file) return [];
    try {
      return valueChoices(file.text, file.path);
    } catch {
      return [];
    }
  }, [file]);
  const chosen = choices.find((c) => c.pointer === pointer);
  const fmt = format.trim();
  const preview = chosen ? formatValue(chosen.value, fmt || undefined) : null;
  const valid = file !== null && chosen !== undefined && preview !== null;
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog value-dialog"
        role="dialog"
        aria-label="Insert Value"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          close();
          insertText(valuePlaceholder(file.path, pointer, fmt));
        }}
      >
        <h2>Insert Value</h2>
        <p className="muted">
          A live value shows one number or word from a data file, such as a test accuracy from a results file. When the file
          changes, the value on the slide changes too.
        </p>
        <div className="field-grid">
          <div className="field">
            <span className="field-label wide">Data file</span>
            <code className="value-file">{file?.path ?? 'No file chosen'}</code>
            <button type="button" onClick={() => void choose()}>
              Choose…
            </button>
          </div>
          {choices.length > 0 && (
            <label className="field">
              <span className="field-label wide">Value</span>
              <select aria-label="Value" value={pointer} onChange={(e) => setPointer(e.target.value)}>
                {choices.map((c) => (
                  <option key={c.pointer} value={c.pointer}>
                    {`${c.pointer || '(the whole file)'} = ${show(c.value)}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field-label wide">Format</span>
            <input aria-label="Format" value={format} placeholder="(as in the file)" onChange={(e) => setFormat(e.target.value)} />
          </label>
        </div>
        <p className="muted">Formats: .2f gives two decimals, .1% gives a percentage, ,d groups thousands, and .2e gives scientific notation.</p>
        {error && <p className="error">{error}</p>}
        {file && chosen && (
          <p data-testid="value-preview">{preview === null ? `The format "${fmt}" is not one of the formats above.` : `The slide shows: ${preview}`}</p>
        )}
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!valid}>
            Insert
          </button>
        </div>
      </form>
    </div>
  );
}
