import { formatMacros, parseMacros } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

/** Deck-wide TeX macros, one per line (`\R = \mathbb{R}`, `\norm[1] = \lVert #1 \rVert`). */
export function MacrosDialog(): ReactElement | null {
  const open = useEditor((s) => s.macrosDialog);
  if (!open) return null;
  return <MacrosForm />;
}

/** What the project's preamble adds (decision 0014); the deck's own macros above win. */
function ProjectMacros(): ReactElement {
  const project = useEditor((s) => s.project);
  if (!project || project.status === 'none') {
    return (
      <p className="muted" data-testid="project-macros">
        No project: put a <code>project.toml</code> beside the deck (or a folder above) naming the paper&apos;s preamble to use its macros.
      </p>
    );
  }
  const names = Object.keys(project.macros);
  const where = project.path ?? 'project.toml';
  return (
    <div className="project-macros" data-testid="project-macros">
      <p className="muted">
        {project.status === 'ok'
          ? `From the project (${where}): ${names.length} macro${names.length === 1 ? '' : 's'}`
          : project.status === 'missing'
            ? `Project not found (${where}); using the ${names.length} macros saved with the deck`
            : `${where} has an error (${project.error ?? ''}); using the ${names.length} macros saved with the deck`}
        {names.length > 0 && <span className="macro-names">: {names.map((n) => `\\${n}`).join(' ')}</span>}
      </p>
      {project.warnings.map((w) => (
        <p key={w} className="field-error">
          {w}
        </p>
      ))}
    </div>
  );
}

function MacrosForm(): ReactElement {
  const macros = useEditor((s) => s.deck.macros);
  const [text, setText] = useState(() => formatMacros(macros));
  const parsed = parseMacros(text);
  const close = () => useEditor.setState({ macrosDialog: false });
  useEscape(close);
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
          Write one macro per line. Every equation in this deck can use these macros. Write a macro as{' '}
          <code>\R = \mathbb{'{R}'}</code>, or a macro with arguments as <code>\norm[1] = \left\lVert #1 \right\rVert</code>. You
          can also paste TeX definitions such as <code>\newcommand{'{\R}{\mathbb{R}}'}</code>.
        </p>
        <textarea aria-label="Macros" autoFocus spellCheck={false} rows={10} value={text} onChange={(e) => setText(e.target.value)} />
        {!parsed.ok && <p className="error-text">{parsed.message}</p>}
        <ProjectMacros />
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
