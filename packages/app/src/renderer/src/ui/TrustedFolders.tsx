/**
 * Trusted Folders (decision 0051). A slide deck reads the files inside its own folder; a file
 * elsewhere (a live picture, table or value, the theme, the project file) is read only from a folder
 * or file trusted on this computer. When the deck asks for one that is not, the canvas shows a bar
 * that offers to trust the folder holding it, and File › Trusted Folders lists what is trusted.
 * The list itself lives in main (`main/trust.ts`): the page only shows it and asks for changes.
 */
import { useEffect, type ReactElement } from 'react';
import { create } from 'zustand';
import type { TrustState } from '../../../preload/index.ts';
import { syncTheme, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

interface TrustView {
  state: TrustState | null;
  /** The bar was closed for the files refused so far. */
  barClosed: boolean;
  dialog: boolean;
}

export const useTrust = create<TrustView>(() => ({ state: null, barClosed: false, dialog: false }));

export function openTrustedFolders(): void {
  useTrust.setState({ dialog: true });
  void window.combodeck.trust.state().then((state) => useTrust.setState({ state }));
}

/** Follow main's notices (from App, once). The list changed: read the theme and project again. */
export function listenForTrust(): () => void {
  // Files refused before this listener started (while the deck opened).
  void window.combodeck.trust.state().then((state) => {
    if (state.blocked.length && !useTrust.getState().state) useTrust.setState({ state });
  });
  const offBlocked = window.combodeck.trust.onBlocked((state) => useTrust.setState({ state, barClosed: false }));
  const offChanged = window.combodeck.trust.onChanged(() => {
    void window.combodeck.trust.state().then((state) => useTrust.setState({ state }));
    void syncTheme();
  });
  return () => {
    offBlocked();
    offChanged();
  };
}

/** The last part of a path (a folder's or file's name). */
const leaf = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** Whether the bar shows: files were refused and it was not closed. */
export function useTrustBar(): boolean {
  const blocked = useTrust((s) => s.state?.blocked.length ?? 0);
  const closed = useTrust((s) => s.barClosed);
  return blocked > 0 && !closed;
}

/** The canvas bar: what was not read, and a way to trust it. */
export function TrustBar(): ReactElement | null {
  const state = useTrust((s) => s.state);
  if (!state || state.blocked.length === 0) return null;
  const first = leaf(state.blocked[0]!);
  const count = state.blocked.length;
  const files = count === 1 ? `the file ${first}` : `${count} files, such as ${first},`;
  const set = (p: Promise<TrustState>) => void p.then((s) => useTrust.setState({ state: s }));
  return (
    <div role="alert" className="canvas-warning trust-bar" data-testid="trust-bar" title={state.blocked.join('\n')}>
      <span>
        This slide deck uses {files} from outside its folder. ComboDeck did not read {count === 1 ? 'it' : 'them'}, because {count === 1 ? 'it is' : 'they are'} not in a trusted folder.
        {state.suggestion && <> Trust Folder lets every deck read the folder {state.suggestion} and the folders inside it.</>}
      </span>
      {state.suggestion && (
        <button type="button" title={`Trust the folder ${state.suggestion} and read the files in it`} onClick={() => set(window.combodeck.trust.trustSuggested(state.suggestion ?? ''))}>
          Trust Folder {leaf(state.suggestion)}
        </button>
      )}
      <button type="button" title="Choose a folder to trust" onClick={() => set(window.combodeck.trust.choose())}>
        Choose Folder
      </button>
      <button type="button" onClick={() => useTrust.setState({ barClosed: true })}>
        Close
      </button>
    </div>
  );
}

/** File › Trusted Folders. */
export function TrustedFoldersDialog(): ReactElement | null {
  const open = useTrust((s) => s.dialog);
  if (!open) return null;
  return <TrustDialog />;
}

function TrustDialog(): ReactElement {
  const state = useTrust((s) => s.state);
  const dir = useEditor((s) => s.dir);
  const close = () => useTrust.setState({ dialog: false });
  useEscape(close);
  useEffect(() => {
    void window.combodeck.trust.state().then((s) => useTrust.setState({ state: s }));
  }, []);
  const set = (p: Promise<TrustState>) => void p.then((s) => useTrust.setState({ state: s }));
  const rows = [...(state?.folders ?? []).map((path) => ({ path, kind: 'Folder' })), ...(state?.files ?? []).map((path) => ({ path, kind: 'File' }))];
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog trust-dialog" role="dialog" aria-label="Trusted Folders" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Trusted Folders</h2>
        <p className="muted">
          A slide deck can always read the files in its own folder. It reads a file elsewhere, such as a live picture or a theme, only from a folder or file listed here. The folders apply to every slide deck on this computer.
        </p>
        <p className="muted">A file you choose in ComboDeck, or drop on a slide, is added to the list by itself, for this slide deck only.</p>
        {rows.length === 0 ? (
          <p className="trust-empty">Nothing is trusted yet.</p>
        ) : (
          <ul className="trust-list" data-testid="trust-list">
            {rows.map((r) => (
              <li key={`${r.kind}:${r.path}`}>
                <span className="trust-kind">{r.kind}</span>
                <code title={r.path}>{r.path}</code>
                <button type="button" title={`Stop trusting ${r.path}`} onClick={() => set(window.combodeck.trust.remove(r.path))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {state && state.blocked.length > 0 && (
          <>
            <h3>Not read by this slide deck</h3>
            <ul className="trust-list blocked">
              {state.blocked.map((p) => (
                <li key={p}>
                  <code title={p}>{p}</code>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="dialog-buttons">
          {state?.suggestion && (
            <button type="button" title={`Trust the folder ${state.suggestion}`} onClick={() => set(window.combodeck.trust.trustSuggested(state.suggestion ?? ''))}>
              Trust Folder {leaf(state.suggestion)}
            </button>
          )}
          <button type="button" onClick={() => set(window.combodeck.trust.choose())}>
            Add Folder
          </button>
          <button type="button" autoFocus onClick={close}>
            Close
          </button>
        </div>
        {dir === null && <p className="muted">This slide deck is not saved yet, so it has no folder of its own.</p>}
      </div>
    </div>
  );
}
