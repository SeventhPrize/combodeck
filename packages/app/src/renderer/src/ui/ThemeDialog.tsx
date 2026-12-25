/**
 * Design › Theme…: the deck's palette, fonts and defaults for new objects (decision 0011).
 *
 * A theme lives in a JSON file that the deck names (`deck.json` › `theme`), typically one
 * `theme.json` shared by every deck and figure script of a project. This dialog edits that file,
 * creates one (from the built-in theme), links an existing one or unlinks it, and writes a
 * matplotlib style sheet so figures use the same colours and fonts.
 */
import { FONT_ROLES, THEME_NAME, themeFileText, themeToMplstyle, type Theme } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, notify, useEditor } from '../editor/store.ts';
import { ColorPicker } from './ColorPicker.tsx';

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
  default: 'Built-in theme: this deck names no theme file.',
  ok: 'From the theme file:',
  missing: 'The theme file is missing; showing the copy kept in the deck. File:',
  invalid: 'The theme file has an error; showing the last good version. File:',
  loading: 'Loading the theme file…',
};

function ThemeForm(): ReactElement {
  const theme = useEditor((s) => s.theme);
  const info = useEditor((s) => s.themeInfo);
  const dir = useEditor((s) => s.dir);
  const [draft, setDraft] = useState<Theme>(() => structuredClone(theme));
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => useEditor.setState({ themeDialog: false });
  const linked = info.status !== 'default' && info.path !== undefined;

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

  /** Save the edited theme: to the linked file, or to a new one the deck then names. */
  const save = () =>
    run(async () => {
      let path = linked ? info.path! : null;
      if (!path) {
        // Next to the deck folder, where other decks and figure scripts of the project can share it.
        const suggested = dir ? join(parentOf(dir), 'theme.json') : 'theme.json';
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
      const base = info.path ? info.path.replace(/\.json$/i, '') : dir ? join(parentOf(dir), 'theme') : 'theme';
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
          void save();
        }}
      >
        <h2>Theme</h2>
        <p className="muted theme-source">
          {STATUS[info.status]} {info.path && <code title={info.path}>{info.path}</code>}
        </p>
        {info.error && <p className="error-text">{info.error}</p>}
        <div className="button-row">
          <button type="button" disabled={busy} onClick={() => void linkExisting()}>
            Use a theme file…
          </button>
          {linked && (
            <button type="button" disabled={busy} onClick={() => void run(async () => (await link(null), close()))}>
              Stop using the file
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void exportMpl()}>
            Export matplotlib style…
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
              <input type="color" aria-label={`${name} color`} value={hex.slice(0, 7)} onChange={(e) => setColor(name, e.target.value)} />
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
          <ColorPicker label="Default shape fill" value={defaults.shape.fill} none="No fill" onChange={(fill) => setDefaults({ shape: { ...defaults.shape, fill } })} />
        </div>
        <div className="field">
          <span className="field-label wide">Shape outline</span>
          <ColorPicker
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
              step={0.25}
              value={defaults.shape.stroke.width}
              onChange={(e) => setDefaults({ shape: { ...defaults.shape, stroke: { ...defaults.shape.stroke!, width: Number(e.target.value) } } })}
            />
          )}
        </div>
        <div className="field">
          <span className="field-label wide">Line</span>
          <ColorPicker label="Default line color" value={defaults.line.color} onChange={(color) => setDefaults({ line: { ...defaults.line, color } })} />
          <input
            type="number"
            className="narrow"
            aria-label="Default line width"
            min={0}
            step={0.25}
            value={defaults.line.width}
            onChange={(e) => setDefaults({ line: { ...defaults.line, width: Number(e.target.value) } })}
          />
        </div>
        <div className="field">
          <span className="field-label wide">Text</span>
          <ColorPicker label="Default text color" value={defaults.text.color} onChange={(color) => setDefaults({ text: { ...defaults.text, color } })} />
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

        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            {linked ? 'Save theme' : 'Save as theme file…'}
          </button>
        </div>
      </form>
    </div>
  );
}
