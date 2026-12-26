/**
 * The keyboard reference card (F1 or Ctrl+/) and the command palette (Ctrl+Shift+P), both read from
 * the one shortcut table (M25, decision 0030).
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { APP_COMMANDS, appCommand, runAppCommand } from '../editor/appCommands.ts';
import { SHORTCUTS, SHORTCUT_GROUPS, displayKey, shortcutLabel, type Shortcut } from '../editor/shortcuts.ts';
import { useEditor } from '../editor/store.ts';

const SCOPE_NOTES: Partial<Record<string, string>> = {
  Text: 'These keys work while you edit the text of a box. Most of them also work on a selected box, for all its text.',
  Slides: 'Tab, Shift+Tab, Ctrl+↑, Ctrl+↓ and Delete work when the slide list has the keyboard: click a slide in the list first.',
  Tools: 'A tool letter picks the tool when nothing is selected. With an object selected, typing goes into its text instead.',
  'Slide show': 'During a slide show only these keys are active.',
};

function describe(sc: Shortcut): string {
  if (sc.label) return sc.label;
  return sc.command ? appCommand(sc.command).title.replace(/…$/, '') : '';
}

export function ShortcutsDialog(): ReactElement | null {
  const open = useEditor((s) => s.shortcutsDialog);
  if (!open) return null;
  const close = () => useEditor.setState({ shortcutsDialog: false });
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div
        className="dialog shortcuts-dialog"
        role="dialog"
        aria-label="Keyboard shortcuts"
        tabIndex={-1}
        ref={(el) => el?.focus()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
      >
        <h2>Keyboard shortcuts</h2>
        <div className="shortcut-groups">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group} className="shortcut-group">
              <h3>{group}</h3>
              {SCOPE_NOTES[group] && <p className="muted">{SCOPE_NOTES[group]}</p>}
              <table>
                <tbody>
                  {SHORTCUTS.filter((sc) => sc.group === group).map((sc, i) => (
                    <tr key={i}>
                      <td className="shortcut-keys">
                        {sc.keys.map((k, j) => (
                          <span key={k}>
                            {j > 0 && ' or '}
                            <kbd>{displayKey(k)}</kbd>
                          </span>
                        ))}
                      </td>
                      <td>{describe(sc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** Commands the palette offers: every app command, by title (internal and per-key ones left out). */
const PALETTE = APP_COMMANDS.filter((c) => !c.id.startsWith('edit.nudge') && c.id !== 'app.palette');

export function CommandPalette(): ReactElement | null {
  const open = useEditor((s) => s.palette);
  if (!open) return null;
  return <Palette />;
}

function Palette(): ReactElement {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const state = useEditor();
  const list = useRef<HTMLUListElement>(null);
  const close = () => useEditor.setState({ palette: false });
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return PALETTE.filter((c) => words.every((w) => c.title.toLowerCase().includes(w) || c.id.toLowerCase().includes(w)));
  }, [query]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const run = (id: string) => {
    close();
    runAppCommand(id);
  };
  const enabled = (id: string) => {
    const c = appCommand(id);
    return !c.enabled || c.enabled(state);
  };
  return (
    <div className="dialog-backdrop palette-backdrop" onPointerDown={close}>
      <div className="dialog palette" role="dialog" aria-label="Command palette" onPointerDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          aria-label="Search commands"
          placeholder="Type to search the commands, then press Enter."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, Math.min(matches.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const c = matches[active];
              if (c && enabled(c.id)) run(c.id);
            }
          }}
        />
        <ul className="palette-list" role="listbox" aria-label="Commands" ref={list}>
          {matches.length === 0 && <li className="muted">No command matches the search.</li>}
          {matches.map((c, i) => {
            const on = enabled(c.id);
            const keys = shortcutLabel(c.id);
            return (
              <li
                key={c.id}
                role="option"
                aria-selected={i === active}
                aria-disabled={!on}
                onPointerEnter={() => setActive(i)}
                onClick={() => on && run(c.id)}
              >
                <span>{c.title}</span>
                {keys && <kbd>{keys}</kbd>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
