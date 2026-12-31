/**
 * Editor state for the window: the open document (a core `DocumentSession`), its bundle on disk,
 * and view state (current slide, selection, zoom). UI code reads this store and changes the
 * document only through `dispatch` (named commands), never directly.
 *
 * Saving is automatic by default (AutoSave): every change writes the files that changed, so the
 * bundle on disk is always the document (the file is the API). With AutoSave off, changes wait for
 * Save (Ctrl+S) and closing the window asks first. External edits to the bundle are merged back in
 * per file.
 */
import type { LoadedProject } from '@combodeck/core/node';
import {
  effectiveMacros,
  CommandError,
  DEFAULT_THEME,
  DocumentSession,
  contentProps,
  convertDollarMath,
  createDeck,
  canHoldText,
  createRegistry,
  diffBundle,
  formatBundleErrors,
  lastSteps,
  objectBounds,
  cropCutSvg,
  unionBounds,
  visibleSlides,
  mergeExternal,
  parseBundle,
  plainText,
  serializeDeck,
  textFields,
  walkObjects,
  styledObjects,
  themeFileText,
  type Deck,
  type Slide,
  type SlideObject,
  type Sheet,
  type Theme,
  type ThemeFile,
  type ObjectStyle,
  type ExecuteOptions,
  type RefPoint,
  type Unit,
  resolveTheme,
} from '@combodeck/core';
import { create } from 'zustand';
import type { ExternalBundleChange, ImageExportOptions, OpenedBundle } from '../../../preload/index.ts';
import { rebaseLiveSources } from './pictureCommands.ts';

export type SaveState = 'untitled' | 'saved' | 'modified' | 'saving' | 'error';

/** The deck's theme as loaded (decision 0011). */
export interface ThemeInfo {
  /**
   * `default`: the deck names no theme. `embedded`: the theme is in `deck.json`. `missing`/`invalid`:
   * showing the bundle's copy.
   */
  status: 'default' | 'embedded' | 'ok' | 'missing' | 'invalid' | 'loading';
  /** Absolute path of the theme file. */
  path?: string | undefined;
  error?: string | undefined;
}

export interface EditorState {
  deck: Deck;
  undoLabel: string | undefined;
  redoLabel: string | undefined;
  /** Folder of the open bundle (for a `.cdh`, its working copy); null for a deck never saved. */
  dir: string | null;
  /** The `.cdh` file the deck is saved in (decision 0044); null for a folder deck or one never saved. */
  file: string | null;
  /** Where paths that leave the deck resolve from: `dir`, or the `.cdh` as a folder beside itself. */
  home: string | null;
  save: { state: SaveState; message?: string };
  /** Save every change at once (default), or only on Save. Remembered between sessions. */
  autosave: boolean;
  /** The deck's theme, resolved; the built-in one until the file is read. */
  theme: Theme;
  themeInfo: ThemeInfo;
  /** Theme dialog is open. */
  themeDialog: boolean;
  /** The project TeX environment (decision 0014); null until loaded. */
  project: LoadedProject | null;
  /** Set while the bundle on disk does not parse; the last good document stays open. */
  externalError: string | null;
  /** Short-lived message in the status bar (command errors, reload notices). */
  notice: { text: string; kind: 'info' | 'error'; at: number } | null;
  /** Modal message (e.g. a deck that failed to open). */
  dialog: { title: string; message: string } | null;
  currentSlideId: string | null;
  /** Selected object ids on the current slide. */
  selection: string[];
  /** Canvas zoom: 1 = 100% (one point is one CSS point). */
  zoom: number;
  /** Keep zoom fitted to the window. */
  fit: boolean;
  /** Drawing tool armed from the Insert tab; the next drag on the canvas draws it. */
  tool: DrawTool | null;
  /** Transform panel's 9-point reference. */
  refPoint: RefPoint;
  /** Transform panel: W and H change together. */
  lockAspect: boolean;
  /** Align/distribute relative to the selection or the slide. */
  alignTo: 'selection' | 'slide';
  /** Align moves the selection as one block, keeping the objects' places relative to each other. */
  alignKeepSpacing: boolean;
  /** Which export dialog is open (decision 0034). */
  exportDialog: 'pdf' | 'images' | null;
  /** Find & Replace is open; `replace` shows the replace field too. */
  findDialog: { replace: boolean } | null;
  /** The Format Painter holds a look, copied from these objects; the next objects selected take it. */
  painter: { from: string[] } | null;
  /** Unit for stroke widths in the format panel (points by default, like PowerPoint). */
  strokeUnit: Unit;
  /** The speaker-notes pane under the slide is shown (decision 0022). */
  showNotes: boolean;
  /** A request to step the ribbon's tabs (Ctrl+Tab, Ctrl+Shift+Tab); `n` makes each one new. */
  ribbonStep: { by: 1 | -1; n: number } | null;
  /** Ruler guides are drawn and snapped to (View › Guides, Ctrl+;). */
  showGuides: boolean;
  /** The shortcut reference card (F1) and the command palette (Ctrl+Shift+P) are open (M25). */
  shortcutsDialog: boolean;
  palette: boolean;
  /** The About popup (the header's ComboDeck logo) is open. */
  aboutDialog: boolean;
  /** A look has been copied (Ctrl+Alt+C), so Paste Look is enabled. */
  lookCopied: boolean;
  /** Custom slide size dialog is open. */
  slideSizeDialog: boolean;
  /** Save Slide as Layout (decision 0045) is open. */
  layoutDialog: boolean;
  /** Deck › Header and Footer… is open (decision 0035). */
  footerDialog: boolean;
  /** Deck macros dialog is open. */
  macrosDialog: boolean;
  /** Repeat (tile) dialog is open. */
  repeatDialog: boolean;
  /** The Recolor dialog (decision 0027) is open. */
  recolorDialog: boolean;
  /** The Export Cut File dialog (decision 0028) is open. */
  cutDialog: boolean;
  /** The Export Print Sheet dialog (decision 0024). */
  sheetDialog: boolean;
  /** The Insert Value dialog (decision 0025), with the data file it opens on. */
  valueDialog: { file: string | null } | null;
  /** The group being edited in isolation (decision 0019): its children act as the slide's objects. */
  isolated: string | null;
  /** The text box being edited in place (it is also the selection). */
  editingId: string | null;
  /** The selected vertex of the path whose points are being edited (decision 0015). */
  pathVertex: number | null;
  /** The path being edited (`editingId`) has its points edited, not its text. */
  editPoints: boolean;
  /** Sides of the next regular polygon drawn. */
  polygonSides: number;
  /** Points of the next star drawn. */
  starPoints: number;
  /** Where to put the caret when editing starts: a client point, the whole text, or the end. */
  /** Where the caret goes when editing starts: at a point, select all, or (null) at the end. */
  editCaret: { x: number; y: number } | 'all' | null;
  /**
   * The cell cursor in the selected table (decision 0013): the cell edited or acted on, and with
   * Shift+click a range to (`row2`, `col2`) for merging. Null when no table cell is chosen.
   */
  cell: CellCursor | null;
  /** Resolution for PNG export. */
  pngDpi: number;
  /** Slide show running, from this slide index. */
  /** A slide show is running; `presenterView` shows notes, timer and next slide to the presenter (M26). */
  presenting: { index: number; presenterView: boolean } | null;
}

export type DrawTool = 'rect' | 'ellipse' | 'line' | 'arrow' | 'text' | 'polygon' | 'star' | 'blockArrow' | 'scribble' | 'freeform' | 'pen' | 'connector' | 'elbow' | 'measure';

export const session = new DocumentSession(createDeck(), createRegistry());

function initialState(deck: Deck): EditorState {
  return {
    deck,
    undoLabel: undefined,
    redoLabel: undefined,
    dir: null,
    file: null,
    home: null,
    save: { state: 'untitled' },
    autosave: readAutosave(),
    theme: DEFAULT_THEME,
    themeInfo: { status: typeof deck.theme === 'object' ? 'embedded' : deck.theme ? 'loading' : 'default' },
    themeDialog: false,
    project: null,
    externalError: null,
    notice: null,
    dialog: null,
    currentSlideId: deck.slides[0]?.id ?? null,
    selection: [],
    zoom: 1,
    fit: true,
    tool: null,
    // Top-left, so X/Y mean what they mean in PowerPoint.
    refPoint: { u: 0, v: 0 },
    lockAspect: false,
    alignTo: 'selection',
    alignKeepSpacing: false,
    exportDialog: null,
    findDialog: null,
    painter: null,
    strokeUnit: 'pt',
    // Notes start hidden (M24); View › Notes shows them.
    showNotes: false,
    ribbonStep: null,
    showGuides: true,
    shortcutsDialog: false,
    palette: false,
    aboutDialog: false,
    lookCopied: false,
    slideSizeDialog: false,
    layoutDialog: false,
    footerDialog: false,
    macrosDialog: false,
    repeatDialog: false,
    recolorDialog: false,
    cutDialog: false,
    sheetDialog: false,
    valueDialog: null,
    isolated: null,
    editingId: null,
    pathVertex: null,
    editPoints: false,
    polygonSides: 6,
    starPoints: 5,
    editCaret: null,
    cell: null,
    presenting: null,
    pngDpi: 192,
  };
}

/** View preferences that survive opening another deck. */
function viewPrefs(): Partial<EditorState> {
  const { refPoint, lockAspect, alignTo, alignKeepSpacing, strokeUnit, pngDpi } = get();
  return { refPoint, lockAspect, alignTo, alignKeepSpacing, strokeUnit, pngDpi };
}

const AUTOSAVE_KEY = 'combodeck.autosave';
function readAutosave(): boolean {
  try {
    return globalThis.localStorage?.getItem(AUTOSAVE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export const useEditor = create<EditorState>(() => initialState(session.deck));

const set = useEditor.setState;
const get = useEditor.getState;

// Commands apply named styles from the deck's theme; when the theme changes, linked objects follow
// it (decision 0023). The restyling folds into the previous undo step: it is not an edit of the user's.
session.theme = get().theme;
useEditor.subscribe((s, prev) => {
  if (s.theme === prev.theme) return;
  session.theme = s.theme;
  if (Object.keys(s.theme.styles).length && !styledObjects(session.deck).next().done) dispatch('deck.syncStyles', {}, { amend: true });
});
const bridge = () => window.combodeck.deck;

/** Canonical text of every file as last known on disk; saving writes the difference. */
let savedFiles = new Map<string, string>();
let lastSlideIndex = 0;

/** The first slide that is new or changed in `next` (Immer keeps unchanged slides identical). */
function firstChangedSlide(prev: Deck, next: Deck): string | undefined {
  const before = new Map(prev.slides.map((s) => [s.id, s]));
  return next.slides.find((s) => before.get(s.id) !== s)?.id;
}

session.subscribe((change) => {
  const deck = session.deck;
  const prev = get().deck;
  const { currentSlideId, selection } = get();
  let current = currentSlideId;
  // Undo and redo show the slide they changed, like PowerPoint. External edits do not move the
  // view: the user may be working elsewhere while a script or LLM edits other slides.
  if (change.kind === 'undo' || change.kind === 'redo') {
    current = firstChangedSlide(prev, deck) ?? current;
  }
  const index = deck.slides.findIndex((s) => s.id === current);
  if (index >= 0) lastSlideIndex = index;
  else current = deck.slides[Math.min(lastSlideIndex, deck.slides.length - 1)]?.id ?? null;
  // Objects inside groups count: an isolated group's children are selected and edited by id.
  const objects = new Set([...walkObjects(deck.slides.find((s) => s.id === current)?.objects ?? [])].map((o) => o.id));
  const { editingId } = get();
  set({
    deck,
    undoLabel: session.undoLabel,
    redoLabel: session.redoLabel,
    currentSlideId: current,
    selection: current === currentSlideId ? selection.filter((id) => objects.has(id)) : [],
    ...(editingId && (current !== currentSlideId || !objects.has(editingId)) ? { editingId: null } : {}),
  });
  if (change.kind !== 'reset') scheduleSave();
  if (deck.theme !== prev.theme) void syncTheme();
  else if (deck.project !== prev.project) void syncProject();
});

// --- commands ----------------------------------------------------------------------------------

export function notify(text: string, kind: 'info' | 'error' = 'info'): void {
  set({ notice: { text, kind, at: Date.now() } });
}

/** Called after every command the editor runs, with the deck before it (for the repeat tools). */
type DispatchListener = (id: string, args: unknown, options: ExecuteOptions | undefined, before: Deck) => void;
const dispatchListeners: DispatchListener[] = [];
export function onDispatch(listener: DispatchListener): void {
  dispatchListeners.push(listener);
}

/** Run a document command. Failures are shown in the status bar and leave the deck unchanged. */
export function dispatch<R = unknown>(id: string, args?: unknown, options?: ExecuteOptions): R | undefined {
  try {
    const before = session.deck;
    // While a group is isolated, new objects go into it (as in Illustrator).
    const isolated = get().isolated;
    if (id === 'object.add' && isolated && args && typeof args === 'object' && !('group' in args) && groupStillThere(isolated)) args = { ...args, group: isolated };
    const result = session.execute<R>(id, args, options);
    for (const l of dispatchListeners) l(id, args, options, before);
    return result;
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    console.error(e.message);
    notify(e.message.split('\n')[0] ?? e.message, 'error');
    return undefined;
  }
}

export function undo(): void {
  stopEditing();
  session.undo();
}

export function redo(): void {
  stopEditing();
  session.redo();
}

// --- view state --------------------------------------------------------------------------------

export function setCurrentSlide(id: string): void {
  if (get().currentSlideId === id) return;
  stopEditing();
  set({ currentSlideId: id, selection: [], cell: null, isolated: null });
}

/** Edit group `id` in isolation: its children can be selected and changed one by one. */
export function isolateGroup(id: string): void {
  stopEditing();
  set({ isolated: id, selection: [], cell: null });
}

/** Leave group isolation; the group is selected again. */
export function leaveIsolation(): void {
  const { isolated } = get();
  if (!isolated) return;
  stopEditing();
  set({ isolated: null, selection: groupStillThere(isolated) ? [topGroupOf(isolated)] : [], cell: null });
}

/** The top-level object that holds object `id` on the current slide (itself when top-level). */
function topGroupOf(id: string): string {
  const { deck, currentSlideId } = get();
  const objects = deck.slides.find((s) => s.id === currentSlideId)?.objects ?? [];
  return objects.find((o) => o.id === id || (o.type === 'group' && [...walkObjects(o.children)].some((c) => c.id === id)))?.id ?? id;
}

function groupStillThere(id: string): boolean {
  const { deck, currentSlideId } = get();
  const objects = deck.slides.find((s) => s.id === currentSlideId)?.objects ?? [];
  return [...walkObjects(objects)].some((o) => o.id === id && o.type === 'group');
}

export function select(ids: string[]): void {
  const { editingId } = get();
  if (editingId && !(ids.length === 1 && ids[0] === editingId)) stopEditing();
  const same = ids.length === 1 && get().selection.length === 1 && get().selection[0] === ids[0];
  set({ selection: ids, ...(same ? {} : { cell: null }) });
}

export interface CellCursor {
  row: number;
  col: number;
  row2: number;
  col2: number;
}

/** Put the cell cursor on (row, col) of the selected table; `extend` makes a range from the current cell. */
export function selectCell(row: number, col: number, extend = false): void {
  const c = get().cell;
  set({ cell: extend && c ? { ...c, row2: row, col2: col } : { row, col, row2: row, col2: col } });
}

/** A text box made with the Text Box tool that has not been typed into yet. */
let freshTextBox: string | null = null;
/** When the fresh box fills in an inherited placeholder: that placeholder's id (shown again if left empty). */
let freshFromPlaceholder: string | null = null;

/** Edit the copy a placeholder click just made; left empty, it goes and the placeholder comes back. */
export function startFillingPlaceholder(copy: string, placeholder: string, caret: EditorState['editCaret']): void {
  startEditing(copy, caret, true);
  freshFromPlaceholder = placeholder;
}

/** Edit a text box in place. */
export function startEditing(id: string, caret: EditorState['editCaret'] = null, fresh = false): void {
  const { editingId } = get();
  if (editingId === id) return;
  if (editingId) stopEditing();
  freshTextBox = fresh ? id : null;
  freshFromPlaceholder = null;
  set({ editingId: id, editCaret: caret, selection: [id], tool: null, pathVertex: null, editPoints: false });
}

/** Edit a path's points (decision 0015): drag them, add them on the outline, delete them. */
export function startEditingPoints(id: string): void {
  startEditing(id);
  set({ editPoints: true });
}

/**
 * Leave text editing; the object stays selected. Dollar math still typed out as text becomes
 * equations. A new text box left empty is removed, as in PowerPoint; a shape left with empty text
 * loses its text.
 */
export function stopEditing(): void {
  const { editingId, currentSlideId } = get();
  if (!editingId) return;
  set({ editingId: null, editCaret: null, pathVertex: null, editPoints: false });
  const created = freshTextBox;
  const placeholder = freshFromPlaceholder;
  freshTextBox = null;
  freshFromPlaceholder = null;
  if (!currentSlideId) return;
  const object = session.deck.slides.find((s) => s.id === currentSlideId)?.objects.find((o) => o.id === editingId);
  const fields = object ? textFields(object) : null;
  if (!object || !fields || !canHoldText(object)) return;
  const empty = plainText(fields.content).trim() === '' && !JSON.stringify(fields.content).includes('Math');
  if (empty && object.type === 'text' && created === editingId) {
    dispatch('object.delete', { slide: currentSlideId, ids: [editingId] }, { amend: true });
    if (placeholder) dispatch('slide.hideInherited', { slide: currentSlideId, ids: [placeholder], hidden: false }, { amend: true });
    set({ selection: [] });
    return;
  }
  if (empty && object.type !== 'text') {
    dispatch('object.update', { slide: currentSlideId, id: editingId, props: { text: undefined } }, { amend: true });
    return;
  }
  const converted = convertDollarMath(fields.content);
  if (converted !== fields.content) {
    dispatch('object.update', { slide: currentSlideId, id: editingId, props: contentProps(object, converted) }, { amend: true });
  }
}

export function setZoom(zoom: number, fit = false): void {
  set({ zoom: Math.min(8, Math.max(0.1, zoom)), fit });
}

export function closeDialog(): void {
  set({ dialog: null });
}

// --- saving ------------------------------------------------------------------------------------

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saving = false;
let saveAgain = false;

/**
 * Tell main whether closing should ask to save, and why (decision 0043): a deck never saved, changes
 * waiting with AutoSave off, or a save that failed.
 */
function reportDirty(dirty: boolean, reason: 'untitled' | 'modified' | 'failed' = 'modified'): void {
  void window.combodeck.window.setDirty(dirty, { reason, title: get().deck.title });
}

function scheduleSave(delayMs = 200): void {
  if (get().dir === null) {
    set({ save: { state: 'untitled' } });
    // A new deck with changes asks before closing; one back to how it started (all undone) does not.
    reportDirty(session.undoLabel !== undefined, 'untitled');
    return;
  }
  if (!get().autosave) {
    markModified();
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), delayMs);
}

/** With AutoSave off: note whether the document differs from the files (main asks before closing). */
function markModified(): void {
  const { write, remove } = diffBundle(savedFiles, serializeDeck(session.deck));
  const modified = write.length > 0 || remove.length > 0;
  set({ save: { state: modified ? 'modified' : 'saved' } });
  reportDirty(modified);
}

/** Turn AutoSave on (saving now) or off. */
export function setAutosave(on: boolean): void {
  set({ autosave: on });
  try {
    globalThis.localStorage?.setItem(AUTOSAVE_KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered; it still applies to this session.
  }
  if (on) void flushSave();
  // Changes made while AutoSave was on are saved (a save may be pending); later ones wait.
  else if (get().dir !== null) void flushSave().then(markModified);
}

/** Save (Ctrl+S): write every change now; a deck never saved asks for a folder. */
export async function saveNow(): Promise<boolean> {
  if (get().dir === null) {
    await saveDeckAs();
    return get().dir !== null;
  }
  await flushSave();
  return get().save.state === 'saved';
}

/** Write every changed file now. Resolves once the bundle matches the document. */
export async function flushSave(): Promise<void> {
  clearTimeout(saveTimer);
  const dir = get().dir;
  if (dir === null) return;
  if (saving) {
    saveAgain = true;
    return;
  }
  const next = serializeDeck(session.deck);
  const { write, remove } = diffBundle(savedFiles, next);
  if (write.length === 0 && remove.length === 0) {
    set({ save: { state: 'saved' } });
    return;
  }
  saving = true;
  set({ save: { state: 'saving' } });
  try {
    await bridge().write(dir, write, remove);
    for (const [path, text] of write) savedFiles.set(path, text);
    for (const path of remove) savedFiles.delete(path);
    set({ save: { state: 'saved' } });
    void window.combodeck.window.setDirty(false);
  } catch (e) {
    set({ save: { state: 'error', message: String(e) } });
    reportDirty(true, 'failed');
  } finally {
    saving = false;
  }
  if (saveAgain) {
    saveAgain = false;
    await flushSave();
  }
}

// --- external edits ----------------------------------------------------------------------------

function onExternal(change: ExternalBundleChange): void {
  if (change.dir !== get().dir) return;
  const parsed = parseBundle(new Map(change.files));
  if (!parsed.ok) {
    set({ externalError: formatBundleErrors(parsed.errors) });
    return;
  }
  const merged = mergeExternal(session.deck, parsed.deck, new Set(change.changed));
  savedFiles = serializeDeck(parsed.deck);
  set({ externalError: null });
  if (session.applyExternal(merged, 'External edit')) {
    notify(`Reloaded ${change.changed.join(', ')}`);
  }
}

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  bridge().onExternal(onExternal);
  bridge().onWatchError((message) => notify(message, 'error'));
  window.combodeck.project.onUpdate((loaded) => {
    set({ project: loaded });
    if (loaded.status === 'ok') notify('Project TeX environment updated');
    else if (loaded.status === 'invalid') notify(`project.toml has an error: ${loaded.error ?? ''}`, 'error');
  });
  window.combodeck.theme.onUpdate((loaded) => {
    set({ theme: loaded.theme, themeInfo: { status: loaded.status, path: loaded.path, error: loaded.error } });
    if (loaded.status === 'ok') notify('Theme updated');
    else if (loaded.status === 'invalid') notify('The theme file has an error; showing the last good version', 'error');
  });
  window.combodeck.window.onSaveAndClose(() => {
    void saveNow().then((ok) => {
      if (ok) void window.combodeck.window.close();
    });
  });
  window.combodeck.window.onSaveAsAndClose(() => {
    void saveDeckAs().then((ok) => {
      if (ok) void window.combodeck.window.close();
    });
  });
}

// --- theme -------------------------------------------------------------------------------------

/**
 * Add (or with `style` null, remove) the theme's named style `name` (decision 0023), where the
 * theme is kept: its file, or the deck (a deck on the built-in theme gets its own copy). Linked
 * objects follow at once. False if the theme file cannot be written.
 */
export async function saveNamedStyle(name: string, style: ObjectStyle | null): Promise<boolean> {
  const { theme, themeInfo } = get();
  if (themeInfo.status === 'invalid' || themeInfo.status === 'loading') {
    notify('The theme file has an error or is still loading, so the style was not saved', 'error');
    return false;
  }
  const styles = { ...theme.styles };
  if (style) styles[name] = style;
  else delete styles[name];
  const next: Theme = { ...theme, styles };
  const text = themeFileText(next);
  if ((themeInfo.status === 'ok' || themeInfo.status === 'missing') && themeInfo.path) {
    try {
      await window.combodeck.theme.write(themeInfo.path, text);
    } catch (e) {
      notify(`The theme file could not be written: ${e instanceof Error ? e.message : String(e)}`, 'error');
      return false;
    }
    set({ theme: next });
  } else {
    set({ theme: next });
    dispatch('deck.setTheme', { theme: JSON.parse(text) as ThemeFile }, { label: style ? 'New Style' : 'Delete Style' });
  }
  return true;
}

let themeRequest = 0;
/** Load the deck's theme file (and follow it). */
export async function syncTheme(): Promise<void> {
  void syncProject(); // loaded wherever the theme is (deck opened, saved elsewhere, new)
  const request = ++themeRequest;
  const { dir, deck } = get();
  try {
    // An embedded theme needs no file (loading `null` stops following the old one).
    const embedded = typeof deck.theme === 'object' ? deck.theme : null;
    const loaded = await window.combodeck.theme.load(dir, typeof deck.theme === 'string' ? deck.theme : null);
    if (embedded) {
      if (request === themeRequest) set({ theme: resolveTheme(embedded), themeInfo: { status: 'embedded' } });
      return;
    }
    if (request !== themeRequest) return;
    set({ theme: loaded.theme, themeInfo: { status: loaded.status, path: loaded.path, error: loaded.error } });
  } catch (e) {
    if (request === themeRequest) set({ themeInfo: { status: 'invalid', error: String(e) } });
  }
}

let projectRequest = 0;
/** Load the deck's project TeX environment (and follow its files). */
export async function syncProject(): Promise<void> {
  const request = ++projectRequest;
  const { dir, deck } = get();
  try {
    const loaded = await window.combodeck.project.load(dir, deck.project ?? null);
    if (request === projectRequest) set({ project: loaded });
  } catch (e) {
    if (request === projectRequest) notify(`Could not load the project: ${String(e)}`, 'error');
  }
}

// --- file commands -----------------------------------------------------------------------------

function showOpenError(dir: string, message: string): void {
  set({ dialog: { title: 'Could not open deck', message: `${dir}\n\n${message}` } });
}

export async function openDeckAt(dir: string, asked?: Promise<OpenedBundle | null>): Promise<boolean> {
  listen();
  let opened;
  try {
    opened = await (asked ?? bridge().open(dir));
  } catch (e) {
    showOpenError(dir, String(e));
    return false;
  }
  if (!opened) return false; // open in another window, and the user chose Cancel
  const parsed = parseBundle(new Map(opened.files));
  if (!parsed.ok) {
    await bridge().close();
    set({ dir: null, file: null, home: null, save: { state: 'untitled' } });
    showOpenError(dir, formatBundleErrors(parsed.errors));
    return false;
  }
  savedFiles = serializeDeck(parsed.deck);
  session.reset(parsed.deck);
  set({
    ...initialState(parsed.deck),
    ...viewPrefs(),
    dir: opened.dir,
    file: opened.file ?? null,
    home: opened.home ?? opened.dir,
    save: { state: 'saved' },
  });
  void window.combodeck.window.setDirty(false);
  await syncTheme();
  return true;
}

/**
 * Open: in this window when it holds only an untouched new deck, otherwise in a new window (as
 * New does), so the deck open here stays open.
 */
export async function openDeck(chosen?: string): Promise<void> {
  const dir = chosen ?? (await bridge().chooseOpen());
  if (!dir) return;
  const blank = get().dir === null && session.undoLabel === undefined;
  if (blank) await openDeckAt(dir);
  else await window.combodeck.window.newWindow(dir);
}

export async function newDeck(): Promise<void> {
  const { dir } = get();
  if (dir === null && session.undoLabel !== undefined && !window.confirm('Discard the unsaved deck?')) return;
  await flushSave();
  await bridge().close();
  const deck = createDeck();
  savedFiles = new Map();
  session.reset(deck);
  set({ ...initialState(deck), ...viewPrefs() });
  void window.combodeck.window.setDirty(false);
  await syncTheme();
}

/**
 * Save As: choose a new place and save there; a `.cdh` file, or with `folder` a bundle folder
 * (decision 0044). False when the user cancels or the save fails.
 */
export async function saveDeckAs(kind: 'file' | 'folder' = 'file'): Promise<boolean> {
  listen();
  const dir = await bridge().chooseSaveAs(get().deck.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'deck', kind);
  if (!dir) return false;
  return saveDeckTo(dir);
}

/** Save the deck at `dir` and keep working there. False when the save fails (a dialog says why). */
export async function saveDeckTo(dir: string): Promise<boolean> {
  listen();
  const files = serializeDeck(session.deck);
  const fromDir = get().dir;
  try {
    const opened = await bridge().create(dir, [...files], fromDir ?? undefined);
    if (!opened) {
      // Saved, but another window has the file open and the user chose not to open it here too.
      set({ dir: null, file: null, home: null, save: { state: 'untitled' } });
      return false;
    }
    savedFiles = files;
    set({ dir: opened.dir, file: opened.file ?? null, home: opened.home ?? opened.dir, save: { state: 'saved' } });
    void window.combodeck.window.setDirty(false);
    if (fromDir) await rebaseLiveSources(fromDir, opened.dir);
    // The theme file stays where it is; name it from the new folder.
    const themePath = session.deck.theme;
    if (typeof themePath === 'string') {
      const abs = fromDir ? await window.combodeck.theme.absPath(fromDir, themePath) : themePath;
      const rel = await window.combodeck.theme.deckPath(opened.dir, abs);
      if (rel !== themePath) dispatch('deck.setTheme', { path: rel }, { label: 'Save As' });
    }
    await syncTheme();
    return true;
  } catch (e) {
    set({ dialog: { title: 'Could not save deck', message: `${dir}\n\n${String(e)}` } });
    return false;
  }
}

/** The deck as sent to the print page: with the project's preamble macros merged in. */
export function printableDeck(deck: Deck): string {
  const project = get().project;
  return JSON.stringify(project ? { ...deck, macros: effectiveMacros(deck.macros, project.macros) } : deck);
}

/**
 * Export the visible slides to PDF; `handout` keeps only the last build step of each frame
 * (decision 0012); `notes` prints each slide with its speaker notes below (decision 0022). Asks
 * for a file unless `path` is given. With `sheet`, the slides print N-up on paper (decision 0024).
 */
export async function exportPdf(path?: string, handout = false, notes = false, sheet?: Sheet, only?: readonly string[]): Promise<string | null> {
  const deck = session.deck;
  try {
    let slides = handout ? lastSteps(deck).map((s) => s.id) : undefined;
    // A choice of slides (the PDF dialog's This slide or This section), kept in deck order.
    if (only) {
      const keep = new Set(only);
      slides = (slides ?? visibleSlides(deck).map((s) => s.id)).filter((id) => keep.has(id));
      if (!slides.length) slides = [...only];
    }
    const name = `${deck.title || 'deck'}${handout ? ' (handout)' : notes ? ' (notes)' : sheet ? ' (sheet)' : ''}`;
    const out = await bridge().exportPdf(printableDeck(deck), name, path, liveIdsOf(deck), JSON.stringify(get().theme), slides, notes, sheet ? JSON.stringify(sheet) : undefined);
    if (out) notify(`Exported ${out}`);
    return out;
  } catch (e) {
    set({ dialog: { title: 'Could not export PDF', message: String(e) } });
    return null;
  }
}

export function liveIdsOf(deck: Deck): string[] {
  return deck.slides.flatMap((s) => [...walkObjects(s.objects)].filter((o) => o.type === 'image' && o.live).map((o) => o.id));
}

/** Export every slide as a PNG at the chosen resolution; asks for a folder unless `dir` is given. */
export async function exportPng(dir?: string): Promise<string[] | null> {
  const deck = session.deck;
  try {
    const files = await bridge().exportPng(printableDeck(deck), deck.title || 'slide', get().pngDpi, dir, liveIdsOf(deck), JSON.stringify(get().theme));
    if (files) notify(`Exported ${files.length} PNG${files.length === 1 ? '' : 's'}`);
    return files;
  } catch (e) {
    set({ dialog: { title: 'Could not export PNG', message: String(e) } });
    return null;
  }
}

/**
 * Export laser-cut files (decision 0028) of `slides` (default: the current slide). Asks where to
 * save unless `target` is given. Things a slide could not cut are listed in a dialog.
 */
export async function exportCut(options: { format: 'svg' | 'dxf'; hairline: boolean; fills: boolean }, slides?: string[], target?: string): Promise<string[] | null> {
  const deck = session.deck;
  const ids = slides ?? (get().currentSlideId ? [get().currentSlideId!] : []);
  if (!ids.length) return null;
  try {
    const r = await bridge().exportCut(printableDeck(deck), deck.title || 'slide', options, ids, target, liveIdsOf(deck), JSON.stringify(get().theme));
    if (!r) return null;
    if (r.skipped.length) {
      set({ dialog: { title: 'Some objects are not in the cut file', message: `These objects have no outlines to cut, so the file leaves them out: ${r.skipped.join('; ')}. Pictures, tables, LaTeX boxes and code are not drawings. Draw them with shapes, or leave them out.` } });
    } else notify(`Exported ${r.files.length === 1 ? r.files[0] : `${r.files.length} cut files`}`);
    return r.files;
  } catch (e) {
    set({ dialog: { title: 'Could not export the cut file', message: String(e) } });
    return null;
  }
}

/**
 * Copies of `slide` holding only each group of objects (sent to the print page, never to the
 * document), for images and outlines of a selection.
 */
function slideCopies(slide: Slide, groups: SlideObject[][]): Slide[] {
  const stamp = Date.now().toString(36);
  return groups.map((objs, i) => ({ ...slide, id: `export-copy-${stamp}-${i + 1}`, parent: undefined, merge: undefined, section: undefined, hidden: false, objects: objs }) as Slide);
}

/** The bounds of objects with room for their strokes, which are drawn half outside an object's edge. */
function paddedBounds(objs: readonly SlideObject[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const b = unionBounds(objs.map(objectBounds));
  const pad = Math.max(0.5, ...objs.map((o) => ('stroke' in o && o.stroke ? o.stroke.width / 2 : 0)));
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
}

/** The selected objects of the current slide (inside groups too), or null with none. */
function selectionOnSlide(): { slide: Slide; objects: SlideObject[] } | null {
  const { currentSlideId, selection } = get();
  const slide = session.deck.slides.find((s) => s.id === currentSlideId);
  if (!slide) return null;
  const objects = [...walkObjects(slide.objects)].filter((o) => selection.includes(o.id));
  return objects.length ? { slide, objects } : null;
}

/** Resolution of Copy as Picture: twice the screen's, sharp when scaled up a little. */
const COPY_PICTURE_DPI = 192;

/** Copy a PNG of the selection (decision 0041), cropped to it, with a transparent background. */
export async function copySelectionPicture(): Promise<void> {
  const sel = selectionOnSlide();
  if (!sel) return;
  const deck = session.deck;
  const [copy] = slideCopies(sel.slide, [sel.objects]);
  try {
    notify('Copying a picture of the selection');
    await window.combodeck.clipboard.copyPicture(printableDeck({ ...deck, slides: [...deck.slides, copy!] }), COPY_PICTURE_DPI, liveIdsOf(deck), JSON.stringify(get().theme), {
      slides: [copy!.id],
      crops: [paddedBounds(sel.objects)],
      transparent: true,
    });
    notify('Copied a picture of the selection');
  } catch (e) {
    set({ dialog: { title: 'Could not copy the picture', message: String(e) } });
  }
}

/**
 * Copy the selection's outlines as SVG text (decision 0041): shapes, paths and lines with their
 * fills and outlines, text as outlines, cropped to the selection. Pictures, tables, LaTeX boxes and
 * code have no outlines and are left out.
 */
export async function copySelectionSvg(): Promise<void> {
  const sel = selectionOnSlide();
  if (!sel) return;
  const deck = session.deck;
  const [copy] = slideCopies(sel.slide, [sel.objects]);
  try {
    const cut = await window.combodeck.clipboard.cutSvg(printableDeck({ ...deck, slides: [...deck.slides, copy!] }), [copy!.id], liveIdsOf(deck), JSON.stringify(get().theme));
    if (!cut) return;
    await window.combodeck.clipboard.writeText(cropCutSvg(cut.text, paddedBounds(sel.objects)));
    if (cut.skipped.length) notify(`Copied the outlines as SVG, without these objects, which have no outlines: ${cut.skipped.join('; ')}`, 'error');
    else notify('Copied the outlines as SVG');
  } catch (e) {
    set({ dialog: { title: 'Could not copy the SVG', message: String(e) } });
  }
}

/** What Export Images… makes (decision 0034). */
export interface ImageExport {
  what: 'slide' | 'all' | 'selection' | 'objects';
  /** For the selection: crop each image to its objects, or keep the whole slide around them. */
  crop: boolean;
  format: 'png' | 'jpeg';
  quality: number;
  dpi: number;
}

/**
 * Export images: this slide, every visible slide, the selection as one image, or each selected
 * object as its own image. The selection's images come from copies of the slide that hold only
 * those objects (sent to the print page, never to the document). Asks for a file or a folder.
 */
export async function exportImages(opts: ImageExport, dir?: string): Promise<string[] | null> {
  const deck = session.deck;
  const { currentSlideId, selection } = get();
  const slide = deck.slides.find((s) => s.id === currentSlideId);
  const title = deck.title || 'slide';
  const visible = visibleSlides(deck);
  let printed: Deck = deck;
  const image: ImageExportOptions = { format: opts.format, quality: opts.quality };
  if (opts.what === 'all') {
    image.slides = visible.map((s) => s.id);
  } else if (opts.what === 'slide') {
    if (!slide) return null;
    image.slides = [slide.id];
    image.names = [`${title}-${visible.indexOf(slide) + 1}`];
  } else {
    if (!slide) return null;
    const objects = [...walkObjects(slide.objects)].filter((o) => selection.includes(o.id));
    if (!objects.length) return null;
    const groups = opts.what === 'selection' ? [objects] : objects.map((o) => [o]);
    const copies = slideCopies(slide, groups);
    printed = { ...deck, slides: [...deck.slides, ...copies] };
    image.slides = copies.map((c) => c.id);
    image.names = groups.map((objs) => (opts.what === 'selection' ? `${title}-selection` : `${title}-${objs[0]!.name ?? objs[0]!.id}`));
    if (opts.crop) image.crops = groups.map(paddedBounds);
  }
  try {
    const files = await bridge().exportPng(printableDeck(printed), title, opts.dpi, dir, liveIdsOf(deck), JSON.stringify(get().theme), image);
    if (files) notify(files.length === 1 ? `Exported ${files[0]}` : `Exported ${files.length} images`);
    return files;
  } catch (e) {
    set({ dialog: { title: 'Could not export the images', message: String(e) } });
    return null;
  }
}

export function setPngDpi(dpi: number): void {
  set({ pngDpi: dpi });
}

/** Start the slide show at the first slide, or at the current one. */
export function startPresenting(fromCurrent: boolean, presenterView = false): void {
  const { deck, currentSlideId } = get();
  const shown = deck.slides.filter((s) => !s.hidden);
  if (shown.length === 0) {
    notify('Every slide is hidden: nothing to present.', 'error');
    return;
  }
  stopEditing();
  // From a hidden slide, start at the next visible one.
  const from = deck.slides.findIndex((s) => s.id === currentSlideId);
  const next = deck.slides.slice(Math.max(0, from)).find((s) => !s.hidden);
  const index = fromCurrent && next ? shown.indexOf(next) : 0;
  set({ presenting: { index, presenterView }, tool: null });
}

export function stopPresenting(): void {
  set({ presenting: null });
}

export function setTool(tool: DrawTool | null): void {
  if (tool) stopEditing();
  set({ tool, ...(tool ? { selection: [] } : {}) });
}

/**
 * Startup: open the deck given on the command line, if any. Runs once; later calls get the same
 * promise, so whoever waits for it (the loading page) waits for the deck.
 */
let started: Promise<void> | null = null;
export function startup(): Promise<void> {
  started ??= (async () => {
    listen();
    // The entry script may have asked for the deck already (main.tsx).
    const early = window.__combodeckOpening;
    if (early) {
      const o = await early;
      if (o) await openDeckAt(o.dir, o.opened);
      return;
    }
    const dir = await bridge().initialPath();
    if (dir) await openDeckAt(dir);
  })();
  return started;
}
