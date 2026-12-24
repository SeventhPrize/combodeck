import { UNITS, type Unit } from '@combodeck/core';
import { useState, type ReactElement, type ReactNode } from 'react';
import { appCommand, runAppCommand } from '../editor/appCommands.ts';
import { dispatch, useEditor } from '../editor/store.ts';
import { Icon } from './icons.tsx';

const TABS = ['File', 'Home', 'Insert', 'Design'] as const;
type Tab = (typeof TABS)[number];

/** A ribbon button bound to an app command; disabled when the command is. */
function Cmd({ id, label, large = false }: { id: string; label?: string; large?: boolean }): ReactElement {
  const command = appCommand(id);
  const enabled = useEditor((s) => (command.enabled ? command.enabled(s) : true));
  const undoLabel = useEditor((s) => (id === 'edit.undo' ? s.undoLabel : id === 'edit.redo' ? s.redoLabel : undefined));
  const title = undoLabel ? `${command.title} ${undoLabel}` : command.title;
  return (
    <button
      type="button"
      className={large ? 'rb rb-large' : 'rb'}
      disabled={!enabled}
      title={title}
      data-command={id}
      onClick={() => runAppCommand(id)}
    >
      <Icon name={id} />
      <span>{label ?? command.title}</span>
    </button>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="rb-group" role="group" aria-label={label}>
      <div className="rb-group-body">{children}</div>
      <div className="rb-group-label">{label}</div>
    </div>
  );
}

function UnitsSelect(): ReactElement {
  const units = useEditor((s) => s.deck.units);
  return (
    <label className="rb-field">
      <span>Units</span>
      <select value={units} onChange={(e) => dispatch('deck.setUnits', { units: e.target.value as Unit })}>
        {UNITS.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </select>
    </label>
  );
}

function FileTab(): ReactElement {
  const dir = useEditor((s) => s.dir);
  return (
    <>
      <Group label="Deck">
        <Cmd id="file.new" large />
        <Cmd id="file.open" large />
        <Cmd id="file.saveAs" large />
      </Group>
      <div className="rb-path" title={dir ?? undefined}>
        {dir ? (
          <>
            Saved automatically to <code>{dir}</code>
          </>
        ) : (
          'This deck has not been saved yet. Use Save As… to choose a folder; after that, every change is saved.'
        )}
      </div>
    </>
  );
}

function HomeTab(): ReactElement {
  return (
    <>
      <Group label="Undo">
        <Cmd id="edit.undo" />
        <Cmd id="edit.redo" />
      </Group>
      <Group label="Slides">
        <Cmd id="slide.new" large />
        <Cmd id="slide.duplicate" />
        <Cmd id="slide.delete" />
      </Group>
      <Group label="Editing">
        <Cmd id="edit.delete" />
      </Group>
    </>
  );
}

function InsertTab(): ReactElement {
  return (
    <Group label="Shapes">
      <Cmd id="insert.rectangle" large />
    </Group>
  );
}

function DesignTab(): ReactElement {
  return (
    <>
      <Group label="Slide size">
        <Cmd id="design.size16x9" label="16:9" large />
        <Cmd id="design.size4x3" label="4:3" large />
      </Group>
      <Group label="Document">
        <UnitsSelect />
      </Group>
    </>
  );
}

export function Ribbon(): ReactElement {
  const [tab, setTab] = useState<Tab>('Home');
  return (
    <header className="ribbon">
      <div className="ribbon-tabs" role="tablist">
        <span className="brand">ComboDeck</span>
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={tab === name ? 'tab active' : 'tab'}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="ribbon-body" role="tabpanel" aria-label={tab}>
        {tab === 'File' && <FileTab />}
        {tab === 'Home' && <HomeTab />}
        {tab === 'Insert' && <InsertTab />}
        {tab === 'Design' && <DesignTab />}
      </div>
    </header>
  );
}
