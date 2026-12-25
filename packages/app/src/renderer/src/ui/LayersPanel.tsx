/**
 * The layers panel (SCOPE §6.6, decision 0016): the current slide's objects, front first, with
 * show/hide, lock and human-owned toggles; double-click a name to rename; drag a row to reorder.
 * Inherited objects (from a parent slide) are listed below, read-only. Everything dispatches
 * commands.
 */
import { inheritedObjects, type SlideObject } from '@combodeck/core';
import { useState, type ReactElement } from 'react';
import { dispatch, select, useEditor } from '../editor/store.ts';

const TYPE_LABEL: Record<SlideObject['type'], string> = {
  rect: 'Rectangle',
  ellipse: 'Oval',
  shape: 'Shape',
  text: 'Text',
  image: 'Picture',
  line: 'Line',
  group: 'Group',
  table: 'Table',
  latex: 'LaTeX',
  references: 'References',
  code: 'Code',
  path: 'Path',
  connector: 'Connector',
  symbol: 'Symbol',
};

/** A row's label: its name, else a short description of what it is. */
function label(o: SlideObject): string {
  if (o.name) return o.name;
  if (o.type === 'text') {
    const text = JSON.stringify(o.content)
      .match(/"text":"((?:[^"\\]|\\.)*)"/g)
      ?.map((m) => JSON.parse(m.slice(7)) as string)
      .join('')
      .trim();
    if (text) return text.length > 28 ? `${text.slice(0, 27)}…` : text;
  }
  if (o.type === 'shape') return { blockArrow: 'Block arrow', polygon: 'Polygon', star: 'Star' }[o.kind];
  return TYPE_LABEL[o.type];
}

function Toggle({ on, title, onClick, children }: { on: boolean; title: string; onClick: () => void; children: ReactElement }): ReactElement {
  return (
    <button
      type="button"
      className={on ? 'layer-toggle on' : 'layer-toggle'}
      title={title}
      aria-label={title}
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3">
        {children}
      </svg>
    </button>
  );
}

const EYE = <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />;
const EYE_OFF = <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM2.5 13.5l11-11" />;
const LOCK = <path d="M4 7.5h8v6H4zM5.5 7.5V5.5a2.5 2.5 0 0 1 5 0v2" />;
const UNLOCK = <path d="M4 7.5h8v6H4zM5.5 7.5V5.5a2.5 2.5 0 0 1 5 0" />;
const PERSON = <path d="M8 2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 14c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5" />;

function Row({
  o,
  slideId,
  depth,
  index,
  count,
  selected,
  readOnly,
}: {
  o: SlideObject;
  slideId: string;
  depth: number;
  /** Z index among the top-level objects (top-level rows only). */
  index: number | null;
  count: number;
  selected: boolean;
  readOnly: boolean;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const flags = (f: Record<string, unknown>) => dispatch('object.setFlags', { slide: slideId, ids: [o.id], ...f }, { label: 'Layer settings' });
  const rename = (name: string) => {
    const trimmed = name.trim();
    if (trimmed !== (o.name ?? '')) dispatch('object.update', { slide: slideId, id: o.id, props: { name: trimmed || undefined } }, { label: 'Rename' });
    setRenaming(false);
  };
  return (
    <>
      <li
        className={['layer-row', selected ? 'selected' : '', over ? 'drop' : '', o.hidden ? 'is-hidden' : '', readOnly ? 'inherited' : ''].filter(Boolean).join(' ')}
        data-layer-id={o.id}
        style={{ paddingLeft: 4 + depth * 14 }}
        draggable={index !== null && !readOnly && !renaming}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-combodeck-layer', o.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          if (index === null || !e.dataTransfer.types.includes('application/x-combodeck-layer')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          const id = e.dataTransfer.getData('application/x-combodeck-layer');
          if (index === null || !id || id === o.id) return;
          e.preventDefault();
          dispatch('object.reorder', { slide: slideId, id, index }, { label: 'Reorder' });
        }}
        onClick={(e) => {
          if (readOnly || depth > 0) return;
          const { selection } = useEditor.getState();
          if (e.shiftKey || e.ctrlKey) select(selection.includes(o.id) ? selection.filter((x) => x !== o.id) : [...selection, o.id]);
          else select([o.id]);
        }}
      >
        {o.type === 'group' ? (
          <button type="button" className="layer-twisty" aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => (e.stopPropagation(), setOpen(!open))}>
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className="layer-twisty" />
        )}
        {renaming ? (
          <input
            className="layer-name"
            aria-label="Layer name"
            autoFocus
            defaultValue={o.name ?? ''}
            placeholder={label(o)}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') rename((e.target as HTMLInputElement).value);
              if (e.key === 'Escape') setRenaming(false);
              e.stopPropagation();
            }}
          />
        ) : (
          <span className="layer-name" title={`${TYPE_LABEL[o.type]} · ${o.id}${index !== null ? ` · z ${index + 1} of ${count}` : ''}`} onDoubleClick={() => !readOnly && setRenaming(true)}>
            {label(o)}
          </span>
        )}
        {!readOnly && (
          <span className="layer-toggles">
            <Toggle on={o.owner === 'human'} title={o.owner === 'human' ? 'Human-owned: agents cannot change it' : 'Mark human-owned'} onClick={() => flags({ owner: o.owner === 'human' ? null : 'human' })}>
              {PERSON}
            </Toggle>
            <Toggle on={o.locked === true} title={o.locked ? 'Unlock' : 'Lock'} onClick={() => flags({ locked: !o.locked })}>
              {o.locked ? LOCK : UNLOCK}
            </Toggle>
            {/* Toggles stand out in their unusual state: owned, locked, hidden. */}
            <Toggle on={o.hidden === true} title={o.hidden ? 'Show' : 'Hide'} onClick={() => flags({ hidden: !o.hidden })}>
              {o.hidden ? EYE_OFF : EYE}
            </Toggle>
          </span>
        )}
      </li>
      {o.type === 'group' &&
        open &&
        [...o.children].reverse().map((c) => <Row key={c.id} o={c} slideId={slideId} depth={depth + 1} index={null} count={count} selected={false} readOnly={readOnly} />)}
    </>
  );
}

export function LayersPanel(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const slideId = useEditor((s) => s.currentSlideId);
  const selection = useEditor((s) => s.selection);
  const slide = deck.slides.find((s) => s.id === slideId);
  if (!slide) return <p className="muted">No slide.</p>;
  const n = slide.objects.length;
  const inherited = inheritedObjects(deck, slide);
  return (
    <div className="layers" data-testid="layers">
      {n === 0 && <p className="muted">No objects on this slide.</p>}
      <ul className="layer-list" aria-label="Layers">
        {[...slide.objects].reverse().map((o, i) => (
          <Row key={o.id} o={o} slideId={slide.id} depth={0} index={n - 1 - i} count={n} selected={selection.includes(o.id)} readOnly={false} />
        ))}
      </ul>
      {inherited.length > 0 && (
        <>
          <h3>From the parent slide</h3>
          <ul className="layer-list" aria-label="Inherited layers">
            {[...inherited].reverse().map((o) => (
              <Row key={o.id} o={o} slideId={slide.id} depth={0} index={null} count={n} selected={false} readOnly />
            ))}
          </ul>
        </>
      )}
      <p className="muted layer-help">Layers are listed from top to bottom. Drag a layer to reorder it. Double-click a layer's name to rename it. Locked objects cannot be selected or moved on the slide. Human-owned objects cannot be changed by scripts or agents.</p>
    </div>
  );
}
