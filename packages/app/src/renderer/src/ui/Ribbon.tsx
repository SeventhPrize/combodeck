import { UNITS, type Unit } from '@combodeck/core';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { appCommand, runAppCommand } from '../editor/appCommands.ts';
import { dispatch, setAutosave, setPngDpi, useEditor } from '../editor/store.ts';
import { FONT_ROLES } from '@combodeck/core';
import { ColorPicker } from './ColorPicker.tsx';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  setColor,
  setFontFamily,
  setFontSize,
  textState,
  type TextState,
} from '../editor/textCommands.ts';
import { useTextEditor } from '../text/active.ts';
import { Icon } from './icons.tsx';

const TABS = ['File', 'Home', 'Insert', 'Design', 'Slide Show'] as const;
const TOOL_COMMANDS = new Set(['insert.rect', 'insert.ellipse', 'insert.line', 'insert.arrow', 'insert.text']);
type Tab = (typeof TABS)[number];

/** A ribbon button bound to an app command; disabled when the command is. */
function Cmd({
  id,
  label,
  large = false,
  iconOnly = false,
  pressed: pressedProp,
  short,
}: {
  id: string;
  label?: string;
  /** Shorter visible text; the accessible name stays the full title. */
  short?: string;
  large?: boolean;
  iconOnly?: boolean;
  pressed?: boolean;
}): ReactElement {
  const command = appCommand(id);
  const enabled = useEditor((s) => (command.enabled ? command.enabled(s) : true));
  const toolPressed = useEditor((s) => (TOOL_COMMANDS.has(id) ? s.tool === id.slice('insert.'.length) : undefined));
  const pressed = pressedProp ?? toolPressed;
  const undoLabel = useEditor((s) => (id === 'edit.undo' ? s.undoLabel : id === 'edit.redo' ? s.redoLabel : undefined));
  const title = undoLabel ? `${command.title} ${undoLabel}` : command.title;
  return (
    <button
      type="button"
      className={[large ? 'rb rb-large' : 'rb', pressed ? 'pressed' : '', iconOnly ? 'rb-icon' : ''].join(' ').trim()}
      disabled={!enabled}
      title={title}
      aria-label={label ?? command.title}
      {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
      data-command={id}
      // Keep the focus (and the text selection) where it is.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => runAppCommand(id)}
    >
      <Icon name={id} />
      {!iconOnly && <span>{short ?? label ?? command.title}</span>}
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

const DPI_CHOICES = [96, 150, 192, 300];

function DpiSelect(): ReactElement {
  const dpi = useEditor((s) => s.pngDpi);
  return (
    <label className="rb-field">
      <span>PNG resolution</span>
      <select value={dpi} onChange={(e) => setPngDpi(Number(e.target.value))}>
        {DPI_CHOICES.map((d) => (
          <option key={d} value={d}>
            {d} dpi
          </option>
        ))}
      </select>
    </label>
  );
}

/** Quick access, beside the tabs: Save, Undo, Redo and the AutoSave switch. */
function QuickAccess(): ReactElement {
  const autosave = useEditor((s) => s.autosave);
  const untitled = useEditor((s) => s.dir === null);
  return (
    <div className="quick-access" role="toolbar" aria-label="Quick access">
      <label className="autosave" title={untitled ? 'AutoSave starts once the deck is saved (File › Save As…)' : 'Save every change as it is made'}>
        <input type="checkbox" role="switch" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} aria-label="AutoSave" />
        <span>AutoSave</span>
      </label>
      <Cmd id="file.save" iconOnly />
      <Cmd id="edit.undo" iconOnly />
      <Cmd id="edit.redo" iconOnly />
    </div>
  );
}

function FileTab(): ReactElement {
  const dir = useEditor((s) => s.dir);
  const autosave = useEditor((s) => s.autosave);
  return (
    <>
      <Group label="Deck">
        <Cmd id="file.new" large />
        <Cmd id="file.open" large />
        <Cmd id="file.save" large />
        <Cmd id="file.saveAs" large />
      </Group>
      <Group label="Export">
        <Cmd id="file.exportPdf" label="PDF" large />
        <Cmd id="file.exportHandout" label="Handout" large />
        <Cmd id="file.exportPng" label="PNG" large />
        <DpiSelect />
      </Group>
      <div className="rb-path" title={dir ?? undefined}>
        {dir ? (
          <>
            {autosave ? 'Every change is saved to ' : 'AutoSave is off: use Save (Ctrl+S) to write changes to '}
            <code>{dir}</code>
          </>
        ) : (
          'This deck has not been saved yet. Use Save As… to choose a folder; after that, AutoSave saves every change (switch it off at the top left).'
        )}
      </div>
    </>
  );
}

/** Hide Slide shows as pressed on a hidden slide. */
function HideSlideCmd(): ReactElement {
  const hidden = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId)?.hidden === true);
  return <Cmd id="slide.toggleHidden" pressed={hidden} />;
}

function HomeTab(): ReactElement {
  return (
    <>
      <Group label="Clipboard">
        <Cmd id="edit.paste" large />
        <div className="rb-stack">
          <Cmd id="edit.cut" />
          <Cmd id="edit.copy" />
          <Cmd id="edit.duplicate" />
        </div>
      </Group>
      <Group label="Undo">
        <div className="rb-stack">
          <Cmd id="edit.undo" />
          <Cmd id="edit.redo" />
        </div>
      </Group>
      <Group label="Slides">
        <Cmd id="slide.new" large />
        <Cmd id="slide.newChild" short="Child Slide" large />
        <div className="rb-stack">
          <Cmd id="slide.duplicate" />
          <Cmd id="slide.delete" />
          <HideSlideCmd />
        </div>
      </Group>
      <Group label="Arrange">
        <div className="rb-stack">
          <Cmd id="arrange.front" short="Front" />
          <Cmd id="arrange.back" short="Back" />
        </div>
        <div className="rb-stack">
          <Cmd id="arrange.forward" short="Forward" />
          <Cmd id="arrange.backward" short="Backward" />
        </div>
        <div className="rb-stack">
          <Cmd id="arrange.group" />
          <Cmd id="arrange.ungroup" />
        </div>
      </Group>
      <FontGroup />
      <ParagraphGroup />
      <AlignGroup />
      <Group label="Editing">
        <Cmd id="edit.delete" />
      </Group>
    </>
  );
}

/** Re-render on editor transactions and document changes; null when no text is selected. */
function useTextState(): TextState | null {
  useTextEditor((s) => s.tick);
  useEditor((s) => s.deck);
  useEditor((s) => s.selection);
  useEditor((s) => s.editingId);
  return textState();
}

const ROLE_NAMES: Record<(typeof FONT_ROLES)[number], string> = { body: 'Body', heading: 'Headings', mono: 'Code' };

function FontGroup(): ReactElement {
  const t = useTextState();
  const fonts = useEditor((s) => s.theme.fonts);
  const known = [...FONT_ROLES, ...FONT_FAMILIES] as readonly string[];
  const [size, setSize] = useState('');
  const shownSize = t ? String(Number(t.fontSize.toFixed(1))) : '';
  useEffect(() => setSize(shownSize), [shownSize]);
  const commitSize = () => {
    const v = Number(size);
    if (t && Number.isFinite(v) && v > 0 && v <= 1000 && String(v) !== shownSize) setFontSize(v);
    else setSize(shownSize);
  };
  return (
    <Group label="Font">
      <div className="rb-stack">
        <div className="rb-row">
          <select
            aria-label="Font"
            className="rb-font"
            disabled={!t}
            value={t?.fontFamily ?? ''}
            onChange={(e) => setFontFamily(e.target.value)}
          >
            {t && !known.includes(t.fontFamily) && <option value={t.fontFamily}>{t.fontFamily}</option>}
            <optgroup label="Theme fonts">
              {FONT_ROLES.map((r) => (
                <option key={r} value={r} style={{ fontFamily: fonts[r] }}>
                  {`${fonts[r]} (${ROLE_NAMES[r]})`}
                </option>
              ))}
            </optgroup>
            <optgroup label="All fonts">
            {FONT_FAMILIES.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
            </optgroup>
          </select>
          <input
            aria-label="Font size"
            className="rb-size"
            list="cd-font-sizes"
            disabled={!t}
            value={size}
            onChange={(e) => setSize(e.target.value)}
            onBlur={commitSize}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitSize();
              else if (e.key === 'Escape') setSize(shownSize);
            }}
          />
          <datalist id="cd-font-sizes">
            {FONT_SIZES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <Cmd id="format.growFont" iconOnly />
          <Cmd id="format.shrinkFont" iconOnly />
        </div>
        <div className="rb-row">
          <Cmd id="format.bold" iconOnly pressed={t?.marks.bold ?? false} />
          <Cmd id="format.italic" iconOnly pressed={t?.marks.italic ?? false} />
          <Cmd id="format.underline" iconOnly pressed={t?.marks.underline ?? false} />
          <Cmd id="format.strike" iconOnly pressed={t?.marks.strike ?? false} />
          <Cmd id="format.subscript" iconOnly pressed={t?.marks.subscript ?? false} />
          <Cmd id="format.superscript" iconOnly pressed={t?.marks.superscript ?? false} />
          <ColorPicker label="Font color" compact disabled={!t} value={t?.color ?? 'text'} onChange={setColor} />
        </div>
      </div>
    </Group>
  );
}

function ParagraphGroup(): ReactElement {
  const t = useTextState();
  return (
    <Group label="Paragraph">
      <div className="rb-stack">
        <div className="rb-row">
          <Cmd id="format.bullets" iconOnly pressed={t?.list === 'bullet'} />
          <Cmd id="format.numbering" iconOnly pressed={t?.list === 'ordered'} />
          <Cmd id="format.outdent" iconOnly />
          <Cmd id="format.indent" iconOnly />
        </div>
        <div className="rb-row">
          <Cmd id="format.alignLeft" iconOnly pressed={t?.align === 'left'} />
          <Cmd id="format.alignCenter" iconOnly pressed={t?.align === 'center'} />
          <Cmd id="format.alignRight" iconOnly pressed={t?.align === 'right'} />
          <Cmd id="format.justify" iconOnly pressed={t?.align === 'justify'} />
        </div>
      </div>
    </Group>
  );
}

function AlignGroup(): ReactElement {
  const alignTo = useEditor((s) => s.alignTo);
  return (
    <Group label="Align">
      <div className="rb-grid">
        <Cmd id="align.left" iconOnly />
        <Cmd id="align.center" iconOnly />
        <Cmd id="align.right" iconOnly />
        <Cmd id="align.distributeH" iconOnly />
        <Cmd id="align.top" iconOnly />
        <Cmd id="align.middle" iconOnly />
        <Cmd id="align.bottom" iconOnly />
        <Cmd id="align.distributeV" iconOnly />
      </div>
      <label className="rb-field">
        <span>Relative to</span>
        <select
          aria-label="Align relative to"
          value={alignTo}
          onChange={(e) => useEditor.setState({ alignTo: e.target.value as 'selection' | 'slide' })}
        >
          <option value="selection">Selection</option>
          <option value="slide">Slide</option>
        </select>
      </label>
    </Group>
  );
}

function InsertTab(): ReactElement {
  return (
    <>
      <Group label="Pictures">
        <Cmd id="insert.picture" large />
        <Cmd id="insert.livePicture" large />
      </Group>
      <Group label="Text">
        <Cmd id="insert.text" large />
        <Cmd id="insert.equation" large />
        <Cmd id="insert.displayEquation" large />
        <Cmd id="insert.slideNumber" large />
      </Group>
      <Group label="Shapes">
        <Cmd id="insert.rect" large />
        <Cmd id="insert.ellipse" large />
        <Cmd id="insert.line" large />
        <Cmd id="insert.arrow" large />
      </Group>
    </>
  );
}

function DesignTab(): ReactElement {
  return (
    <>
      <Group label="Slide size">
        <Cmd id="design.size16x9" label="16:9" large />
        <Cmd id="design.size4x3" label="4:3" large />
        <Cmd id="design.customSize" label="Custom…" large />
      </Group>
      <Group label="Theme">
        <Cmd id="design.theme" label="Theme…" large />
      </Group>
      <Group label="Masters">
        <Cmd id="slide.newMaster" short="New Master" large />
        <Cmd id="slide.detach" large />
      </Group>
      <Group label="Math">
        <Cmd id="design.macros" label="Macros…" large />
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
        <QuickAccess />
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
        {tab === 'Slide Show' && (
          <Group label="Start Slide Show">
            <Cmd id="show.fromStart" large />
            <Cmd id="show.fromCurrent" large />
          </Group>
        )}
      </div>
    </header>
  );
}
