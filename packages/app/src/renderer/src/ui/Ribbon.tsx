import { SLIDE_LAYOUTS, SLIDE_LAYOUT_NAMES, type SlideLayout, CITE_STYLES, CITE_STYLE_LABELS, CSL_STYLE_NAMES, citeStyleTitle, COLUMN_RULES, TABLE_BORDERS, TABLE_VERTICALS, UNITS, fromPt, toPt, type ColumnRule, type TableBorders, type TableVerticals, type Unit } from '@combodeck/core';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useDropdownStyle } from './dropdown.ts';
import { appCommand, placeSymbol, redefineSymbol, runAppCommand } from '../editor/appCommands.ts';
import { dispatch, setAutosave, setPngDpi, useEditor } from '../editor/store.ts';
import { FONT_ROLES } from '@combodeck/core';
import { ColorPicker } from './ColorPicker.tsx';
import { SizeCombo } from './Stepper.tsx';
import { loadSystemFonts, useSystemFonts } from './systemFonts.ts';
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
import { hasTable, insertTable, selectedTable, setBorders, setColumnRule, setVerticals } from '../editor/tableCommands.ts';
import { Icon } from './icons.tsx';
import { shortcutLabel } from '../editor/shortcuts.ts';

const TABS = ['File', 'Home', 'Insert', 'Design', 'View', 'Slide Show', 'Shape Format', 'Table'] as const;
const TOOL_COMMANDS = new Set(['insert.rect', 'insert.ellipse', 'insert.line', 'insert.arrow', 'insert.text', 'insert.polygon', 'insert.star', 'insert.blockArrow', 'insert.freeform', 'insert.pen', 'insert.scribble', 'insert.connector', 'insert.elbow']);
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
  const keys = shortcutLabel(id);
  const title = (undoLabel ? `${command.title} ${undoLabel}` : command.title) + (keys ? ` (${keys})` : '');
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

/** The deck's citation style (M24): a built-in style, or the project's `cite_style`. */
function CiteStyleSelect(): ReactElement {
  const style = useEditor((s) => s.deck.citeStyle);
  const projectStyle = useEditor((s) => s.project?.citeStyle);
  const fromProject = projectStyle ? (CITE_STYLE_LABELS[projectStyle] ?? citeStyleTitle(projectStyle)) : CITE_STYLE_LABELS['author-year-footer'];
  return (
    <label className="rb-field" title="Choose how citations and reference lists in this deck are formatted.">
      <span>Citation style</span>
      <select
        aria-label="Citation style"
        value={style ?? ''}
        onChange={(e) => dispatch('deck.setCiteStyle', { style: e.target.value || null }, { label: 'Citation style' })}
      >
        <option value="">{`From the project: ${fromProject}`}</option>
        {[...CSL_STYLE_NAMES, ...CITE_STYLES].map((name) => (
          <option key={name} value={name}>
            {CITE_STYLE_LABELS[name] ?? name}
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
        <Cmd id="file.exportNotes" label="Notes" large />
        <Cmd id="file.exportSheet" label="Sheet" large />
        <Cmd id="file.exportPng" label="PNG" large />
        <Cmd id="file.exportCut" label="Cut File" large />
        <DpiSelect />
      </Group>
      <Group label="Help">
        <Cmd id="help.shortcuts" short="Shortcuts" large />
        <Cmd id="app.palette" short="Commands" large />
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
        <div className="rb-split">
          <Cmd id="slide.new" large />
          <LayoutMenu />
        </div>
        <Cmd id="slide.newChild" short="Child Slide" large />
        <div className="rb-stack">
          <Cmd id="slide.duplicate" />
          <Cmd id="slide.delete" />
          <HideSlideCmd />
        </div>
        <div className="rb-stack">
          <Cmd id="slide.promote" short="Promote" />
          <Cmd id="slide.demote" short="Demote" />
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
        <div className="rb-stack">
          <Cmd id="arrange.clip" short="Clip" />
          <Cmd id="arrange.releaseClip" short="Release" />
        </div>
        <div className="rb-stack">
          <Cmd id="arrange.repeat" />
          <Cmd id="arrange.repeatTransform" short="Again" />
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
  const systemFonts = useSystemFonts((s) => s.families);
  const known = [...FONT_ROLES, ...FONT_FAMILIES, ...systemFonts] as readonly string[];
  // Electron grants local-font access without a gesture, so the list is read when the ribbon opens.
  useEffect(() => loadSystemFonts([...FONT_FAMILIES, ...Object.values(fonts)]), [fonts]);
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
            <optgroup label="Fonts that travel with the deck">
              {FONT_FAMILIES.map((f) => (
                <option key={f} value={f} style={{ fontFamily: f }}>
                  {f}
                </option>
              ))}
            </optgroup>
            {systemFonts.length > 0 && (
              <optgroup label="Fonts on this computer">
                {systemFonts.map((f) => (
                  <option key={f} value={f} style={{ fontFamily: f }}>
                    {f}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <SizeCombo value={t?.fontSize ?? null} sizes={FONT_SIZES} disabled={!t} onCommit={setFontSize} />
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
          <Cmd id="format.alert" iconOnly pressed={t?.marks.alert ?? false} />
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

const BLOCK_MENU = ['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'example', 'remark', 'proof', 'algorithm'].map((k) => `insert.block.${k}`);

/** Sides of the next regular polygon. */
function PolygonSides(): ReactElement {
  const sides = useEditor((s) => s.polygonSides);
  return (
    <label className="rb-field" title="Sides of the next polygon">
      <select aria-label="Polygon sides" value={sides} onChange={(e) => useEditor.setState({ polygonSides: Number(e.target.value) })}>
        {[3, 4, 5, 6, 7, 8, 10, 12].map((n) => (
          <option key={n} value={n}>
            {n} sides
          </option>
        ))}
      </select>
    </label>
  );
}

/** Insert › Block: a menu of styled blocks (decision 0014). */
/** A sketch of a starter layout for the New Slide menu (M28): the title bar and the body columns. */
function LayoutThumb({ layout }: { layout: SlideLayout }): ReactElement {
  const cols = layout === 'titleBody' ? 1 : layout === 'twoColumns' ? 2 : layout === 'threeColumns' ? 3 : 0;
  const w = (40 - 2 * (cols - 1)) / Math.max(cols, 1);
  return (
    <svg className="layout-thumb" width="48" height="27" viewBox="0 0 48 27" aria-hidden>
      <rect x="0.5" y="0.5" width="47" height="26" fill="#fff" stroke="currentColor" strokeOpacity="0.5" />
      {layout !== 'blank' && <rect x="4" y="3" width="40" height="5" fill="currentColor" opacity="0.7" />}
      {Array.from({ length: cols }, (_, i) => (
        <rect key={i} x={4 + i * (w + 2)} y="11" width={w} height="13" fill="currentColor" opacity="0.25" />
      ))}
    </svg>
  );
}

/** The ▾ beside New Slide: a new slide with one of the starter layouts (M28). */
function LayoutMenu(): ReactElement {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(anchor, open);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.layout-menu')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return (
    <div className="layout-menu" ref={anchor}>
      <button
        type="button"
        className="rb rb-split-open"
        title="Choose a layout for the new slide"
        aria-label="New slide layouts"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        ▾
      </button>
      {open && (
        <div className="block-menu-pop layout-menu-pop" role="menu" aria-label="Slide layouts" style={popStyle}>
          {SLIDE_LAYOUTS.map((layout) => (
            <button
              key={layout}
              type="button"
              role="menuitem"
              data-command={`slide.layout.${layout}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                runAppCommand(`slide.layout.${layout}`);
              }}
            >
              <LayoutThumb layout={layout} />
              {SLIDE_LAYOUT_NAMES[layout]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BlockMenu(): ReactElement {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(anchor, open);
  const enabled = useEditor((s) => s.currentSlideId !== null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.block-menu')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const item = (id: string) => (
    <button
      key={id}
      type="button"
      role="menuitem"
      data-command={id}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        setOpen(false);
        runAppCommand(id);
      }}
    >
      {appCommand(id).title}
    </button>
  );
  return (
    <div className="block-menu" ref={anchor}>
      <button
        type="button"
        className="rb rb-large"
        disabled={!enabled}
        title="Insert a theorem, proof or algorithm block"
        aria-label="Block"
        aria-haspopup="menu"
        aria-expanded={open}
        data-command="insert.block"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="insert.block" />
        <span>Block ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label="Blocks" style={popStyle}>
          {BLOCK_MENU.map(item)}
          <hr />
          {item('insert.latexAlgorithm')}
        </div>
      )}
    </div>
  );
}

/**
 * A ribbon button with a menu of the deck's symbols (decision 0023): Insert Symbol puts one on the
 * slide; Redefine Symbol makes the selection a symbol's new content.
 */
function SymbolMenu({ kind }: { kind: 'insert' | 'redefine' }): ReactElement {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(anchor, open);
  const symbols = useEditor((s) => s.deck.symbols);
  const enabled = useEditor((s) => s.currentSlideId !== null && (symbols?.length ?? 0) > 0 && (kind === 'insert' || (s.selection.length > 0 && s.editingId === null)));
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.symbol-menu')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const label = kind === 'insert' ? 'Insert Symbol' : 'Redefine Symbol';
  return (
    <div className="block-menu symbol-menu" ref={anchor}>
      <button
        type="button"
        className="rb"
        disabled={!enabled}
        title={kind === 'insert' ? 'Put an instance of one of the deck\'s symbols on the slide' : 'Make the selected objects the new content of a symbol; every instance updates'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-command={`symbol.${kind}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name={`symbol.${kind}`} />
        <span>{kind === 'insert' ? 'Insert' : 'Redefine'} ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label={label} style={popStyle}>
          {(symbols ?? []).map((d) => (
            <button
              key={d.id}
              type="button"
              role="menuitem"
              data-symbol={d.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                if (kind === 'insert') placeSymbol(d.id);
                else redefineSymbol(d.id);
              }}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function InsertTab(): ReactElement {
  return (
    <>
      <Group label="Tables">
        <TablePicker />
        <Cmd id="insert.liveTable" large />
      </Group>
      <Group label="Pictures">
        <Cmd id="insert.picture" large />
        <Cmd id="insert.livePicture" large />
        <Cmd id="insert.video" large />
      </Group>
      <Group label="Text">
        <Cmd id="insert.text" large />
        <Cmd id="insert.equation" large />
        <Cmd id="insert.displayEquation" large />
        <Cmd id="insert.latex" large />
        <Cmd id="insert.paperFloat" label="Paper Float" large />
        <BlockMenu />
        <Cmd id="insert.code" large />
        <Cmd id="insert.slideNumber" large />
        <div className="rb-stack">
          <Cmd id="insert.agenda" />
          <Cmd id="insert.sectionField" />
          <Cmd id="insert.value" label="Value" />
        </div>
      </Group>
      <Group label="Citations">
        <Cmd id="insert.references" large />
        <CiteStyleSelect />
      </Group>
      <Group label="Shapes">
        <Cmd id="insert.rect" large />
        <Cmd id="insert.ellipse" large />
        <Cmd id="insert.line" large />
        <Cmd id="insert.arrow" large />
        <div className="rb-stack">
          <Cmd id="insert.polygon" />
          <PolygonSides />
          <Cmd id="insert.star" />
        </div>
        <div className="rb-stack">
          <Cmd id="insert.blockArrow" />
          <Cmd id="insert.pen" />
        </div>
        <div className="rb-stack">
          <Cmd id="insert.freeform" />
          <Cmd id="insert.scribble" />
        </div>
      </Group>
      <Group label="Connectors">
        <Cmd id="insert.connector" large />
        <Cmd id="insert.elbow" large />
      </Group>
      <Group label="Symbols">
        <Cmd id="symbol.make" large />
        <div className="rb-stack">
          <SymbolMenu kind="insert" />
          <SymbolMenu kind="redefine" />
          <Cmd id="symbol.detach" short="Detach" />
        </div>
      </Group>
    </>
  );
}

const PICKER_ROWS = 8;
const PICKER_COLS = 10;

/** Insert › Table: a button with a rows × columns grid to pick the size from. */
function TablePicker(): ReactElement {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(anchor, open);
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const enabled = useEditor((s) => s.currentSlideId !== null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.table-picker')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const [hr, hc] = hover;
  return (
    <div className="table-picker" ref={anchor}>
      <button
        type="button"
        className="rb rb-large"
        disabled={!enabled}
        title="Insert a table"
        aria-label="Table"
        aria-haspopup="true"
        aria-expanded={open}
        data-command="insert.table"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setHover([0, 0]);
          setOpen(!open);
        }}
      >
        <Icon name="insert.table" />
        <span>Table ▾</span>
      </button>
      {open && (
        <div className="table-picker-pop" role="dialog" aria-label="Table size" style={popStyle}>
          <div className="table-picker-label">{hr > 0 ? `${hc} × ${hr} table` : 'Insert table'}</div>
          <div className="table-picker-grid" style={{ gridTemplateColumns: `repeat(${PICKER_COLS}, 14px)` }} onMouseLeave={() => setHover([0, 0])}>
            {Array.from({ length: PICKER_ROWS * PICKER_COLS }, (_, i) => {
              const r = Math.floor(i / PICKER_COLS) + 1;
              const c = (i % PICKER_COLS) + 1;
              return (
                <button
                  key={i}
                  type="button"
                  className={r <= hr && c <= hc ? 'on' : ''}
                  aria-label={`${c} by ${r}`}
                  data-size={`${r}x${c}`}
                  onMouseEnter={() => setHover([r, c])}
                  onFocus={() => setHover([r, c])}
                  onClick={() => {
                    setOpen(false);
                    insertTable(r, c);
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function BordersSelect(): ReactElement {
  const borders = useEditor((s) => selectedTable(s)?.style.borders ?? 'horizontal');
  return (
    <label className="rb-field">
      <span>Borders</span>
      <select value={borders} aria-label="Table borders" onChange={(e) => setBorders(e.target.value as TableBorders)}>
        {TABLE_BORDERS.map((b) => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
      </select>
    </label>
  );
}

const VERTICAL_LABELS: Record<TableVerticals | 'preset', string> = {
  preset: 'As the borders',
  none: 'None',
  inner: 'Between columns',
  outer: 'Left and right edges',
  all: 'All',
};

/** Vertical lines for the whole table, overriding the border preset's. */
function VerticalsSelect(): ReactElement {
  const verticals = useEditor((s) => selectedTable(s)?.style.verticals ?? 'preset');
  return (
    <label className="rb-field">
      <span>Vertical lines</span>
      <select value={verticals} aria-label="Vertical lines" onChange={(e) => setVerticals(e.target.value === 'preset' ? null : (e.target.value as TableVerticals))}>
        {(['preset', ...TABLE_VERTICALS] as const).map((v) => (
          <option key={v} value={v}>
            {VERTICAL_LABELS[v]}
          </option>
        ))}
      </select>
    </label>
  );
}

const RULE_LABELS: Record<ColumnRule | 'none', string> = { none: 'None', left: 'Left side', right: 'Right side', both: 'Both sides' };

/** A vertical line beside the cursor's column, like `|` in a LaTeX column spec. */
function ColumnRuleSelect(): ReactElement {
  const rule = useEditor((s) => {
    const t = selectedTable(s);
    return (t && t.columns[s.cell?.col ?? 0]?.rule) ?? 'none';
  });
  return (
    <label className="rb-field">
      <span>Column lines</span>
      <select value={rule} aria-label="Column lines" onChange={(e) => setColumnRule(e.target.value === 'none' ? null : (e.target.value as ColumnRule))}>
        {(['none', ...COLUMN_RULES] as const).map((r) => (
          <option key={r} value={r}>
            {RULE_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The contextual Table tab, shown while a table is selected. */
function TableTab(): ReactElement {
  const style = useEditor((s) => selectedTable(s)?.style);
  const live = useEditor((s) => selectedTable(s)?.live !== undefined);
  return (
    <>
      <Group label="Rows & Columns">
        <div className="rb-stack rb-compact">
          <Cmd id="table.insertRowAbove" short="Row Above" />
          <Cmd id="table.insertRowBelow" short="Row Below" />
          <Cmd id="table.deleteRows" />
        </div>
        <div className="rb-stack rb-compact">
          <Cmd id="table.insertColumnLeft" short="Column Left" />
          <Cmd id="table.insertColumnRight" short="Column Right" />
          <Cmd id="table.deleteColumns" />
        </div>
      </Group>
      <Group label="Merge">
        <Cmd id="table.mergeCells" large />
        <Cmd id="table.splitCell" large />
      </Group>
      <Group label="Alignment">
        <Cmd id="table.alignLeft" iconOnly />
        <Cmd id="table.alignCenter" iconOnly />
        <Cmd id="table.alignRight" iconOnly />
        <Cmd id="table.alignDecimal" iconOnly />
      </Group>
      <Group label="Style">
        <div className="rb-stack rb-compact">
          <Cmd id="table.headerRow" pressed={style?.headerRow ?? false} />
          <Cmd id="table.firstColumn" pressed={style?.firstColumn ?? false} />
          <Cmd id="table.bandedRows" pressed={style?.bandedRows ?? false} />
        </div>
        <div className="rb-stack">
          <BordersSelect />
          <VerticalsSelect />
          <ColumnRuleSelect />
        </div>
      </Group>
      {live && (
        <Group label="Live">
          <Cmd id="table.refresh" large />
          <Cmd id="table.freeze" large />
          <Cmd id="table.makeStatic" large />
        </Group>
      )}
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

/** A length setting of the deck, shown in its units; commits on Enter or leaving the field. */
function LengthField({ label, value, onCommit }: { label: string; value: number; onCommit: (pt: number) => void }): ReactElement {
  const units = useEditor((s) => s.deck.units);
  const shown = String(Math.round(fromPt(value, units) * 1000) / 1000);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && v > 0 && text !== shown) onCommit(toPt(v, units));
    else setText(shown);
  };
  return (
    <label className="rb-field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        size={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(shown);
        }}
      />
      <span className="muted">{units}</span>
    </label>
  );
}

function ViewTab(): ReactElement {
  const grid = useEditor((s) => s.deck.grid);
  const nudge = useEditor((s) => s.deck.nudge ?? 1);
  const measuring = useEditor((s) => s.tool === 'measure');
  const notes = useEditor((s) => s.showNotes);
  const guides = useEditor((s) => s.showGuides);
  return (
    <>
      <Group label="Grid">
        <Cmd id="view.grid" pressed={grid?.show ?? false} large />
        <Cmd id="view.snapGrid" pressed={grid?.snap ?? false} large />
        <LengthField label="Spacing" value={grid?.spacing ?? 36} onCommit={(spacing) => dispatch('deck.setGrid', { spacing }, { label: 'Grid spacing' })} />
      </Group>
      <Group label="Guides">
        <Cmd id="view.guides" short="Show" pressed={guides} large />
        <Cmd id="view.guideV" short="Vertical" large />
        <Cmd id="view.guideH" short="Horizontal" large />
        <Cmd id="view.clearGuides" short="Clear" large />
      </Group>
      <Group label="Measure">
        <Cmd id="view.measure" pressed={measuring} large />
      </Group>
      <Group label="Show">
        <Cmd id="view.notes" pressed={notes} large />
      </Group>
      <Group label="Nudge">
        <LengthField label="Arrow keys move" value={nudge} onCommit={(n) => dispatch('deck.setNudge', { nudge: n }, { label: 'Nudge distance' })} />
      </Group>
    </>
  );
}

/** Illustrator-style drawing (decision 0027): merge shapes, convert to outlines, recolor, masks. */
function ShapeFormatTab(): ReactElement {
  return (
    <>
      <Group label="Merge Shapes">
        <Cmd id="shape.unite" short="Unite" large />
        <div className="rb-stack">
          <Cmd id="shape.intersect" short="Intersect" />
          <Cmd id="shape.subtract" short="Subtract" />
          <Cmd id="shape.exclude" short="Exclude" />
        </div>
      </Group>
      <Group label="Convert">
        <Cmd id="shape.outlineStroke" large />
        <Cmd id="shape.textToOutlines" short="Text to Outlines" large />
      </Group>
      <Group label="Color">
        <Cmd id="shape.recolor" large />
      </Group>
      <Group label="Mask">
        <div className="rb-stack">
          <Cmd id="arrange.clip" short="Clipping Mask" />
          <Cmd id="arrange.mask" short="Opacity Mask" />
          <Cmd id="arrange.releaseMask" short="Release Opacity Mask" />
        </div>
      </Group>
    </>
  );
}

export function Ribbon(): ReactElement {
  const [chosen, setTab] = useState<Tab>('Home');
  const tableSelected = useEditor(hasTable);
  const somethingSelected = useEditor((s) => s.selection.length > 0);
  // The Table and Shape Format tabs are contextual: they show while a table or other objects are selected.
  const shapesSelected = somethingSelected && !tableSelected;
  const tab: Tab = (chosen === 'Table' && !tableSelected) || (chosen === 'Shape Format' && !shapesSelected) ? 'Home' : chosen;
  const tabs = TABS.filter((name) => (name !== 'Table' || tableSelected) && (name !== 'Shape Format' || shapesSelected));
  return (
    <header className="ribbon">
      <div className="ribbon-tabs" role="tablist">
        <span className="brand">ComboDeck</span>
        <QuickAccess />
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={[tab === name ? 'tab active' : 'tab', name === 'Table' || name === 'Shape Format' ? 'contextual' : ''].join(' ').trim()}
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
        {tab === 'View' && <ViewTab />}
        {tab === 'Table' && <TableTab />}
        {tab === 'Shape Format' && <ShapeFormatTab />}
        {tab === 'Slide Show' && (
          <Group label="Start Slide Show">
            <Cmd id="show.fromStart" large />
            <Cmd id="show.fromCurrent" large />
            <Cmd id="show.presenterView" large />
          </Group>
        )}
      </div>
    </header>
  );
}
