/**
 * The ribbon (decision 0034): a header row with quick access, the tabs and the Present button, and
 * the tabs Home, Insert, Draw, Deck and View, plus Table while a table is selected.
 */
import { SLIDE_LAYOUTS, SLIDE_LAYOUT_NAMES, type SlideLayout, CITE_STYLES, CITE_STYLE_LABELS, CSL_STYLE_NAMES, citeStyleTitle, COLUMN_RULES, TABLE_BORDERS, TABLE_VERTICALS, UNITS, fromPt, toPt, type ColumnRule, type SlideObject, type Stroke, type TableBorders, type TableVerticals, type Unit } from '@combodeck/core';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from 'react';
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
import { selectedObjects } from '../editor/drawCommands.ts';
import { rememberFill, rememberStroke, restoredStroke } from './lastPaint.ts';
import { Icon } from './icons.tsx';
import { shortcutLabel } from '../editor/shortcuts.ts';

const TABS = ['Home', 'Insert', 'Draw', 'Deck', 'View', 'Table'] as const;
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
  className,
}: {
  id: string;
  label?: string;
  /** Shorter visible text; the accessible name stays the full title. */
  short?: string;
  large?: boolean;
  iconOnly?: boolean;
  pressed?: boolean;
  className?: string;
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
      className={[large ? 'rb rb-large' : 'rb', pressed ? 'pressed' : '', iconOnly ? 'rb-icon' : '', className ?? ''].join(' ').trim()}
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

/** A dropdown's open state: it closes on a click outside its anchor or on Escape. */
function useMenu(): { open: boolean; setOpen: (open: boolean) => void; anchor: RefObject<HTMLDivElement | null>; popStyle: CSSProperties } {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const popStyle = useDropdownStyle(anchor, open);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !anchor.current?.contains(e.target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return { open, setOpen, anchor, popStyle };
}

/** A menu item that runs an app command, with its keys on the right. */
function CmdItem({ id, label, close }: { id: string; label?: string; close: () => void }): ReactElement {
  const command = appCommand(id);
  const enabled = useEditor((s) => (command.enabled ? command.enabled(s) : true));
  const keys = shortcutLabel(id);
  return (
    <button
      type="button"
      role="menuitem"
      className="menu-item"
      disabled={!enabled}
      data-command={id}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        close();
        runAppCommand(id);
      }}
    >
      <Icon name={id} />
      <span className="menu-label">{label ?? command.title}</span>
      {keys && <span className="menu-keys">{keys}</span>}
    </button>
  );
}

/**
 * A command button with a ▾ beside it that opens a menu: clicking the button runs the command,
 * clicking ▾ shows the related ones.
 */
function SplitMenu({
  id,
  label,
  short,
  large = false,
  iconOnly = false,
  className,
  menuLabel,
  children,
}: {
  id: string;
  label?: string;
  short?: string;
  large?: boolean;
  iconOnly?: boolean;
  className?: string;
  menuLabel: string;
  children: (close: () => void) => ReactNode;
}): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  return (
    <div className={['rb-split', className ?? ''].join(' ').trim()} ref={anchor}>
      <Cmd id={id} large={large} iconOnly={iconOnly} {...(label ? { label } : {})} {...(short ? { short } : {})} />
      <div className="split-open-wrap">
        <button
          type="button"
          className="rb rb-split-open"
          title={`More: ${menuLabel}`}
          aria-label={menuLabel}
          aria-haspopup="menu"
          aria-expanded={open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen(!open)}
        >
          ▾
        </button>
      </div>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label={menuLabel} style={popStyle}>
          {children(() => setOpen(false))}
        </div>
      )}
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
    <label className="menu-field">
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

/** Save with a ▾ for the rest of what the File tab held: Save As, New, Open, the folder, exports. */
function SaveMenu(): ReactElement {
  const dir = useEditor((s) => s.dir);
  const autosave = useEditor((s) => s.autosave);
  return (
    <SplitMenu id="file.save" iconOnly className="save-menu" menuLabel="Save and file">
      {(close) => (
        <>
          <div className="menu-note" title={dir ?? undefined}>
            {dir ? (autosave ? 'Every change is saved to ' : 'AutoSave is off. Save (Ctrl+S) writes your changes to ') : 'This deck has not been saved yet. Save As… chooses a folder for it.'}
            {dir && <code>{dir}</code>}
          </div>
          <CmdItem id="file.save" close={close} />
          <CmdItem id="file.saveAs" close={close} />
          <hr />
          <CmdItem id="file.new" close={close} />
          <CmdItem id="file.open" close={close} />
          <CmdItem id="file.showFolder" close={close} />
          <hr />
          <CmdItem id="file.exportPdf" close={close} />
          <CmdItem id="file.exportHandout" label="Export Handout PDF…" close={close} />
          <CmdItem id="file.exportNotes" label="Export Notes PDF…" close={close} />
          <CmdItem id="file.exportSheet" label="Export Print Sheet PDF…" close={close} />
          <CmdItem id="file.exportPng" close={close} />
          <DpiSelect />
          <CmdItem id="file.exportCut" label="Export Cut File…" close={close} />
        </>
      )}
    </SplitMenu>
  );
}

/** The header's left end: AutoSave, Save ▾, Undo, Redo and the clipboard. */
function QuickAccess(): ReactElement {
  const autosave = useEditor((s) => s.autosave);
  const untitled = useEditor((s) => s.dir === null);
  return (
    <div className="quick-access" role="toolbar" aria-label="Quick access">
      <label className="autosave" title={untitled ? 'AutoSave starts once the deck is saved (Save ▾ › Save As…)' : 'Save every change as it is made'}>
        <input type="checkbox" role="switch" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} aria-label="AutoSave" />
        <span>AutoSave</span>
      </label>
      <SaveMenu />
      <Cmd id="edit.undo" iconOnly />
      <Cmd id="edit.redo" iconOnly />
      <span className="qa-sep" aria-hidden />
      <Cmd id="edit.cut" iconOnly />
      <Cmd id="edit.copy" iconOnly />
      <Cmd id="edit.paste" iconOnly />
      <Cmd id="edit.duplicate" iconOnly />
    </div>
  );
}

/** The header's right end: the command palette, the shortcuts card and Present ▾. */
function HeaderTools(): ReactElement {
  return (
    <div className="header-tools" role="toolbar" aria-label="Help and presenting">
      <Cmd id="app.palette" iconOnly />
      <Cmd id="help.shortcuts" iconOnly />
      <SplitMenu id="show.fromCurrent" label="Present" short="Present" className="present-menu" menuLabel="Slide show">
        {(close) => (
          <>
            <CmdItem id="show.fromCurrent" close={close} />
            <CmdItem id="show.fromStart" close={close} />
            <CmdItem id="show.presenterView" close={close} />
          </>
        )}
      </SplitMenu>
    </div>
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
          <Cmd id="slide.promote" iconOnly />
          <Cmd id="slide.demote" iconOnly />
        </div>
      </Group>
      <FontGroup />
      <ParagraphGroup />
      <StyleGroup />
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
        <AlignMenu />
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
            <optgroup label="Fonts saved with this deck">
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

type Filled = Extract<SlideObject, { type: 'rect' | 'ellipse' | 'shape' | 'text' | 'path' | 'code' }>;
type Stroked = Exclude<SlideObject, { type: 'group' | 'image' | 'table' | 'latex' | 'references' | 'symbol' }>;
const STROKE_WEIGHTS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4.5, 6] as const;
let styleEdit = 0;

/**
 * Fill, outline color and outline weight of the selected objects, as in the Format panel's Style
 * section (shown on Home and Draw).
 */
function StyleGroup(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const selection = useEditor((s) => s.selection);
  const slideId = useEditor((s) => s.currentSlideId);
  const theme = useEditor((s) => s.theme);
  const objects = useMemo(() => selectedObjects(useEditor.getState()), [deck, selection, slideId]);
  const filled = objects.filter((o): o is Filled => ['rect', 'ellipse', 'shape', 'text', 'path', 'code'].includes(o.type));
  const stroked = objects.filter((o): o is Stroked => !['group', 'image', 'table', 'latex', 'references', 'symbol'].includes(o.type));
  const fill = filled.length > 0 && filled.length === objects.length ? filled[0]!.fill : null;
  const stroke = stroked.length > 0 && stroked.length === objects.length ? stroked[0]!.stroke : undefined;
  const DEFAULT_STROKE: Stroke = { color: 'accent1', width: 1, ...theme.defaults.shape.stroke, dash: 'solid', cap: 'butt', join: 'miter' };
  const update = (targets: SlideObject[], label: string, props: (o: SlideObject) => Record<string, unknown> | null) => {
    if (!slideId) return;
    const key = `ribbon-style-${++styleEdit}`;
    for (const o of targets) {
      const p = props(o);
      if (p) dispatch('object.update', { slide: slideId, id: o.id, props: p }, { label, coalesceKey: key });
    }
    return key;
  };
  const setFill = (c: string) => {
    if (!slideId) return;
    const key = `ribbon-style-${++styleEdit}`;
    const label = c === 'none' ? 'No fill' : 'Fill color';
    const graded = filled.filter((o) => 'gradient' in o && o.gradient);
    // A plain color replaces a gradient, in the same undo step.
    if (graded.length) dispatch('shape.setGradient', { slide: slideId, ids: graded.map((o) => o.id), gradient: null }, { label, coalesceKey: key });
    for (const o of filled) {
      if (c === 'none') rememberFill(slideId, o.id, o.fill);
      dispatch('object.update', { slide: slideId, id: o.id, props: { fill: c } }, { label, coalesceKey: key });
    }
  };
  const setStroke = (patch: Partial<Stroke> | null, label: string) =>
    update(stroked, label, (o) => {
      const s = (o as Stroked).stroke;
      if (patch === null) {
        rememberStroke(slideId!, o.id, s);
        return { stroke: null };
      }
      return { stroke: { ...(s ?? restoredStroke(slideId!, o.id, DEFAULT_STROKE)), ...patch } };
    });
  // Lines must keep a stroke; shapes may drop theirs ("No outline").
  const mayDropStroke = stroked.length > 0 && stroked.every((o) => filled.includes(o as Filled));
  return (
    <Group label="Style">
      <div className="rb-stack rb-style">
        <div className="rb-row">
          <span className="rb-style-label">Fill</span>
          <ColorPicker
            label="Fill"
            compact
            none="No fill"
            disabled={fill === null}
            value={fill ?? 'none'}
            onChange={setFill}
          />
        </div>
        <div className="rb-row">
          <span className="rb-style-label">Outline</span>
          <ColorPicker
            label="Outline"
            compact
            {...(mayDropStroke ? { none: 'No outline' } : {})}
            disabled={stroke === undefined}
            value={stroke ? stroke.color : 'none'}
            onChange={(c) => setStroke(c === 'none' ? null : { color: c }, c === 'none' ? 'No outline' : 'Outline color')}
          />
          <SizeCombo
            value={stroke ? Number(stroke.width.toFixed(2)) : null}
            sizes={STROKE_WEIGHTS}
            label="Outline weight"
            fromEmpty
            disabled={stroke === undefined}
            onCommit={(w) => setStroke({ width: Math.max(0, w) }, 'Outline weight')}
          />
          <span className="muted rb-unit">pt</span>
        </div>
      </div>
    </Group>
  );
}

/** Align ▾ on Home: the eight align and distribute buttons and what they align to. */
function AlignMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const alignTo = useEditor((s) => s.alignTo);
  const enabled = useEditor((s) => s.selection.length > 0);
  return (
    <div className="align-menu" ref={anchor}>
      <button
        type="button"
        className="rb rb-large"
        disabled={!enabled}
        title="Align or distribute the selected objects"
        aria-label="Align"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-command="align.menu"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="align.menu" />
        <span>Align ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop align-pop" role="dialog" aria-label="Align and distribute" style={popStyle}>
          <div className="align-pop-row">
            <Cmd id="align.left" iconOnly />
            <Cmd id="align.center" iconOnly />
            <Cmd id="align.right" iconOnly />
            <Cmd id="align.distributeH" iconOnly />
          </div>
          <div className="align-pop-row">
            <Cmd id="align.top" iconOnly />
            <Cmd id="align.middle" iconOnly />
            <Cmd id="align.bottom" iconOnly />
            <Cmd id="align.distributeV" iconOnly />
          </div>
          <label className="menu-field">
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
        </div>
      )}
    </div>
  );
}

const BLOCK_MENU = ['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'example', 'remark', 'proof', 'algorithm'].map((k) => `insert.block.${k}`);

/** Sides of the next regular polygon, or points of the next star. */
function CountSelect({ kind }: { kind: 'sides' | 'points' }): ReactElement {
  const key = kind === 'sides' ? 'polygonSides' : 'starPoints';
  const value = useEditor((s) => s[key]);
  const choices = kind === 'sides' ? [3, 4, 5, 6, 7, 8, 10, 12] : [4, 5, 6, 7, 8, 10, 12, 16, 24];
  return (
    <select
      className="rb-count"
      aria-label={kind === 'sides' ? 'Polygon sides' : 'Star points'}
      title={kind === 'sides' ? 'Sides of the next polygon' : 'Points of the next star'}
      value={value}
      onChange={(e) => useEditor.setState({ [key]: Number(e.target.value) })}
    >
      {choices.map((n) => (
        <option key={n} value={n}>
          {n} {kind}
        </option>
      ))}
    </select>
  );
}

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
  const { open, setOpen, anchor, popStyle } = useMenu();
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

/** Insert › Block: a menu of styled blocks (decision 0014). */
function BlockMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const enabled = useEditor((s) => s.currentSlideId !== null);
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

/** Insert: content made elsewhere or with a structure of its own. */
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
      <Group label="Academic">
        <Cmd id="insert.latex" large />
        <Cmd id="insert.code" large />
        <BlockMenu />
        <Cmd id="insert.paperFloat" label="Paper Float" large />
        <Cmd id="insert.value" label="Value" large />
      </Group>
    </>
  );
}

/** Draw: text boxes, equations, shapes and what Illustrator does to them (decision 0027). */
function DrawTab(): ReactElement {
  return (
    <>
      <Group label="Text">
        <div className="rb-stack">
        <Cmd id="insert.text" />
        <SplitMenu id="insert.equation" menuLabel="Equation kinds">
          {(close) => (
            <>
              <CmdItem id="insert.equation" label="Equation (in the text, or a new box)" close={close} />
              <CmdItem id="insert.displayEquation" label="Display equation (on its own line)" close={close} />
            </>
          )}
        </SplitMenu>
        </div>
      </Group>
      <Group label="Shapes">
        <div className="rb-stack">
          <div className="rb-row">
            <Cmd id="insert.rect" iconOnly />
            <Cmd id="insert.ellipse" iconOnly />
            <Cmd id="insert.line" iconOnly />
            <Cmd id="insert.arrow" iconOnly />
            <Cmd id="insert.blockArrow" iconOnly />
            <Cmd id="insert.connector" iconOnly />
            <Cmd id="insert.elbow" iconOnly />
          </div>
          <div className="rb-row">
            <Cmd id="insert.polygon" iconOnly />
            <CountSelect kind="sides" />
            <Cmd id="insert.star" iconOnly />
            <CountSelect kind="points" />
          </div>
        </div>
        <div className="rb-stack">
          <Cmd id="insert.pen" />
          <Cmd id="insert.freeform" />
          <Cmd id="insert.scribble" />
        </div>
      </Group>
      <StyleGroup />
      <Group label="Combine">
        <div className="rb-stack">
          <div className="rb-row">
            <Cmd id="shape.unite" iconOnly />
            <Cmd id="shape.intersect" iconOnly />
          </div>
          <div className="rb-row">
            <Cmd id="shape.subtract" iconOnly />
            <Cmd id="shape.exclude" iconOnly />
          </div>
        </div>
      </Group>
      <Group label="Clip and Mask">
        <div className="rb-stack">
          <Cmd id="arrange.clip" short="Clip" />
          <Cmd id="arrange.mask" short="Opacity Mask" />
          <Cmd id="arrange.release" short="Release" />
        </div>
      </Group>
      <Group label="Convert">
        <div className="rb-stack">
          <Cmd id="shape.outlineStroke" />
          <Cmd id="shape.textToOutlines" short="Text to Outlines" />
          <Cmd id="shape.recolor" />
        </div>
      </Group>
      <Group label="Repeat">
        <div className="rb-stack">
          <Cmd id="arrange.repeat" />
          <Cmd id="arrange.repeatTransform" short="Again" />
        </div>
      </Group>
      <Group label="Symbols">
        <div className="rb-stack">
          <Cmd id="symbol.make" short="Make" />
          <SymbolMenu kind="insert" />
        </div>
        <div className="rb-stack">
          <SymbolMenu kind="redefine" />
          <Cmd id="symbol.detach" short="Detach" />
        </div>
      </Group>
    </>
  );
}

/** Deck: settings that change every slide, the fields that count slides, and citations. */
function DeckTab(): ReactElement {
  return (
    <>
      <Group label="Setup">
        <Cmd id="design.slideSize" label="Slide Size…" large />
        <UnitsSelect />
      </Group>
      <Group label="Look">
        <Cmd id="design.theme" label="Theme…" large />
        <Cmd id="slide.newMaster" short="New Master" large />
        <Cmd id="slide.detach" large />
      </Group>
      <Group label="Math">
        <Cmd id="design.macros" label="Macros…" large />
      </Group>
      <Group label="Fields">
        <Cmd id="insert.slideNumber" large />
        <div className="rb-stack">
          <Cmd id="insert.agenda" />
          <Cmd id="insert.sectionField" />
        </div>
      </Group>
      <Group label="Citations">
        <Cmd id="insert.references" large />
        <CiteStyleSelect />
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

export function Ribbon(): ReactElement {
  const [chosen, setTab] = useState<Tab>('Home');
  const tableSelected = useEditor(hasTable);
  // Table is contextual: it shows while a table is selected.
  const tab: Tab = chosen === 'Table' && !tableSelected ? 'Home' : chosen;
  const tabs = TABS.filter((name) => name !== 'Table' || tableSelected);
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
            className={[tab === name ? 'tab active' : 'tab', name === 'Table' ? 'contextual' : ''].join(' ').trim()}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
        <span className="ribbon-spacer" />
        <HeaderTools />
      </div>
      <div className="ribbon-body" role="tabpanel" aria-label={tab}>
        {tab === 'Home' && <HomeTab />}
        {tab === 'Insert' && <InsertTab />}
        {tab === 'Draw' && <DrawTab />}
        {tab === 'Deck' && <DeckTab />}
        {tab === 'View' && <ViewTab />}
        {tab === 'Table' && <TableTab />}
      </div>
    </header>
  );
}
