/**
 * The ribbon (decision 0034): a header row with quick access, the tabs and the Present button, and
 * the tabs Home (slides, text, design), Insert (media and outside sources), Draw (shapes, style,
 * arrange and the Illustrator tools), Review (comments, changes and AI features, decision 0050) and
 * View, plus Table while a table is selected.
 */
import { canHoldText, walkObjects, SLIDE_LAYOUTS, SLIDE_LAYOUT_NAMES, type SlideLayout, type LayoutDef, type Slide, CITE_STYLES, CITE_STYLE_LABELS, CSL_STYLE_NAMES, citeStyleTitle, COLUMN_RULES, TABLE_BORDERS, TABLE_VERTICALS, UNITS, fromPt, toPt, type ColumnRule, type SlideObject, type Stroke, type TableBorders, type TableVerticals, type Unit } from '@combodeck/core';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from 'react';
import { useDropdownStyle } from './dropdown.ts';
import { appCommand, isEnabled, newSlide, placeSymbol, redefineSymbol, runAppCommand } from '../editor/appCommands.ts';
import { dispatch, openDeck, setAutosave, useEditor } from '../editor/store.ts';
import { FONT_ROLES } from '@combodeck/core';
import { SlideContent } from '@combodeck/render';
import { ColorPicker } from './ColorPicker.tsx';
import { BORDER_NAMES, FIT_LABELS, ParagraphFields, StyleSection, fieldsOf, fitOf, setFit, type Fit } from './PropertiesPanel.tsx';
import { PlainSections } from './Section.tsx';
import { RibbonRotation, RibbonSizeFields } from './PositionSize.tsx';
import { SizeCombo } from './Stepper.tsx';
import { loadSystemFonts, useSystemFonts } from './systemFonts.ts';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  setColor,
  setColorOpacity,
  setFontFamily,
  setFontSize,
  textState,
  type TextState,
  verticalAlignOf,
} from '../editor/textCommands.ts';
import { useTextEditor } from '../text/active.ts';
import { hasTable, insertTable, selectedTable, setBorders, setColumnRule, setVerticals } from '../editor/tableCommands.ts';
import { selectedObjects } from '../editor/drawCommands.ts';
import { rememberFill, rememberStroke, rememberStrokeOpacity, restoredStroke } from './lastPaint.ts';
import { Icon } from './icons.tsx';
import { BrandMark } from './AboutDialog.tsx';
import { shortcutLabel } from '../editor/shortcuts.ts';
import { AUTO_SUBMIT_WARNING, EDIT_HELP, EDIT_NAMES, EDIT_SHORT, PICTURE_NAMES, PRESET_NAMES, setAutoSubmit, setEdits, useAi, type AiEdits, type PictureSetting, type Preset } from '../editor/ai.ts';
import { useReview } from '../editor/review.ts';
import { AI_COMMANDS } from '../editor/reviewCommands.ts';
import { AI_OFF_TIP } from './CommentsPanel.tsx';
import { Sub } from './SubMenu.tsx';
import { GUIDES } from '../../../shared/guides.ts';

const TABS = ['Home', 'Draw', 'Insert', 'Review', 'View', 'Table'] as const;
const TOOL_COMMANDS = new Set(['insert.rect', 'insert.ellipse', 'insert.line', 'insert.arrow', 'insert.text', 'insert.polygon', 'insert.star', 'insert.blockArrow', 'insert.freeform', 'insert.pen', 'insert.scribble', 'insert.connector', 'insert.elbow']);
type Tab = (typeof TABS)[number];

/** A label without a trailing "…": the ribbon and its menus leave it off (decision 0034). */
/** A command's title as shown: no ellipsis (a title may still carry one from older decks' scripts). */
const plain = (text: string): string => text.replace(/…/g, '');

/** A ribbon button bound to an app command; disabled when the command is. */
function Cmd({
  id,
  label,
  large = false,
  iconOnly = false,
  pressed: pressedProp,
  short,
  className,
  tip,
}: {
  id: string;
  label?: string;
  /** Tooltip in place of the command's title. */
  tip?: string;
  /** Shorter visible text; the accessible name stays the full title. */
  short?: string;
  large?: boolean;
  iconOnly?: boolean;
  pressed?: boolean;
  className?: string;
}): ReactElement {
  const command = appCommand(id);
  // Review commands also depend on the review and AI state (decision 0050).
  useReview();
  const aiOn = useAi((s) => s.on);
  const enabled = useEditor((s) => isEnabled(command, s));
  const toolPressed = useEditor((s) => (TOOL_COMMANDS.has(id) ? s.tool === id.slice('insert.'.length) : undefined));
  const pressed = pressedProp ?? toolPressed;
  const undoLabel = useEditor((s) => (id === 'edit.undo' ? s.undoLabel : id === 'edit.redo' ? s.redoLabel : undefined));
  const keys = shortcutLabel(id);
  const title = AI_COMMANDS.has(id) && !aiOn ? AI_OFF_TIP : tip ?? (undoLabel ? `${command.title} ${undoLabel}` : command.title) + (keys ? ` (${keys})` : '');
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
      {!iconOnly && <span>{plain(short ?? label ?? command.title)}</span>}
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

/** A menu item that runs an app command, with its keys on the right; `checked` makes it a check item. */
export function CmdItem({ id, label, close, checked }: { id: string; label?: string; close: () => void; checked?: boolean }): ReactElement {
  const command = appCommand(id);
  useReview();
  const enabled = useEditor((s) => isEnabled(command, s));
  const keys = shortcutLabel(id);
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      {...(checked !== undefined ? { 'aria-checked': checked } : {})}
      className={checked ? 'menu-item checked' : 'menu-item'}
      disabled={!enabled}
      data-command={id}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        close();
        runAppCommand(id);
      }}
    >
      <Icon name={id} />
      <span className="menu-label">{plain(label ?? command.title)}</span>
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

/**
 * A big button in two parts, like New Slide: the icon runs `id`, the label below it opens a menu.
 */
function BigSplit({ id, label, menuLabel, title, className, children }: { id: string; label: string; menuLabel: string; title: string; className?: string; children: (close: () => void) => ReactNode }): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const command = appCommand(id);
  const enabled = useEditor((s) => isEnabled(command, s));
  const keys = shortcutLabel(id);
  return (
    <div className={['new-slide', className ?? ''].join(' ').trim()} ref={anchor}>
      <button
        type="button"
        className="rb new-slide-top"
        disabled={!enabled}
        title={plain(command.title) + (keys ? ` (${keys})` : '')}
        aria-label={command.title}
        data-command={id}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => runAppCommand(id)}
      >
        <Icon name={id} />
      </button>
      <button
        type="button"
        className="rb new-slide-bottom"
        title={title}
        aria-label={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span>{label} ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label={menuLabel} style={popStyle}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/**
 * Insert › References ▾: the icon adds a reference list; the menu adds one too and picks the deck's
 * citation style (M24): a built-in style, or the project's `cite_style`.
 */
function ReferencesButton(): ReactElement {
  const style = useEditor((s) => s.deck.citeStyle);
  const projectStyle = useEditor((s) => s.project?.citeStyle);
  const fromProject = projectStyle ? (CITE_STYLE_LABELS[projectStyle] ?? citeStyleTitle(projectStyle)) : CITE_STYLE_LABELS['author-year-footer'];
  const choices: [string, string][] = [['', `From the project: ${fromProject}`], ...[...CSL_STYLE_NAMES, ...CITE_STYLES].map((n): [string, string] => [n, CITE_STYLE_LABELS[n] ?? n])];
  return (
    <BigSplit id="insert.references" label="References" menuLabel="References and citation style" title="Insert a reference list, or choose the citation style" className="references-menu">
      {(close) => (
        <>
          <CmdItem id="insert.references" close={close} />
          <hr />
          <div className="menu-note">Citation style</div>
          {choices.map(([value, name]) => (
            <button
              key={value || 'project'}
              type="button"
              role="menuitemradio"
              aria-checked={(style ?? '') === value}
              className={(style ?? '') === value ? 'menu-item checked' : 'menu-item'}
              data-cite-style={value || 'project'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                close();
                dispatch('deck.setCiteStyle', { style: value || null }, { label: 'Citation style' });
              }}
            >
              <span className="menu-label">{name}</span>
            </button>
          ))}
        </>
      )}
    </BigSplit>
  );
}

/**
 * File ▾, at the header's left end: what the File tab held. The deck's file, AutoSave, Save As,
 * New, Open and the folder, and the exports, in one menu. Save itself has its own button beside it
 * (Ctrl+S). A menu, not a tab: every item is a one-off action (decision 0034, tenth round).
 */
function FileMenu(): ReactElement {
  const dir = useEditor((s) => s.dir);
  // A .cdh deck shows its file; a folder deck its folder (decision 0044).
  const where = useEditor((s) => s.file ?? s.dir);
  const autosave = useEditor((s) => s.autosave);
  const { open, setOpen, anchor, popStyle } = useMenu();
  const close = () => setOpen(false);
  return (
    <div className="save-menu" ref={anchor}>
      <button
        type="button"
        className="rb save-button"
        title="Save, open and export the deck"
        aria-label="File"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span>File ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label="File" style={popStyle}>
          <div className="menu-note menu-path" title={where ?? undefined}>
            {where ? <code>{where}</code> : 'Not saved yet'}
          </div>
          <label className="menu-check autosave" title={dir === null ? 'AutoSave starts once the deck is saved' : 'Save every change as it is made'}>
            <input type="checkbox" role="switch" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} aria-label="AutoSave" />
            AutoSave
          </label>
          <hr />
          <CmdItem id="file.save" close={close} />
          <CmdItem id="file.saveAs" close={close} />
          <CmdItem id="file.saveAsFolder" close={close} />
          <CmdItem id="file.exportPortable" label="Save a Copy" close={close} />
          <hr />
          <CmdItem id="file.new" close={close} />
          <CmdItem id="file.open" close={close} />
          <RecentDecks close={close} />
          <CmdItem id="file.showFolder" close={close} />
          <CmdItem id="file.trustedFolders" close={close} />
          <hr />
          <CmdItem id="file.exportPdf" close={close} />
          <CmdItem id="file.exportImages" close={close} />
          <CmdItem id="file.exportCut" label="Export Vector File" close={close} />
          <CmdItem id="file.exportSheet" label="Export Print Sheet" close={close} />
        </div>
      )}
    </div>
  );
}

/**
 * File ▾ › Open Recent: a row that unfolds the decks last opened or saved, newest first. A deck
 * opens here when this window holds nothing yet, else in a new window, as with Open.
 */
function RecentDecks({ close }: { close: () => void }): ReactElement {
  const [list, setList] = useState<string[] | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  useEffect(() => {
    let live = true;
    void window.combodeck.deck.recent().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);
  const empty = list !== null && list.length === 0;
  const parts = (p: string) => {
    const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    return { name: p.slice(i + 1), folder: p.slice(0, Math.max(0, i)) };
  };
  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-expanded={unfolded}
        className="menu-item"
        disabled={empty}
        title={empty ? 'No decks opened yet' : 'The decks you opened or saved last'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setUnfolded(!unfolded)}
      >
        <Icon name="file.openRecent" />
        <span className="menu-label">Open Recent</span>
        <span className="menu-keys">{unfolded ? '▾' : '▸'}</span>
      </button>
      {unfolded &&
        list?.map((p) => {
          const { name, folder } = parts(p);
          return (
            <button
              key={p}
              type="button"
              role="menuitem"
              className="menu-item recent-deck"
              title={p}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                close();
                void openDeck(p);
              }}
            >
              <span className="menu-label">{name}</span>
              <span className="recent-folder">{folder}</span>
            </button>
          );
        })}
    </>
  );
}

/**
 * The header's left end: File ▾ and Save, then Undo and Redo, then Cut, Copy and Paste (in the order
 * of X, C and V on the keyboard), Duplicate and the Format Painter.
 */
function QuickAccess(): ReactElement {
  const painting = useEditor((s) => s.painter !== null);
  return (
    <div className="quick-access" role="toolbar" aria-label="Quick access">
      <FileMenu />
      <Cmd id="file.save" iconOnly />
      <Cmd id="edit.undo" iconOnly />
      <Cmd id="edit.redo" iconOnly />
      <Cmd id="edit.cut" iconOnly />
      <Cmd id="edit.copy" iconOnly />
      <Cmd id="edit.paste" iconOnly />
      <Cmd id="edit.duplicate" iconOnly />
      <Cmd id="format.painter" iconOnly pressed={painting} />
    </div>
  );
}

/**
 * Help ▾ (decision 0054): Example Slides › (a practice copy of a guide's slides, in a new window),
 * User Guides › (a guide's page, in the guide window), Keyboard Shortcuts and About ComboDeck.
 */
function HelpMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const [sub, setSub] = useState<'examples' | 'guides' | null>(null);
  const close = () => {
    setOpen(false);
    setSub(null);
  };
  const subProps = (name: 'examples' | 'guides') => ({ open: sub === name, setOpen: (o: boolean) => setSub(o ? name : sub === name ? null : sub) });
  return (
    <div className="help-menu" ref={anchor}>
      <button
        type="button"
        className="rb"
        title="Example slides, user guides and keyboard shortcuts"
        aria-label="Help"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="help.menu" />
        <span>Help ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label="Help" style={popStyle}>
          <Sub label="Example Slides" {...subProps('examples')}>
            {GUIDES.filter((g) => g.slides).map((g) => (
              <CmdItem key={g.id} id={`help.example.${g.id}`} label={g.title} close={close} />
            ))}
          </Sub>
          <Sub label="User Guides" {...subProps('guides')}>
            {GUIDES.map((g) => (
              <CmdItem key={g.id} id={`help.guide.${g.id}`} label={g.title} close={close} />
            ))}
          </Sub>
          <div className="menu-plain" onMouseEnter={() => setSub(null)}>
            <hr />
            <CmdItem id="help.shortcuts" close={close} />
            <CmdItem id="help.about" close={close} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The header's right end: Find ▾, Help ▾, Commands (the command palette) and Present ▾. */
function HeaderTools(): ReactElement {
  return (
    <div className="header-tools" role="toolbar" aria-label="Help and presenting">
      {/* Help first, where a new user looks for it. */}
      <HelpMenu />
      <SplitMenu id="edit.find" short="Find" className="find-menu" menuLabel="Find and replace">
        {(close) => (
          <>
            <CmdItem id="edit.find" close={close} />
            <CmdItem id="edit.replace" close={close} />
          </>
        )}
      </SplitMenu>
      <Cmd id="app.palette" short="Commands" />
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
  return <Cmd id="slide.toggleHidden" short="Hide" pressed={hidden} />;
}

function HomeTab(): ReactElement {
  return (
    <>
      <Group label="Slides">
        <NewSlideButton />
        <InheritButton />
        <div className="rb-stack">
          <Cmd id="slide.duplicate" short="Duplicate" />
          <Cmd id="slide.delete" short="Delete" />
          <HideSlideCmd />
        </div>
      </Group>
      <FontGroup />
      <ParagraphGroup />
      <Group label="Design">
        <Cmd id="design.slideSize" label="Slide Size" large />
        <Cmd id="design.theme" label="Theme" large />
      </Group>
      <Group label="Header & Footer">
        <Cmd id="design.footer" short="Header & Footer" large />
        <div className="rb-stack">
          <Cmd id="insert.agenda" />
          <Cmd id="insert.sectionField" />
        </div>
      </Group>
    </>
  );
}

/** Draw › Arrange: stacking order, grouping and Align ▾. */
function ArrangeGroup(): ReactElement {
  return (
    <Group label="Arrange">
      {/* All the way (the stacked squares) or one step (the arrow), towards the word at the end. */}
      <div className="rb-stack rb-order">
        <div className="rb-row">
          <Cmd id="arrange.front" iconOnly />
          <Cmd id="arrange.forward" iconOnly />
          <span className="rb-order-label">Front</span>
        </div>
        <div className="rb-row">
          <Cmd id="arrange.back" iconOnly />
          <Cmd id="arrange.backward" iconOnly />
          <span className="rb-order-label">Back</span>
        </div>
      </div>
      <div className="rb-stack">
        <Cmd id="arrange.group" />
        <Cmd id="arrange.ungroup" />
      </div>
      <AlignMenu />
    </Group>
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
  return (
    <Group label="Font">
      <FontControls />
    </Group>
  );
}

/** The font, size, styles, effects and color of the text: Home › Font, and Draw › Style's text popover. */
function FontControls(): ReactElement {
  const t = useTextState();
  const fonts = useEditor((s) => s.theme.fonts);
  const systemFonts = useSystemFonts((s) => s.families);
  const known = [...FONT_ROLES, ...FONT_FAMILIES, ...systemFonts] as readonly string[];
  // Electron grants local-font access without a gesture, so the list is read when the ribbon opens.
  useEffect(() => loadSystemFonts([...FONT_FAMILIES, ...Object.values(fonts)]), [fonts]);
  return (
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
          <EffectsMenu t={t} />
          <Cmd id="format.clear" iconOnly />
          <ColorPicker label="Font color" compact disabled={!t} value={t?.color ?? 'text'} onChange={setColor} opacity={t?.colorOpacity} onOpacity={setColorOpacity} />
        </div>
      </div>
  );
}

/**
 * Font › Effects ▾: the text styles used less often (strikethrough, subscript, superscript, alert).
 * The button shows as pressed while the text has one of them.
 */
function EffectsMenu({ t }: { t: TextState | null }): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const close = () => setOpen(false);
  const any = Boolean(t && (t.marks.strike || t.marks.subscript || t.marks.superscript || t.marks.alert));
  return (
    <div className="effects-menu" ref={anchor}>
      <button
        type="button"
        className={any ? 'rb pressed' : 'rb'}
        disabled={!t}
        title="Strikethrough, subscript, superscript and alert"
        aria-label="Text effects"
        aria-haspopup="menu"
        aria-expanded={open}
        data-command="format.effects"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span>Effects ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label="Text effects" style={popStyle}>
          <CmdItem id="format.strike" checked={t?.marks.strike ?? false} close={close} />
          <CmdItem id="format.subscript" checked={t?.marks.subscript ?? false} close={close} />
          <CmdItem id="format.superscript" checked={t?.marks.superscript ?? false} close={close} />
          <CmdItem id="format.alert" checked={t?.marks.alert ?? false} close={close} />
        </div>
      )}
    </div>
  );
}

function ParagraphGroup(): ReactElement {
  const t = useTextState();
  const v = useEditor(verticalAlignOf);
  return (
    <Group label="Paragraph">
      <div className="rb-stack rb-paragraph">
        <div className="rb-row">
          <Cmd id="format.bullets" iconOnly pressed={t?.list === 'bullet'} />
          <Cmd id="format.numbering" iconOnly pressed={t?.list === 'ordered'} />
          <Cmd id="format.outdent" iconOnly />
          <Cmd id="format.indent" iconOnly />
          <span className="rb-sep" />
          <SpacingMenu />
          <FitMenu />
        </div>
        <div className="rb-row">
          <Cmd id="format.alignLeft" iconOnly pressed={t?.align === 'left'} />
          <Cmd id="format.alignCenter" iconOnly pressed={t?.align === 'center'} />
          <Cmd id="format.alignRight" iconOnly pressed={t?.align === 'right'} />
          <Cmd id="format.justify" iconOnly pressed={t?.align === 'justify'} />
          <span className="rb-sep" />
          <Cmd id="format.valignTop" iconOnly pressed={v === 'top'} />
          <Cmd id="format.valignMiddle" iconOnly pressed={v === 'middle'} />
          <Cmd id="format.valignBottom" iconOnly pressed={v === 'bottom'} />
        </div>
      </div>
    </Group>
  );
}

/**
 * Paragraph › Spacing ▾: line spacing, and the indent and hanging of lists, for the selected text
 * (or the text being edited), as in PowerPoint's Paragraph dialog.
 */
/** The selected objects that hold text (or the one being edited), on the current slide. */
function useTextHosts() {
  const deck = useEditor((s) => s.deck);
  const selection = useEditor((s) => s.selection);
  const editingId = useEditor((s) => s.editingId);
  const slideId = useEditor((s) => s.currentSlideId);
  const hosts = useMemo(() => {
    const slide = deck.slides.find((x) => x.id === slideId);
    if (!slide) return [];
    const ids = editingId ? [editingId] : selection;
    return [...walkObjects(slide.objects)].filter((o) => ids.includes(o.id)).filter(canHoldText);
  }, [deck, selection, editingId, slideId]);
  return { slideId, hosts };
}

function SpacingMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const { slideId, hosts } = useTextHosts();
  return (
    <div className="spacing-menu" ref={anchor}>
      <button
        type="button"
        className="rb"
        disabled={hosts.length === 0}
        title="Line spacing, and the indent of bulleted and numbered lists"
        aria-label="Paragraph spacing"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-command="format.spacing"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="format.spacing" />
        <span className="rb-caret">▾</span>
      </button>
      {open && slideId && hosts.length > 0 && (
        <div className="block-menu-pop spacing-pop" role="dialog" aria-label="Paragraph spacing" style={popStyle}>
          <ParagraphFields slideId={slideId} boxes={hosts} note />
        </div>
      )}
    </div>
  );
}

/** Paragraph › Fit ▾: how the selected text fits its box (the panel's Fit, decision 0020). */
function FitMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const { slideId, hosts } = useTextHosts();
  const first = hosts[0];
  const current = first ? fitOf(fieldsOf(first)) : undefined;
  const fits: Fit[] = hosts.length > 0 && hosts.every((o) => o.type === 'text') ? ['grow', 'shrink', 'fit', 'none'] : ['shrink', 'fit', 'none'];
  return (
    <div className="spacing-menu" ref={anchor}>
      <button
        type="button"
        className="rb"
        disabled={hosts.length === 0}
        title="How the text fits its box: resize the box, shrink the text, or keep the text size"
        aria-label="Fit text"
        aria-haspopup="menu"
        aria-expanded={open}
        data-command="format.fit"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="format.fit" />
        <span className="rb-caret">▾</span>
      </button>
      {open && slideId && hosts.length > 0 && (
        <div className="block-menu-pop" role="menu" aria-label="Fit text" style={popStyle}>
          {fits.map((fit) => (
            <button
              key={fit}
              type="button"
              role="menuitemradio"
              aria-checked={fit === current}
              className={fit === current ? 'menu-item checked' : 'menu-item'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                setFit(slideId, hosts, fit);
              }}
            >
              <span className="menu-label">{FIT_LABELS[fit]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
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
  const setFillOpacity = (v: number, key: string) => {
    for (const o of filled) dispatch('object.update', { slide: slideId!, id: o.id, props: { fillOpacity: v >= 1 ? undefined : v } }, { label: 'Fill opacity', coalesceKey: key });
  };
  const setStrokeOpacity = (v: number, key: string) => {
    for (const o of stroked) {
      const s = o.stroke;
      if (!s) {
        // No outline: keep the opacity for when it comes back (lastPaint.ts).
        if (slideId) rememberStrokeOpacity(slideId, o.id, v, DEFAULT_STROKE);
        continue;
      }
      const { opacity: _old, ...rest } = s;
      dispatch('object.update', { slide: slideId!, id: o.id, props: { stroke: v >= 1 ? rest : { ...rest, opacity: v } } }, { label: 'Outline opacity', coalesceKey: key });
    }
  };
  // Lines must keep a stroke; shapes may drop theirs ("No outline").
  const mayDropStroke = stroked.length > 0 && stroked.every((o) => filled.includes(o as Filled));
  const t = useTextState();
  return (
    <Group label="Style">
      <div className="rb-stack rb-style">
        <div className="rb-row">
          <StylePop icon="style.fill" label="Fill settings" title="Fill: its type, a gradient, and its opacity" disabled={fill === null}>
            {slideId && <StyleSection slideId={slideId} objects={objects} part="fill" />}
          </StylePop>
          <ColorPicker
            label="Fill"
            compact
            none="No fill"
            disabled={fill === null}
            value={fill ?? 'none'}
            onChange={setFill}
            opacity={filled[0]?.fillOpacity}
            onOpacity={setFillOpacity}
          />
          {/* Recolor works on colors, so it sits with them (decision 0034, seventh round). */}
          <Cmd id="shape.recolor" className="rb-style-recolor" />
        </div>
        <div className="rb-row">
          <StylePop icon="style.outline" label="Outline settings" title="Outline: its weight, dashes, ends and corners" disabled={stroke === undefined}>
            {slideId && <StyleSection slideId={slideId} objects={objects} part="outline" />}
          </StylePop>
          <ColorPicker
            label="Outline"
            compact
            {...(mayDropStroke ? { none: 'No outline' } : {})}
            disabled={stroke === undefined}
            value={stroke ? stroke.color : 'none'}
            opacity={stroke ? stroke.opacity : stroked[0] && slideId ? restoredStroke(slideId, stroked[0].id, DEFAULT_STROKE).opacity : undefined}
            onOpacity={setStrokeOpacity}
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
        <div className="rb-row">
          <StylePop icon="style.text" label="Font settings" className="font-pop" title="Font: the typeface, size, bold, italic, underline and effects" disabled={!t}>
            <FontControls />
          </StylePop>
          <ColorPicker label="Text color" compact disabled={!t} value={t?.color ?? 'text'} onChange={setColor} opacity={t?.colorOpacity} onOpacity={setColorOpacity} />
          <SizeCombo value={t?.fontSize ?? null} sizes={FONT_SIZES} label="Font size" disabled={!t} onCommit={setFontSize} />
          <span className="muted rb-unit">pt</span>
        </div>
      </div>
    </Group>
  );
}

/**
 * One of Draw › Style's row icons (panel review): clicking it opens that row's full settings, the
 * Format panel's Fill or Outline section, or the Font controls.
 */
function StylePop({ icon, label, title, disabled, className, children }: { icon: string; label: string; title: string; disabled: boolean; className?: string; children: ReactNode }): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  return (
    <div className="style-pop-anchor" ref={anchor}>
      <button
        type="button"
        className="rb-style-label rb-style-icon rb-style-button"
        title={title}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name={icon} />
      </button>
      {open && !disabled && (
        <div className={className ? `style-pop properties ${className}` : 'style-pop properties'} role="dialog" aria-label={label} style={popStyle}>
          <PlainSections value>{children}</PlainSections>
        </div>
      )}
    </div>
  );
}

/** Draw › Transform › Flip ▾: Flip Horizontal and Flip Vertical (decision 0038). */
function FlipMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const enabled = useEditor((s) => s.selection.length > 0);
  const close = () => setOpen(false);
  return (
    <div className="flip-menu" ref={anchor}>
      <button
        type="button"
        className="rb rb-icon rb-icon-menu"
        disabled={!enabled}
        title="Flip the selected objects: a mirror image"
        aria-label="Flip"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="arrange.flipH" />
        <span className="rb-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && enabled && (
        <div className="block-menu-pop" role="menu" aria-label="Flip" style={popStyle}>
          <CmdItem id="arrange.flipH" close={close} />
          <CmdItem id="arrange.flipV" close={close} />
        </div>
      )}
    </div>
  );
}

function AlignMenu(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const alignTo = useEditor((s) => s.alignTo);
  const keep = useEditor((s) => s.alignKeepSpacing);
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
              value={keep ? 'slide' : alignTo}
              disabled={keep}
              onChange={(e) => useEditor.setState({ alignTo: e.target.value as 'selection' | 'slide' })}
            >
              <option value="selection">Selection</option>
              <option value="slide">Slide</option>
            </select>
          </label>
          <label className="menu-check" title="Move the selected objects together, as one block, so they keep their places relative to each other. They align to the slide.">
            <input type="checkbox" checked={keep} onChange={(e) => useEditor.setState({ alignKeepSpacing: e.target.checked })} />
            Keep spacing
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
          {n}
        </option>
      ))}
    </select>
  );
}

const NO_LAYOUTS: readonly LayoutDef[] = [];

/** A small picture of one of the deck's own layouts (decision 0045), drawn like a slide thumbnail. */
function DeckLayoutThumb({ layout }: { layout: LayoutDef }): ReactElement {
  const slides = useEditor((s) => s.deck.slides);
  const title = useEditor((s) => s.deck.title);
  const size = useEditor((s) => s.deck.slideSize);
  const deck = useMemo(() => ({ slides, title }), [slides, title]);
  const slide = useMemo<Slide>(() => {
    const own: Slide = { id: layout.id, objects: layout.objects };
    if (layout.parent !== undefined && slides.some((x) => x.id === layout.parent)) {
      own.parent = layout.parent;
      if (layout.hide) own.hide = layout.hide;
      if (layout.restyle) own.restyle = layout.restyle;
    }
    if (layout.footer === false) own.footer = false;
    return own;
  }, [layout, slides]);
  // 46 px: the 48 px picture less its 1 px border on each side.
  const scale = 46 / (size.width * (96 / 72));
  return (
    <span className="layout-thumb-slide" aria-hidden>
      <span style={{ display: 'block', transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <SlideContent slide={slide} size={size} deck={deck} />
      </span>
    </span>
  );
}

/** A sketch of a starter layout for the New Slide menu (M28): the title bar and the body columns. */
function LayoutThumb({ layout }: { layout: SlideLayout }): ReactElement {
  if (layout === 'titleSidebar') {
    return (
      <svg className="layout-thumb" width="48" height="27" viewBox="0 0 48 27" aria-hidden>
        <rect x="0.5" y="0.5" width="47" height="26" fill="#fff" stroke="currentColor" strokeOpacity="0.5" />
        <rect x="4" y="3" width="24" height="5" fill="currentColor" opacity="0.7" />
        <rect x="4" y="11" width="24" height="13" fill="currentColor" opacity="0.25" />
        <rect x="30" y="2" width="14" height="23" fill="currentColor" opacity="0.4" />
      </svg>
    );
  }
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

/**
 * New Slide as in PowerPoint: the icon adds a blank slide; the label below it, the larger part,
 * opens the starter layouts (M28).
 */
function NewSlideButton(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const layouts = useEditor((s) => s.deck.layouts) ?? NO_LAYOUTS;
  const command = appCommand('slide.new');
  const keys = shortcutLabel('slide.new');
  return (
    <div className="new-slide layout-menu" ref={anchor}>
      <button
        type="button"
        className="rb new-slide-top"
        title={command.title + (keys ? ` (${keys})` : '')}
        aria-label={command.title}
        data-command="slide.new"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => runAppCommand('slide.new')}
      >
        <Icon name="slide.new" />
      </button>
      <button
        type="button"
        className="rb new-slide-bottom"
        title="Choose a layout for the new slide"
        aria-label="New slide layouts"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span>New Slide ▾</span>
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
          {layouts.length > 0 && (
            <>
              <hr />
              <div className="menu-note">This deck&apos;s layouts</div>
              {layouts.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="menuitem"
                  data-layout={l.id}
                  title={`A new slide that starts as a copy of the layout ${l.name}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setOpen(false);
                    newSlide(l.id);
                  }}
                >
                  <DeckLayoutThumb layout={l} />
                  {l.name}
                </button>
              ))}
            </>
          )}
          <hr />
          <CmdItem id="slide.saveLayout" close={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/**
 * Inherit, built like New Slide: the icon adds a slide that inherits from this one (a build step);
 * Inherit ▾ holds that, Detach from Parent, Promote and Demote.
 */
function InheritButton(): ReactElement {
  return (
    <BigSplit id="slide.newChild" label="Inherit" menuLabel="Inheritance" title="Inherit, detach, promote or demote this slide" className="inherit-menu">
      {(close) => (
        <>
          <CmdItem id="slide.newChild" close={close} />
          <CmdItem id="slide.detach" close={close} />
          <hr />
          <CmdItem id="slide.promote" close={close} />
          <CmdItem id="slide.demote" close={close} />
        </>
      )}
    </BigSplit>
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
        className="rb"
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

/** Insert: content made elsewhere or with a structure of its own, symbols, and the header and footer. */
function InsertTab(): ReactElement {
  return (
    <>
      <Group label="Pictures">
        <Cmd id="insert.picture" large />
        <Cmd id="insert.livePicture" large />
        <Cmd id="insert.video" large />
      </Group>
      <Group label="Table">
        <TablePicker />
        <Cmd id="insert.liveTable" large />
      </Group>
      <Group label="Math & Code">
        <Cmd id="insert.equation" short="Equation" large />
        <Cmd id="insert.latex" large />
        <div className="rb-stack">
          <Cmd id="insert.code" />
          <BlockMenu />
        </div>
        <div className="rb-stack">
          <Cmd id="insert.paperFloat" label="Paper Float" />
          <Cmd id="insert.value" label="Value" />
        </div>
        <Cmd id="design.macros" label="Macros" large />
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
      <Group label="Citations">
        <ReferencesButton />
      </Group>
    </>
  );
}

/** Draw: text boxes, shapes, style and what Illustrator does to them (decision 0027). */
function DrawTab(): ReactElement {
  return (
    <>
      <Group label="Position & Size">
        <RibbonSizeFields />
      </Group>
      <Group label="Transform">
        {/* Icons for Flip ▾, Repeat and Again above the rotation field (decision 0034, eighth round). */}
        <div className="rb-stack rb-transform">
          <div className="rb-row">
            <FlipMenu />
            <Cmd id="arrange.repeat" iconOnly />
            <Cmd id="arrange.repeatTransform" iconOnly />
          </div>
          <RibbonRotation />
        </div>
      </Group>
      <StyleGroup />
      <ArrangeGroup />
      <Group label="Shapes">
        <div className="rb-stack rb-shapes">
          <div className="rb-row">
            <Cmd id="insert.text" iconOnly />
            <Cmd id="insert.rect" iconOnly />
            <Cmd id="insert.ellipse" iconOnly />
            <Cmd id="insert.line" iconOnly />
            <Cmd id="insert.arrow" iconOnly />
          </div>
          <div className="rb-row">
            <Cmd id="insert.connector" iconOnly />
            <Cmd id="insert.elbow" iconOnly />
            <Cmd id="insert.pen" iconOnly />
            <Cmd id="insert.freeform" iconOnly />
            <Cmd id="insert.scribble" iconOnly />
          </div>
          <div className="rb-row">
            <span className="rb-with-count">
              <Cmd id="insert.polygon" iconOnly />
              <CountSelect kind="sides" />
            </span>
            <span className="rb-with-count">
              <Cmd id="insert.star" iconOnly />
              <CountSelect kind="points" />
            </span>
            <Cmd id="insert.blockArrow" iconOnly />
          </div>
        </div>
      </Group>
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
      <Group label="Clip & Mask">
        <div className="rb-stack">
          <Cmd id="arrange.clip" short="Clip" />
          <Cmd id="arrange.mask" short="Mask" />
          <Cmd id="arrange.release" short="Release" />
        </div>
      </Group>
      <Group label="Path">
        <div className="rb-stack">
          <Cmd id="shape.outlineStroke" />
          <Cmd id="shape.convertToPath" />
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

function BordersSelect({ disabled = false }: { disabled?: boolean }): ReactElement {
  const borders = useEditor((s) => selectedTable(s)?.style.borders ?? 'all');
  return (
    <label className="rb-field">
      <span>Borders</span>
      <select value={borders} disabled={disabled} aria-label="Table borders" onChange={(e) => setBorders(e.target.value as TableBorders)}>
        {TABLE_BORDERS.map((b) => (
          <option key={b} value={b}>
            {BORDER_NAMES[b]}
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
function VerticalsSelect({ disabled = false }: { disabled?: boolean }): ReactElement {
  const verticals = useEditor((s) => selectedTable(s)?.style.verticals ?? 'preset');
  return (
    <label className="rb-field">
      <span>Vertical lines</span>
      <select value={verticals} disabled={disabled} aria-label="Vertical lines" onChange={(e) => setVerticals(e.target.value === 'preset' ? null : (e.target.value as TableVerticals))}>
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
function ColumnRuleSelect({ disabled = false }: { disabled?: boolean }): ReactElement {
  const rule = useEditor((s) => {
    const t = selectedTable(s);
    return (t && t.columns[s.cell?.col ?? 0]?.rule) ?? 'none';
  });
  return (
    <label className="rb-field">
      <span>Column lines</span>
      <select value={rule} disabled={disabled} aria-label="Column lines" onChange={(e) => setColumnRule(e.target.value === 'none' ? null : (e.target.value as ColumnRule))}>
        {(['none', ...COLUMN_RULES] as const).map((r) => (
          <option key={r} value={r}>
            {RULE_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Table Style › Lines ▾: the border preset, vertical lines and the cursor column's lines. */
function LinesMenu({ disabled }: { disabled: boolean }): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  return (
    <div className="lines-menu" ref={anchor}>
      <button
        type="button"
        className="rb rb-large"
        disabled={disabled}
        title="Borders and lines of the table"
        aria-label="Table lines"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-command="table.lines"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="table.lines" />
        <span>Lines ▾</span>
      </button>
      {open && !disabled && (
        <div className="block-menu-pop lines-pop" role="dialog" aria-label="Table lines" style={popStyle}>
          <div className="rb-form">
            <BordersSelect />
            <VerticalsSelect />
            <ColumnRuleSelect />
          </div>
        </div>
      )}
    </div>
  );
}

/** The Table tab (decision 0034, fifth round): shown only while a table is selected. */
function TableTab(): ReactElement {
  const table = useEditor(hasTable);
  const style = useEditor((s) => selectedTable(s)?.style);
  const live = useEditor((s) => selectedTable(s)?.live !== undefined);
  const cellValign = useEditor((s) => {
    const t = selectedTable(s);
    const c = s.cell;
    return t && c ? (t.rows[Math.min(c.row, c.row2)]?.cells[Math.min(c.col, c.col2)]?.valign ?? 'middle') : null;
  });
  return (
    <>
      <Group label="Rows & Columns">
        <div className="rb-stack">
          <Cmd id="table.insertRowAbove" short="Above" />
          <Cmd id="table.insertRowBelow" short="Below" />
          <Cmd id="table.deleteRows" short="Delete" />
        </div>
        <div className="rb-stack">
          <Cmd id="table.insertColumnLeft" short="Left" />
          <Cmd id="table.insertColumnRight" short="Right" />
          <Cmd id="table.deleteColumns" short="Delete" />
        </div>
        <div className="rb-stack">
          <Cmd id="table.mergeCells" short="Merge" />
          <Cmd id="table.splitCell" short="Split" />
        </div>
      </Group>
      <Group label="Alignment">
        <div className="rb-stack">
          <div className="rb-row">
            <Cmd id="table.alignLeft" iconOnly />
            <Cmd id="table.alignCenter" iconOnly />
            <Cmd id="table.alignRight" iconOnly />
            <Cmd id="table.alignJustify" iconOnly />
            <Cmd id="table.alignDecimal" iconOnly />
          </div>
          <div className="rb-row">
            <Cmd id="format.valignTop" iconOnly pressed={cellValign === 'top'} />
            <Cmd id="format.valignMiddle" iconOnly pressed={cellValign === 'middle'} />
            <Cmd id="format.valignBottom" iconOnly pressed={cellValign === 'bottom'} />
          </div>
        </div>
      </Group>
      <Group label="Table Style">
        <div className="rb-stack">
          <Cmd id="table.headerRow" pressed={style?.headerRow ?? false} />
          <Cmd id="table.firstColumn" pressed={style?.firstColumn ?? false} />
          <Cmd id="table.bandedRows" pressed={style?.bandedRows ?? false} />
        </div>
        <LinesMenu disabled={!table} />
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
      <span className="rb-length">
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        size={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(shown);
        }}
      />
      <span className="muted">{units}</span>
      </span>
    </label>
  );
}

/** Auto-submit Prompts (decision 0050 §6): off by default; the first time it is turned on, a warning asks. */
/** AI Settings ▾: the AI assistant, the slide pictures it is offered, and Auto-submit Prompts. */
function AiSettings(): ReactElement {
  const on = useAi((s) => s.on);
  const preset = useAi((s) => s.preset);
  const custom = useAi((s) => s.custom);
  const pictures = useAi((s) => s.pictures);
  const auto = useAi((s) => s.autoSubmit);
  const running = useAi((s) => s.terminal.status === 'running');
  const { open, setOpen, anchor, popStyle } = useMenu();
  const radio = <T extends string>(value: T, current: T, label: string, pick: (v: T) => void) => (
    <button
      key={value}
      type="button"
      role="menuitemradio"
      aria-checked={current === value}
      className={current === value ? 'menu-item checked' : 'menu-item'}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => pick(value)}
    >
      <span className="menu-label">{label}</span>
    </button>
  );
  return (
    <div className="ai-settings" ref={anchor}>
      <button
        type="button"
        className="rb"
        disabled={!on}
        title={on ? 'Choose the AI assistant, the slide pictures it gets, and whether prompts are sent at once' : AI_OFF_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="review.aiSettings" />
        <span>AI Settings ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop ai-settings-pop" role="menu" aria-label="AI Settings" style={popStyle}>
          <div className="menu-note">AI assistant{running ? ' (used the next time it starts)' : ''}</div>
          {(Object.keys(PRESET_NAMES) as Preset[]).map((p) => radio(p, preset, PRESET_NAMES[p], (v) => useAi.setState({ preset: v })))}
          {preset === 'custom' && (
            <label className="menu-field">
              <span>Command</span>
              <input
                type="text"
                aria-label="Custom AI assistant command"
                placeholder="assistant --mcp-config {mcpConfig}"
                defaultValue={custom}
                onBlur={(e) => useAi.setState({ custom: e.target.value.trim() })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') useAi.setState({ custom: e.currentTarget.value.trim() });
                }}
              />
            </label>
          )}
          {preset === 'custom' && <div className="menu-note small">{'{mcpConfig}'} stands for the path of a file that connects the assistant to this deck.</div>}
          <hr />
          <div className="menu-note">Slide pictures for the AI assistant</div>
          {(Object.keys(PICTURE_NAMES) as PictureSetting[]).map((p) => radio(p, pictures, PICTURE_NAMES[p], (v) => useAi.setState({ pictures: v })))}
          <hr />
          <label className="menu-check" title={AUTO_SUBMIT_WARNING}>
            <input type="checkbox" checked={auto} onChange={(e) => setAutoSubmit(e.target.checked)} />
            Auto-submit Prompts
          </label>
          <div className="menu-note small">Ask AI pastes the prompt in the Terminal tab. With Auto-submit Prompts on, it also presses Enter for you.</div>
        </div>
      )}
    </div>
  );
}

/** AI Edits ▾: how AI assistants change the deck (decision 0050): as change cards, directly, or not at all. The button names the mode in use. */
function AiEditsMenu(): ReactElement {
  const on = useAi((s) => s.on);
  const edits = useAi((s) => s.edits);
  const { open, setOpen, anchor, popStyle } = useMenu();
  return (
    <div className="ai-settings" ref={anchor}>
      <button
        type="button"
        className="rb"
        disabled={!on}
        title={on ? `How AI assistants can edit this deck. Now: ${EDIT_NAMES[edits]}.` : AI_OFF_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <Icon name="review.aiEdits" />
        {/* Every mode's label is laid out, the others hidden, so the button keeps the widest one's width. */}
        <span className="fixed-label">
          {(Object.keys(EDIT_SHORT) as AiEdits[]).map((m) => (
            <span key={m} className={m === edits ? undefined : 'sizer'} aria-hidden={m === edits ? undefined : true}>
              AI Edits: {EDIT_SHORT[m]} ▾
            </span>
          ))}
        </span>
      </button>
      {open && (
        <div className="block-menu-pop ai-settings-pop" role="menu" aria-label="AI Edits" title="How AI assistants can edit this deck" style={popStyle}>
          {(Object.keys(EDIT_NAMES) as AiEdits[]).map((m) => (
            <button
              key={m}
              type="button"
              role="menuitemradio"
              aria-checked={edits === m}
              className={edits === m ? 'menu-item checked menu-item-help' : 'menu-item menu-item-help'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setEdits(m);
                setOpen(false);
              }}
            >
              <span className="menu-label">{EDIT_NAMES[m]}</span>
              <span className="menu-help">{EDIT_HELP[m]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Keep All and Revert All, in a small menu beside the other change buttons. */
function AllChanges(): ReactElement {
  const { open, setOpen, anchor, popStyle } = useMenu();
  const any = useEditor((s) => (s.deck.changes?.length ?? 0) > 0);
  return (
    <div className="rb-split" ref={anchor}>
      <button type="button" className="rb" disabled={!any} title="Keep or revert every change waiting for review" aria-haspopup="menu" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)}>
        <Icon name="review.keepAll" />
        <span>All ▾</span>
      </button>
      {open && (
        <div className="block-menu-pop" role="menu" aria-label="All changes" style={popStyle}>
          <CmdItem id="review.keepAll" close={() => setOpen(false)} />
          <CmdItem id="review.revertAll" close={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function ReviewTab(): ReactElement {
  const show = useReview((s) => s.showComments);
  const panel = useReview((s) => s.panelTab);
  const placing = useReview((s) => s.placing !== null);
  const tracking = useReview((s) => s.tracking !== null);
  const aiOn = useAi((s) => s.on);
  return (
    <>
      <Group label="Comments">
        <Cmd id="review.newComment" pressed={placing} large className="rb-wrap" />
        <Cmd id="review.commentsPanel" large tip="Show the Comments tab in the right panel: the comments and the changes waiting for review" pressed={panel === 'comments'} />
        <div className="rb-stack">
          <Cmd id="review.previousComment" short="Previous" />
          <Cmd id="review.nextComment" short="Next" />
          <Cmd id="review.showComments" short="Show Comments" pressed={show} />
        </div>
      </Group>
      <Group label="AI">
        <div className={aiOn ? 'rb-caption' : 'rb-caption disabled'} aria-hidden>
          Ask AI
          <br />
          About
        </div>
        <div className="rb-stack">
          <Cmd id="review.askSlide" short="Slide" />
          <Cmd id="review.askSelection" short="Selection" />
          <Cmd id="review.askComment" short="Comment" />
        </div>
        <div className="rb-stack">
          <Cmd id="review.toggleAi" label={aiOn ? 'Turn Off AI Features' : 'Turn On AI Features'} tip={aiOn ? 'Turn off AI features for this deck' : 'Turn on AI features for this deck'} pressed={aiOn} />
          <AiEditsMenu />
          <AiSettings />
        </div>
      </Group>
      <Group label="Changes">
        <Cmd id="review.trackChanges" pressed={tracking} large className="rb-wrap" />
        <div className="rb-stack">
          <Cmd id="review.keep" short="Keep" />
          <Cmd id="review.revert" short="Revert" />
        </div>
        <div className="rb-stack">
          <Cmd id="review.previousChange" short="Previous" />
          <Cmd id="review.nextChange" short="Next" />
        </div>
        <div className="rb-stack">
          <Cmd id="review.compare" />
          <AllChanges />
        </div>
        <Cmd id="review.history" large />
      </Group>
    </>
  );
}

function ViewTab(): ReactElement {
  const grid = useEditor((s) => s.deck.grid);
  const nudge = useEditor((s) => s.deck.nudge ?? 1);
  const measuring = useEditor((s) => s.tool === 'measure');
  const guides = useEditor((s) => s.showGuides);
  return (
    <>
      <Group label="Zoom">
        <Cmd id="view.zoomFit" short="Fit" large />
        <Cmd id="view.zoom100" short="100%" large />
        <div className="rb-stack">
          <Cmd id="view.zoomIn" short="Zoom In" />
          <Cmd id="view.zoomOut" short="Zoom Out" />
        </div>
      </Group>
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
      <Group label="Nudge">
        <LengthField label="Arrow keys move" value={nudge} onCommit={(n) => dispatch('deck.setNudge', { nudge: n }, { label: 'Nudge distance' })} />
      </Group>
      <Group label="Units">
        <UnitsSelect />
      </Group>
    </>
  );
}

/** Every table id in the deck. */
function tableIds(deck: { slides: readonly { objects: readonly SlideObject[] }[] }): Set<string> {
  const ids = new Set<string>();
  for (const slide of deck.slides) for (const o of walkObjects(slide.objects)) if (o.type === 'table') ids.add(o.id);
  return ids;
}

export function Ribbon(): ReactElement {
  const [chosen, setChosen] = useState<Tab>('Home');
  /** The last tab other than Table: where the ribbon returns when the table is deselected. */
  const [before, setBefore] = useState<Tab>('Home');
  const tableSelected = useEditor(hasTable);
  const tableId = useEditor((s) => selectedTable(s)?.id ?? null);
  const deck = useEditor((s) => s.deck);
  const known = useRef<Set<string> | null>(null);
  // A table that has just been made (inserted, pasted, duplicated) opens the Table tab, as in
  // PowerPoint; clicking an existing table does not.
  useEffect(() => {
    if (tableId && known.current && !known.current.has(tableId)) setChosen('Table');
  }, [tableId]);
  useEffect(() => {
    known.current = tableIds(deck);
  }, [deck]);
  useEffect(() => {
    if (!tableSelected && chosen === 'Table') setChosen(before);
  }, [tableSelected, chosen, before]);
  const tab: Tab = chosen === 'Table' && !tableSelected ? before : chosen;
  const setTab = (name: Tab) => {
    setChosen(name);
    if (name !== 'Table') setBefore(name);
  };
  const tabs = TABS.filter((name) => name !== 'Table' || tableSelected);
  // Ctrl+Tab and Ctrl+Shift+Tab step through the shown tabs and wrap around, as in a browser.
  const step = useEditor((s) => s.ribbonStep);
  const stepped = useRef(step?.n ?? 0);
  useEffect(() => {
    if (!step || step.n === stepped.current) return;
    stepped.current = step.n;
    const i = tabs.indexOf(tab);
    setTab(tabs[(i + step.by + tabs.length) % tabs.length] ?? 'Home');
    // Runs once per request; tab and tabs are read as they are at that moment.
  }, [step]);
  return (
    <header className="ribbon">
      <div className="ribbon-tabs" role="tablist">
        <button type="button" className="brand" title="About ComboDeck" onClick={() => runAppCommand('help.about')}>
          <BrandMark className="brand-mark" />
          ComboDeck
        </button>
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
        {tab === 'Review' && <ReviewTab />}
        {tab === 'View' && <ViewTab />}
        {tab === 'Table' && <TableTab />}
      </div>
    </header>
  );
}
