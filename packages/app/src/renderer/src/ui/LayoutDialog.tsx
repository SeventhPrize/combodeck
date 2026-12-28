import { useState, type ReactElement } from 'react';
import type { LayoutDef } from '@combodeck/core';
import { dispatch, notify, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

/** One empty list, so a deck without layouts gives the store selector the same value each time. */
const NONE: readonly LayoutDef[] = [];

/**
 * Save Slide as Layout (decision 0045): the current slide becomes one of this deck's layouts, shown
 * in New Slide ▾. Saving under the name of a layout the deck has replaces it. Below, the deck's
 * layouts can be renamed and deleted.
 */
export function LayoutDialog(): ReactElement | null {
  const open = useEditor((s) => s.layoutDialog);
  if (!open) return null;
  return <LayoutForm />;
}

function LayoutForm(): ReactElement {
  const slideId = useEditor((s) => s.currentSlideId);
  const slide = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId));
  const layouts = useEditor((s) => s.deck.layouts ?? NONE);
  const [name, setName] = useState(() => slide?.name ?? `Layout ${layouts.length + 1}`);
  const [prompts, setPrompts] = useState(false);
  const close = () => useEditor.setState({ layoutDialog: false });
  useEscape(close);
  const trimmed = name.trim();
  const same = layouts.find((l) => l.name.toLowerCase() === trimmed.toLowerCase());
  const save = () => {
    if (!slideId || !trimmed) return;
    const r = dispatch<{ id: string }>(
      'layout.save',
      { slide: slideId, name: trimmed, prompts, ...(same ? { layout: same.id } : {}) },
      { label: same ? 'Replace Layout' : 'Save Slide as Layout' },
    );
    if (r) {
      notify(same ? `The layout "${trimmed}" now matches this slide.` : `This slide is saved as the layout "${trimmed}", in New Slide ▾.`);
      close();
    }
  };
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <form
        className="dialog layout-dialog"
        role="dialog"
        aria-label="Save slide as layout"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <h2>Save slide as layout</h2>
        <p className="muted">
          New Slide ▾ will offer this slide as a layout of this deck. Each new slide made from it starts as a copy of the slide as it is now; changing one later does not change the other.
        </p>
        <label className="field">
          <span className="field-label wide">Name</span>
          <input aria-label="Layout name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        <label className="check">
          <input type="checkbox" checked={prompts} onChange={(e) => setPrompts(e.target.checked)} aria-label="Turn text boxes into prompts" />
          <span>Turn the text boxes into prompts: on a new slide they start empty and show this slide&apos;s text in grey until something is typed.</span>
        </label>
        {same && <p className="muted">The deck already has a layout named &quot;{same.name}&quot;. Saving replaces it with this slide.</p>}
        {layouts.length > 0 && <LayoutList />}
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!trimmed || !slideId}>
            {same ? 'Replace' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** The deck's own layouts: rename one by editing its name, or delete it. */
function LayoutList(): ReactElement {
  const layouts = useEditor((s) => s.deck.layouts ?? NONE);
  return (
    <fieldset className="layout-list">
      <legend>This deck&apos;s layouts</legend>
      {layouts.map((l) => (
        <div key={l.id} className="layout-row">
          <input
            aria-label={`Name of the layout ${l.name}`}
            defaultValue={l.name}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== l.name) dispatch('layout.rename', { layout: l.id, name: v }, { label: 'Rename Layout' });
              else e.target.value = l.name;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
          <button type="button" aria-label={`Delete the layout ${l.name}`} title="Delete this layout. Slides made from it stay as they are." onClick={() => dispatch('layout.delete', { layout: l.id }, { label: 'Delete Layout' })}>
            Delete
          </button>
        </div>
      ))}
    </fieldset>
  );
}
