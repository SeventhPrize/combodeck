/**
 * UI commands: what ribbon buttons and keys invoke. Each one either dispatches document commands
 * from core or changes view state; none touches the document directly. A future keyboard-shortcut
 * scheme maps keys onto these ids.
 */
import { SLIDE_SIZE_PRESETS } from '@combodeck/core';
import {
  dispatch,
  flushSave,
  newDeck,
  openDeck,
  redo,
  saveDeckAs,
  select,
  session,
  setCurrentSlide,
  setZoom,
  undo,
  useEditor,
  type EditorState,
} from './store.ts';

export interface AppCommand {
  id: string;
  title: string;
  run(): void | Promise<void>;
  enabled?(state: EditorState): boolean;
}

const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export function nextZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > zoom + 1e-6) ?? ZOOM_STEPS.at(-1)!;
  return [...ZOOM_STEPS].reverse().find((z) => z < zoom - 1e-6) ?? ZOOM_STEPS[0]!;
}

const state = () => useEditor.getState();
const hasSlide = (s: EditorState) => s.currentSlideId !== null;

function sidebarFocused(): boolean {
  return document.activeElement?.closest('.sidebar') != null;
}

function newSlide(): void {
  const { currentSlideId } = state();
  const r = dispatch<{ id: string }>('slide.add', currentSlideId ? { after: currentSlideId } : {});
  if (r) setCurrentSlide(r.id);
}

function duplicateSlide(): void {
  const { currentSlideId } = state();
  if (!currentSlideId) return;
  const r = dispatch<{ id: string }>('slide.duplicate', { id: currentSlideId });
  if (r) setCurrentSlide(r.id);
}

function deleteSlide(): void {
  const { currentSlideId } = state();
  if (currentSlideId) dispatch('slide.delete', { ids: [currentSlideId] });
}

function deleteSelection(): void {
  const { currentSlideId, selection } = state();
  if (currentSlideId && selection.length) dispatch('object.delete', { slide: currentSlideId, ids: selection });
  else if (sidebarFocused()) deleteSlide();
}

function insertRectangle(): void {
  const { currentSlideId, deck } = state();
  if (!currentSlideId) return;
  const width = 144;
  const height = 72;
  const object = {
    type: 'rect',
    x: (deck.slideSize.width - width) / 2,
    y: (deck.slideSize.height - height) / 2,
    width,
    height,
    fill: '#d9e6e8',
    stroke: { color: '#2b6f77', width: 1 },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: currentSlideId, object });
  if (r) select([r.id]);
}

function selectAll(): void {
  const { deck, currentSlideId } = state();
  select(deck.slides.find((s) => s.id === currentSlideId)?.objects.map((o) => o.id) ?? []);
}

export const APP_COMMANDS: readonly AppCommand[] = [
  { id: 'file.new', title: 'New', run: newDeck },
  { id: 'file.open', title: 'Open…', run: openDeck },
  { id: 'file.saveAs', title: 'Save As…', run: saveDeckAs },
  { id: 'file.save', title: 'Save now', run: flushSave },
  { id: 'edit.undo', title: 'Undo', run: undo, enabled: (s) => s.undoLabel !== undefined },
  { id: 'edit.redo', title: 'Redo', run: redo, enabled: (s) => s.redoLabel !== undefined },
  { id: 'edit.delete', title: 'Delete', run: deleteSelection },
  { id: 'edit.selectAll', title: 'Select all', run: selectAll, enabled: hasSlide },
  { id: 'edit.deselect', title: 'Deselect', run: () => select([]) },
  { id: 'slide.new', title: 'New Slide', run: newSlide },
  { id: 'slide.duplicate', title: 'Duplicate', run: duplicateSlide, enabled: hasSlide },
  { id: 'slide.delete', title: 'Delete Slide', run: deleteSlide, enabled: hasSlide },
  { id: 'insert.rectangle', title: 'Rectangle', run: insertRectangle, enabled: hasSlide },
  { id: 'view.zoomIn', title: 'Zoom in', run: () => setZoom(nextZoom(state().zoom, 1)) },
  { id: 'view.zoomOut', title: 'Zoom out', run: () => setZoom(nextZoom(state().zoom, -1)) },
  { id: 'view.zoomFit', title: 'Fit slide to window', run: () => setZoom(state().zoom, true) },
  { id: 'view.zoom100', title: '100%', run: () => setZoom(1) },
  {
    id: 'design.size16x9',
    title: 'Widescreen (16:9)',
    run: () => void dispatch('deck.setSlideSize', SLIDE_SIZE_PRESETS['16:9']),
  },
  {
    id: 'design.size4x3',
    title: 'Standard (4:3)',
    run: () => void dispatch('deck.setSlideSize', SLIDE_SIZE_PRESETS['4:3']),
  },
];

const byId = new Map(APP_COMMANDS.map((c) => [c.id, c]));

export function appCommand(id: string): AppCommand {
  const c = byId.get(id);
  if (!c) throw new Error(`unknown app command "${id}"`);
  return c;
}

export function runAppCommand(id: string): void {
  const c = appCommand(id);
  if (c.enabled && !c.enabled(state())) return;
  void c.run();
}

/** The few conventional keys every editor has. A designed shortcut scheme comes later (P3). */
export const KEYMAP: Readonly<Record<string, string>> = {
  'Ctrl+Z': 'edit.undo',
  'Ctrl+Y': 'edit.redo',
  'Ctrl+Shift+Z': 'edit.redo',
  Delete: 'edit.delete',
  Backspace: 'edit.delete',
  'Ctrl+A': 'edit.selectAll',
  Escape: 'edit.deselect',
  'Ctrl+S': 'file.save',
  'Ctrl+O': 'file.open',
  'Ctrl+N': 'file.new',
  'Ctrl+M': 'slide.new',
  'Ctrl+=': 'view.zoomIn',
  'Ctrl+-': 'view.zoomOut',
  'Ctrl+0': 'view.zoomFit',
};

export function keyName(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && e.key.length > 1) parts.push('Shift');
  else if (e.shiftKey && /^[a-z]$/i.test(e.key)) parts.push('Shift');
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(key === '+' ? '=' : key);
  return parts.join('+');
}

/** Keyboard handling for the window; text fields keep their own keys. */
export function handleKeyDown(e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
  const id = KEYMAP[keyName(e)];
  if (!id) return;
  e.preventDefault();
  runAppCommand(id);
}

/** Exposed for tests and the smoke run. */
export function debugHandle() {
  return { session, state, runAppCommand };
}
