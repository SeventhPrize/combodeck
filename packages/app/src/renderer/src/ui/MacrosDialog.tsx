import { formatMacros, parseMacros } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';

/** Deck-wide TeX macros, one per line (`\R = \mathbb{R}`, `\norm[1] = \lVert #1 \rVert`). */
export function MacrosDialog(): ReactElement | null {
  const open = useEditor((s) => s.macrosDialog);
  if (!open) return null;
  return <MacrosForm />;
}

function MacrosForm(): ReactElement {
  const macros = useEditor((s) => s.deck.macros);
  const [text, setText] = useState(() => formatMacros(macros));
  const parsed = parseMacros(text);
  const close = () => useEditor.setState({ macrosDialog: false });
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog macros-dialog"
        role="dialog"
        aria-label="Math macros"
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!parsed.ok) return;
          dispatch('deck.setMacros', { macros: parsed.macros });
          close();
        }}
      >
        <h2>Math macros</h2>
        <p className="muted">
          One per line, used by every equation in the deck: <code>\R = \mathbb{'{R}'}</code> or with arguments{' '}
          <code>\norm[1] = \left\lVert #1 \right\rVert</code>.
        </p>
        <textarea aria-label="Macros" autoFocus spellCheck={false} rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        {!parsed.ok && <p className="error-text">{parsed.message}</p>}
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!parsed.ok}>
            OK
          </button>
        </div>
      </form>
    </div>
  );
}
