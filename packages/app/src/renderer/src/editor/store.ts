/**
 * Editor state for the window: the open document (a core `DocumentSession`), its bundle on disk,
 * and view state (current slide, selection, zoom). UI code reads this store and changes the
 * document only through `dispatch` (named commands), never directly.
 *
 * Saving is automatic: every change writes the files that changed, so the bundle on disk is always
 * the document (the file is the API). External edits to the bundle are merged back in per file.
 */
import {
  CommandError,
  DocumentSession,
  createDeck,
  createRegistry,
  diffBundle,
  formatBundleErrors,
  mergeExternal,
  parseBundle,
  plainText,
  serializeDeck,
  walkObjects,
  type Deck,
  type ExecuteOptions,
  type RefPoint,
  type Unit,
} from '@combodeck/core';
import { create } from 'zustand';
import type { ExternalBundleChange } from '../../../preload/index.ts';
import { rebaseLiveSources } from './pictureCommands.ts';

export type SaveState = 'untitled' | 'saved' | 'saving' | 'error';

export interface EditorState {
  deck: Deck;
  undoLabel: string | undefined;
  redoLabel: string | undefined;
  /** Folder of the open bundle; null for a deck never saved. */
  dir: string | null;
  save: { state: SaveState; message?: string };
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
  /** Unit for stroke widths in the format panel (points by default, like PowerPoint). */
  strokeUnit: Unit;
  /** Custom slide size dialog is open. */
  slideSizeDialog: boolean;
  /** Deck macros dialog is open. */
  macrosDialog: boolean;
  /** The text box being edited in place (it is also the selection). */
  editingId: string | null;
  /** Where to put the caret when editing starts: a client point, the whole text, or the end. */
  editCaret: { x: number; y: number } | 'all' | null;
  /** Resolution for PNG export. */
  pngDpi: number;
  /** Slide show running, from this slide index. */
  presenting: { index: number } | null;
}

export type DrawTool = 'rect' | 'roundRect' | 'ellipse' | 'line' | 'arrow' | 'text';

export const session = new DocumentSession(createDeck(), createRegistry());

function initialState(deck: Deck): EditorState {
  return {
    deck,
    undoLabel: undefined,
    redoLabel: undefined,
    dir: null,
    save: { state: 'untitled' },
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
    strokeUnit: 'pt',
    slideSizeDialog: false,
    macrosDialog: false,
    editingId: null,
    editCaret: null,
    presenting: null,
    pngDpi: 192,
  };
}

/** View preferences that survive opening another deck. */
function viewPrefs(): Partial<EditorState> {
  const { refPoint, lockAspect, alignTo, strokeUnit } = get();
  return { refPoint, lockAspect, alignTo, strokeUnit };
}

export const useEditor = create<EditorState>(() => initialState(session.deck));

const set = useEditor.setState;
const get = useEditor.getState;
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
  const objects = new Set(deck.slides.find((s) => s.id === current)?.objects.map((o) => o.id));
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
});

// --- commands ----------------------------------------------------------------------------------

export function notify(text: string, kind: 'info' | 'error' = 'info'): void {
  set({ notice: { text, kind, at: Date.now() } });
}

/** Run a document command. Failures are shown in the status bar and leave the deck unchanged. */
export function dispatch<R = unknown>(id: string, args?: unknown, options?: ExecuteOptions): R | undefined {
  try {
    return session.execute<R>(id, args, options);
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
  set({ currentSlideId: id, selection: [] });
}

export function select(ids: string[]): void {
  const { editingId } = get();
  if (editingId && !(ids.length === 1 && ids[0] === editingId)) stopEditing();
  set({ selection: ids });
}

/** A text box made with the Text Box tool that has not been typed into yet. */
let freshTextBox: string | null = null;

/** Edit a text box in place. */
export function startEditing(id: string, caret: EditorState['editCaret'] = null, fresh = false): void {
  const { editingId } = get();
  if (editingId === id) return;
  if (editingId) stopEditing();
  freshTextBox = fresh ? id : null;
  set({ editingId: id, editCaret: caret, selection: [id], tool: null });
}

/** Leave text editing; the box stays selected. A new box left empty is removed, as in PowerPoint. */
export function stopEditing(): void {
  const { editingId, currentSlideId } = get();
  if (!editingId) return;
  set({ editingId: null, editCaret: null });
  const created = freshTextBox;
  freshTextBox = null;
  if (created !== editingId || !currentSlideId) return;
  const box = session.deck.slides.find((s) => s.id === currentSlideId)?.objects.find((o) => o.id === created);
  if (box?.type === 'text' && plainText(box.content).trim() === '') {
    dispatch('object.delete', { slide: currentSlideId, ids: [created] }, { amend: true });
    set({ selection: [] });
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

function scheduleSave(delayMs = 200): void {
  if (get().dir === null) {
    set({ save: { state: 'untitled' } });
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), delayMs);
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
  } catch (e) {
    set({ save: { state: 'error', message: String(e) } });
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
}

// --- file commands -----------------------------------------------------------------------------

function showOpenError(dir: string, message: string): void {
  set({ dialog: { title: 'Could not open deck', message: `${dir}\n\n${message}` } });
}

export async function openDeckAt(dir: string): Promise<boolean> {
  listen();
  let opened;
  try {
    opened = await bridge().open(dir);
  } catch (e) {
    showOpenError(dir, String(e));
    return false;
  }
  const parsed = parseBundle(new Map(opened.files));
  if (!parsed.ok) {
    await bridge().close();
    set({ dir: null, save: { state: 'untitled' } });
    showOpenError(dir, formatBundleErrors(parsed.errors));
    return false;
  }
  savedFiles = serializeDeck(parsed.deck);
  session.reset(parsed.deck);
  set({
    ...initialState(parsed.deck),
    ...viewPrefs(),
    dir: opened.dir,
    save: { state: 'saved' },
  });
  return true;
}

export async function openDeck(): Promise<void> {
  const dir = await bridge().chooseOpen();
  if (dir) await openDeckAt(dir);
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
}

export async function saveDeckAs(): Promise<void> {
  listen();
  const dir = await bridge().chooseSaveAs(get().deck.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'deck');
  if (!dir) return;
  await saveDeckTo(dir);
}

export async function saveDeckTo(dir: string): Promise<void> {
  listen();
  const files = serializeDeck(session.deck);
  const fromDir = get().dir;
  try {
    const opened = await bridge().create(dir, [...files], fromDir ?? undefined);
    savedFiles = files;
    set({ dir: opened.dir, save: { state: 'saved' } });
    if (fromDir) await rebaseLiveSources(fromDir, opened.dir);
  } catch (e) {
    set({ dialog: { title: 'Could not save deck', message: `${dir}\n\n${String(e)}` } });
  }
}

/** Export every slide to a PDF; asks for a file unless `path` is given (tests). */
export async function exportPdf(path?: string): Promise<string | null> {
  const deck = session.deck;
  try {
    const out = await bridge().exportPdf(JSON.stringify(deck), deck.title || 'deck', path, liveIdsOf(deck));
    if (out) notify(`Exported ${out}`);
    return out;
  } catch (e) {
    set({ dialog: { title: 'Could not export PDF', message: String(e) } });
    return null;
  }
}

function liveIdsOf(deck: Deck): string[] {
  return deck.slides.flatMap((s) => [...walkObjects(s.objects)].filter((o) => o.type === 'image' && o.live).map((o) => o.id));
}

/** Export every slide as a PNG at the chosen resolution; asks for a folder unless `dir` is given. */
export async function exportPng(dir?: string): Promise<string[] | null> {
  const deck = session.deck;
  try {
    const files = await bridge().exportPng(JSON.stringify(deck), deck.title || 'slide', get().pngDpi, dir, liveIdsOf(deck));
    if (files) notify(`Exported ${files.length} PNG${files.length === 1 ? '' : 's'}`);
    return files;
  } catch (e) {
    set({ dialog: { title: 'Could not export PNG', message: String(e) } });
    return null;
  }
}

export function setPngDpi(dpi: number): void {
  set({ pngDpi: dpi });
}

/** Start the slide show at the first slide, or at the current one. */
export function startPresenting(fromCurrent: boolean): void {
  const { deck, currentSlideId } = get();
  if (deck.slides.length === 0) return;
  stopEditing();
  const index = fromCurrent ? Math.max(0, deck.slides.findIndex((s) => s.id === currentSlideId)) : 0;
  set({ presenting: { index }, tool: null });
}

export function stopPresenting(): void {
  set({ presenting: null });
}

export function setTool(tool: DrawTool | null): void {
  if (tool) stopEditing();
  set({ tool, ...(tool ? { selection: [] } : {}) });
}

/** Startup: open the deck given on the command line, if any. */
let started = false;
export async function startup(): Promise<void> {
  if (started) return;
  started = true;
  listen();
  const dir = await bridge().initialPath();
  if (dir) await openDeckAt(dir);
}
