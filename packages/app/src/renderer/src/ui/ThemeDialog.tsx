/**
 * Deck › Theme…: the deck's palette, fonts and defaults for new objects (decision 0011).
 *
 * A theme lives in a JSON file that the deck names (`deck.json` › `theme`), typically one
 * `theme.json` shared by every deck and figure script of a project, or in the deck itself
 * (decision 0020). This dialog edits the theme where it is kept, creates a file (from the current
 * theme), links an existing one or unlinks it, moves the theme between a file and the deck, and
 * writes a matplotlib style sheet so figures use the same colours and fonts.
 */
import { BLOCK_KINDS, BLOCK_NAMES, CODE_TOKENS, FONT_ROLES, INCLUDED_THEMES, THEME_NAME, themeFileText, themeToMplstyle, type CodeToken, type Theme, type ThemeFile } from '@combodeck/core';

const TOKEN_NAMES: Record<CodeToken, string> = { keyword: 'Keywords', string: 'Strings', number: 'Numbers', comment: 'Comments', function: 'Function names', type: 'Type names' };
import { useState, type ReactElement } from 'react';
import { dispatch, notify, useEditor } from '../editor/store.ts';
import { ColorPicker } from './ColorPicker.tsx';
import { useEscape } from './useEscape.ts';

const bridge = () => window.combodeck.theme;

export function ThemeDialog(): ReactElement | null {
  const open = useEditor((s) => s.themeDialog);
  if (!open) return null;
  return <ThemeForm />;
}

const parentOf = (p: string) => p.replace(/[\\/][^\\/]*[\\/]?$/, '');
const join = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, '')}/${name}`;

function message(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

const STATUS: Record<string, string> = {
  default: 'This deck uses the built-in theme.',
  embedded: 'This deck keeps its theme inside the deck, so other decks do not share it.',
  ok: 'From the theme file:',
  missing: 'The theme file is missing; showing the copy kept in the deck. File:',
  invalid: 'The theme file has an error; showing the last good version. File:',
  loading: 'Loading the theme file',
};

function ThemeForm(): ReactElement {
  const theme = useEditor((s) => s.theme);
  const info = useEditor((s) => s.themeInfo);
  const dir = useEditor((s) => s.dir);
  /** Where new theme files go: beside the deck (a .cdh's folder, or a bundle folder's parent). */
  const home = useEditor((s) => s.home ?? s.dir);
  const [draft, setDraft] = useState<Theme>(() => structuredClone(theme));
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => useEditor.setState({ themeDialog: false });
  useEscape(close);
  const linked = info.status !== 'default' && info.status !== 'embedded' && info.path !== undefined;
  const embedded = info.status === 'embedded';

  const setColor = (name: string, hex: string) => setDraft((d) => ({ ...d, colors: { ...d.colors, [name]: hex } }));
  const removeColor = (name: string) =>
    setDraft((d) => {
      const colors = { ...d.colors };
      delete colors[name];
      return { ...d, colors };
    });
  const nameError =
    newName === ''
      ? null
      : !THEME_NAME.test(newName) || newName === 'none'
        ? 'Names start with a lower-case letter and use letters and digits only'
        : newName in draft.colors
          ? 'That name is taken'
          : null;
  const defaults = draft.defaults;
  const setDefaults = (patch: Partial<Theme['defaults']>) => setDraft((d) => ({ ...d, defaults: { ...d.defaults, ...patch } }));

  /** Point the deck at a theme file (relative to the deck folder when it can be). */
  const link = async (absPath: string | null) => {
    if (absPath === null) {
      dispatch('deck.setTheme', { path: null });
      return;
    }
    dispatch('deck.setTheme', { path: await bridge().deckPath(dir, absPath) });
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      notify(message(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  /** Keep the edited theme inside the deck (`deck.json`), not in a file. */
  const embed = () => {
    dispatch('deck.setTheme', { theme: JSON.parse(themeFileText(draft)) as ThemeFile }, { label: 'Theme' });
    notify(linked ? 'The theme is now kept inside the deck. The theme file was not changed.' : 'Theme saved in the deck');
    close();
  };

  /** Switch the deck to an included theme: the built-in one, or a copy kept inside the deck. */
  const applyIncluded = (t: (typeof INCLUDED_THEMES)[number]) => {
    if (t.file === null) dispatch('deck.setTheme', { path: null }, { label: 'Theme' });
    else dispatch('deck.setTheme', { theme: structuredClone(t.file) }, { label: 'Theme' });
    notify(t.file === null ? 'This deck now uses the built-in theme.' : `This deck now uses the ${t.name} theme, kept inside the deck.`);
    close();
  };

  /** Save the edited theme: to the linked file, inside the deck, or to a new file the deck then names. */
  const save = (toFile = false) =>
    run(async () => {
      if (embedded && !toFile) return embed();
      let path = linked ? info.path! : null;
      if (!path) {
        // Next to the deck folder, where other decks and figure scripts of the project can share it.
        const suggested = home ? join(parentOf(home), 'theme.json') : 'theme.json';
        path = await bridge().chooseSave('Save theme file', suggested, 'json');
        if (!path) return;
      }
      await bridge().write(path, themeFileText(draft));
      if (!linked) await link(path);
      notify(linked ? 'Theme saved' : 'Theme file created and linked');
      close();
    });

  const linkExisting = () =>
    run(async () => {
      const path = await bridge().chooseOpen();
      if (path) {
        await link(path);
        close();
      }
    });

  const exportMpl = () =>
    run(async () => {
      const base = info.path ? info.path.replace(/\.json$/i, '') : home ? join(parentOf(home), 'theme') : 'theme';
      const path = await bridge().chooseSave('Export matplotlib style', `${base}.mplstyle`, 'mplstyle');
      if (!path) return;
      await bridge().write(path, themeToMplstyle(draft));
      notify(`Wrote ${path}: use it with plt.style.use("${path.replace(/\\/g, '/')}")`);
    });

  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog theme-dialog"
        role="dialog"
        aria-label="Theme"
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void (embedded ? save() : save(!linked));
        }}
      >
        <h2>Theme</h2>
        <p className="muted theme-source">
          {STATUS[info.status]} {info.path && <code title={info.path}>{info.path}</code>}
        </p>
        {info.error && <p className="error-text">{info.error}</p>}
        <div className="included-themes" role="group" aria-label="Included themes">
          <span className="muted">Included themes:</span>
          {INCLUDED_THEMES.map((t) => {
            const current = t.file === null ? info.status === 'default' : embedded && theme.name === t.file.name;
            return (
              <button key={t.id} type="button" disabled={busy} aria-pressed={current} onClick={() => applyIncluded(t)}>
                {t.name}
              </button>
            );
          })}
        </div>
        <div className="button-row">
          <button type="button" disabled={busy} onClick={() => void linkExisting()}>
            Use a theme file
          </button>
          {linked && (
            <button type="button" disabled={busy} onClick={() => void run(async () => (await link(null), close()))}>
              Stop using the file
            </button>
          )}
          {linked && (
            <button type="button" disabled={busy} onClick={embed} title="Copy this theme into the deck, so the deck no longer follows the file">
              Keep the theme in this deck
            </button>
          )}
          {embedded && (
            <button type="button" disabled={busy} onClick={() => dispatch('deck.setTheme', { path: null }, { label: 'Theme' })}>
              Use the built-in theme
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void exportMpl()}>
            Export matplotlib style
          </button>
        </div>

        <label className="field">
          <span className="field-label wide">Name</span>
          <input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} aria-label="Theme name" />
        </label>

        <h3>Colors</h3>
        <p className="muted">Objects refer to these by name (e.g. <code>accent1</code>), so changing one here changes every use.</p>
        <div className="theme-colors">
          {Object.entries(draft.colors).map(([name, hex]) => (
            <div className="theme-color" key={name} data-theme-color={name}>
              <ColorPicker label={`${name} color`} compact literal theme={draft} value={hex} onChange={(c) => setColor(name, c)} />
              <code>{name}</code>
              <input
                className="hex"
                aria-label={`${name} hex`}
                value={hex}
                onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && setColor(name, e.target.value.toLowerCase())}
              />
              <button type="button" className="icon-button" title={`Remove ${name}`} aria-label={`Remove ${name}`} onClick={() => removeColor(name)}>
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="field-row">
          <input placeholder="newColorName" aria-label="New color name" value={newName} onChange={(e) => setNewName(e.target.value.trim())} />
          <button
            type="button"
            disabled={!newName || nameError !== null}
            onClick={() => {
              setColor(newName, '#808080');
              setNewName('');
            }}
          >
            Add color
          </button>
        </div>
        {nameError && <p className="error-text">{nameError}</p>}

        <h3>Fonts</h3>
        {FONT_ROLES.map((role) => (
          <label className="field" key={role}>
            <span className="field-label wide">{role}</span>
            <input
              aria-label={`${role} font`}
              value={draft.fonts[role]}
              onChange={(e) => setDraft((d) => ({ ...d, fonts: { ...d.fonts, [role]: e.target.value } }))}
            />
          </label>
        ))}

        <h3>New objects</h3>
        <div className="field">
          <span className="field-label wide">Shape fill</span>
          <ColorPicker theme={draft} label="Default shape fill" value={defaults.shape.fill} none="No fill" onChange={(fill) => setDefaults({ shape: { ...defaults.shape, fill } })} />
        </div>
        <div className="field">
          <span className="field-label wide">Shape outline</span>
          <ColorPicker theme={draft}
            label="Default shape outline"
            value={defaults.shape.stroke?.color ?? 'none'}
            none="No outline"
            onChange={(color) =>
              setDefaults({ shape: { ...defaults.shape, stroke: color === 'none' ? null : { width: defaults.shape.stroke?.width ?? 1, color } } })
            }
          />
          {defaults.shape.stroke && (
            <input
              type="number"
              className="narrow"
              aria-label="Default shape outline width"
              min={0}
              step={1}
              value={defaults.shape.stroke.width}
              onChange={(e) => setDefaults({ shape: { ...defaults.shape, stroke: { ...defaults.shape.stroke!, width: Number(e.target.value) } } })}
            />
          )}
        </div>
        <div className="field">
          <span className="field-label wide">Line</span>
          <ColorPicker theme={draft} label="Default line color" value={defaults.line.color} onChange={(color) => setDefaults({ line: { ...defaults.line, color } })} />
          <input
            type="number"
            className="narrow"
            aria-label="Default line width"
            min={0}
            step={1}
            value={defaults.line.width}
            onChange={(e) => setDefaults({ line: { ...defaults.line, width: Number(e.target.value) } })}
          />
        </div>
        <div className="field">
          <span className="field-label wide">Text</span>
          <ColorPicker theme={draft} label="Default text color" value={defaults.text.color} onChange={(color) => setDefaults({ text: { ...defaults.text, color } })} />
          <input
            type="number"
            className="narrow"
            aria-label="Default font size"
            min={1}
            value={defaults.text.fontSize}
            onChange={(e) => setDefaults({ text: { ...defaults.text, fontSize: Number(e.target.value) || 20 } })}
          />
          <select
            aria-label="Default font"
            value={defaults.text.fontFamily}
            onChange={(e) => setDefaults({ text: { ...defaults.text, fontFamily: e.target.value } })}
          >
            {FONT_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <h3>Code and blocks</h3>
        <p className="muted">Code listings colour their keywords, strings, numbers, comments, function names and type names with these colours. Block headings take the colour of their kind.</p>
        <div className="theme-code-colors">
          {CODE_TOKENS.map((t) => (
            <div className="field" key={t}>
              <span className="field-label wide">{TOKEN_NAMES[t]}</span>
              <ColorPicker theme={draft} label={`Code ${TOKEN_NAMES[t].toLowerCase()} color`} value={draft.code[t]} onChange={(c) => setDraft((d) => ({ ...d, code: { ...d.code, [t]: c } }))} />
            </div>
          ))}
          {BLOCK_KINDS.filter((k) => k !== 'proof').map((k) => (
            <div className="field" key={k}>
              <span className="field-label wide">{BLOCK_NAMES[k]}</span>
              <ColorPicker theme={draft}
                label={`${BLOCK_NAMES[k]} heading color`}
                value={draft.blocks[k] ?? 'none'}
                none="Text colour"
                onChange={(c) => setDraft((d) => ({ ...d, blocks: { ...d.blocks, [k]: c } }))}
              />
            </div>
          ))}
        </div>

        <h3>Named styles</h3>
        {Object.keys(draft.styles).length === 0 ? (
          <p className="muted">The theme has no named styles. To make one, select an object and use Save style in the Format pane.</p>
        ) : (
          <ul className="theme-styles">
            {Object.keys(draft.styles).map((name) => (
              <li key={name} data-theme-style={name}>
                <span>{name}</span>
                <button
                  type="button"
                  className="icon-button"
                  title={`Remove the style ${name}`}
                  aria-label={`Remove the style ${name}`}
                  onClick={() =>
                    setDraft((d) => {
                      const styles = { ...d.styles };
                      delete styles[name];
                      return { ...d, styles };
                    })
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          {!linked && (
            <button type="button" disabled={busy} onClick={() => void (embedded ? save(true) : embed())}>
              {embedded ? 'Save as a theme file' : 'Save in this deck'}
            </button>
          )}
          <button type="submit" disabled={busy}>
            {linked || embedded ? 'Save theme' : 'Save as a theme file'}
          </button>
        </div>
      </form>
    </div>
  );
}
