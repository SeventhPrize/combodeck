/**
 * UI commands: what ribbon buttons and keys invoke. Each one either dispatches document commands
 * from core or changes view state; none touches the document directly. A future keyboard-shortcut
 * scheme maps keys onto these ids.
 */
import { SLIDE_LAYOUTS, SLIDE_LAYOUT_NAMES, SLIDE_SIZE_PRESETS, layoutName, ancestors, childInsertPoint, contentProps, walkObjects, type RichDoc, type Slide, type SlideObject, type TableObject } from '@combodeck/core';
import {
  dispatch,
  exportPdf,
  exportPng,
  exportCut,
  openDeck,
  redo,
  saveDeckAs,
  saveNow,
  select,
  session,
  setAutosave,
  setCurrentSlide,
  setTool,
  setPngDpi,
  setZoom,
  startEditing,
  startPresenting,
  stopEditing,
  leaveIsolation,
  notify,
  undo,
  useEditor,
  copySelectionPicture,
  copySelectionSvg,
  type DrawTool,
  type EditorState,
} from './store.ts';
import { usePictures } from '../picture/pictures.ts';
import { useFrames } from '../picture/media.ts';
import { useLiveTables } from '../table/liveTables.ts';
import { insertLatex, insertPaperFloat, insertReferences } from '../latex/latexCommands.ts';
import { insertBlock, insertCode, insertLatexAlgorithm } from '../blocks/blockCommands.ts';
import { BLOCK_KINDS, BLOCK_NAMES } from '@combodeck/core';
import { useLatexBoxes } from '../latex/latexBoxes.ts';
import { activeEditor } from '../text/active.ts';
import { keyName, keymap } from './shortcuts.ts';
import { setCommandRunner } from './commandRunner.ts';
import { canCopyLook, canCycle, canPaint, canPasteLook, canStep, clearFormatting, copyLook, insertCitation, isEditing, moveSlide, pasteLook, rotateSelection, selectNext, stepSlide, togglePainter } from './keyCommands.ts';
import { openValueDialog } from '../ui/ValueDialog.tsx';
import { changeSource, freezeSelected, hasLivePicture, insertPicture, makeStaticSelected, refreshSelected, selectedPictures } from './pictureCommands.ts';
import { openObjectMenuFromKeys } from './objectMenuState.ts';
import { canCopy, copySelection, copySelectionJson, copySelectionText, cutSelection, paste, selectionHasText } from './clipboardCommands.ts';
import { canRepeatTransform, duplicateSelection, repeatTransform } from './repeat.ts';
import { canCombine, canConvertToPath, canOutlineStroke, combineShapes, makeOpacityMask, outlineStroke, releaseOpacityMask, selectedMaskGroup } from './drawCommands.ts';
import { convertTextToOutlines, selectedTextBoxes } from '../text/outlines.ts';
import {
  alignColumns,
  canMerge,
  canSplit,
  cellRange,
  editCell,
  deleteColumns,
  deleteRows,
  freezeSelectedTable,
  hasTable,
  insertColumn,
  insertLiveTable,
  insertRow,
  insertTable,
  makeTableStatic,
  changeTableSource,
  mergeCells,
  moveCell,
  refreshSelectedTable,
  selectedTable,
  splitCell,
  toggleStyle,
} from './tableCommands.ts';
import { valignCells } from './tableCommands.ts';
import { REVIEW_APP_COMMANDS } from './reviewCommands.ts';
import { useReview, warn } from './review.ts';
import { useAi } from './ai.ts';
import { openTrustedFolders } from '../ui/TrustedFolders.tsx';
import { GUIDES } from '../../../shared/guides.ts';
import { openExampleSlides, openGuidePage } from './help.ts';
import { hasText, indent, insertEquation, insertAgenda, insertSectionField, insertSlideNumber, selectedTextHosts, setAlign, setVerticalAlign, stepFontSize, toggleList, toggleMark } from './textCommands.ts';

/** Vertical alignment: the selected cells of a table, else the selected text boxes and shapes. */
function valign(v: 'top' | 'middle' | 'bottom'): void {
  if (hasTable(state())) valignCells(v);
  else setVerticalAlign(v);
}
const canValign = (s: EditorState): boolean => hasTable(s) || selectedTextHosts(s).length > 0;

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

const currentSlide = (s: EditorState = state()): Slide | undefined => s.deck.slides.find((x) => x.id === s.currentSlideId);

/**
 * A new slide after the current one, on the same master (PowerPoint keeps the layout): its parent is
 * the nearest hidden slide among the current slide and its ancestors (decision 0012). A layout made
 * from a slide (decision 0045) brings its own master instead.
 */
export function newSlide(layout?: string): void {
  const s = state();
  const cur = currentSlide(s);
  const own = layout !== undefined && !(SLIDE_LAYOUTS as readonly string[]).includes(layout);
  const master = cur && !own ? [cur, ...ancestors(s.deck, cur)].find((x) => x.hidden) : undefined;
  const name = layout ? layoutName(s.deck, layout) : undefined;
  const r = dispatch<{ id: string }>(
    'slide.add',
    { ...(cur ? { after: cur.id } : {}), ...(master ? { parent: master.id } : {}), ...(layout ? { layout } : {}) },
    name ? { label: `New Slide (${name})` } : {},
  );
  if (r) setCurrentSlide(r.id);
}

/**
 * A build step: a slide that shows everything on its parent, plus its own objects, added at the end
 * of the parent's family. On a slide that is itself a build step, the new slide is its sibling (a
 * child of the same parent), so steps stay one level deep (M24); Tab in the slide list nests them.
 */
function newChildSlide(): void {
  const { deck } = state();
  const cur = currentSlide();
  if (!cur) return;
  const parentSlide = deck.slides.find((s) => s.id === cur.parent);
  const parent = parentSlide && !parentSlide.hidden ? parentSlide.id : cur.id;
  const r = dispatch<{ id: string }>('slide.add', { after: childInsertPoint(deck, parent), parent }, { label: 'New Child Slide' });
  if (r) setCurrentSlide(r.id);
}

/** Whether the current slide has a parent that is not hidden (so it can be promoted). */
function canPromote(s: EditorState): boolean {
  const cur = currentSlide(s);
  const parent = cur ? s.deck.slides.find((x) => x.id === cur.parent) : undefined;
  return parent !== undefined && !parent.hidden;
}

/** Whether the current slide has an earlier sibling to become a child of. */
function canDemote(s: EditorState): boolean {
  const cur = currentSlide(s);
  if (!cur) return false;
  for (let i = s.deck.slides.indexOf(cur) - 1; i >= 0; i--) {
    const x = s.deck.slides[i]!;
    if (x.id === cur.parent) return false;
    if (x.parent === cur.parent && !x.hidden) return true;
  }
  return false;
}

function toggleHidden(): void {
  const cur = currentSlide();
  if (cur) dispatch('slide.setHidden', { ids: [cur.id], hidden: !cur.hidden });
}

/** Stop inheriting but keep the look: the inherited objects become the slide's own. */
/** Save the deck as one `.cdh` file (decision 0036), after writing any unsaved changes. */
async function exportPortable(): Promise<void> {
  await saveNow();
  const path = await window.combodeck.deck.exportPortable(state().deck.title || 'deck');
  if (path) notify(`Saved a portable copy: ${path}`);
}

function detachSlide(): void {
  const cur = currentSlide();
  if (cur?.parent === undefined) return;
  stopEditing();
  const slides = state().deck.slides;
  const i = slides.findIndex((s) => s.id === cur.parent);
  const parent = `slide ${i + 1}${slides[i]?.hidden ? ' (a hidden slide)' : ''}`;
  dispatch('slide.setParent', { id: cur.id, parent: null, flatten: true }, { label: 'Detach from Parent' });
  if (currentSlide()?.parent === undefined) {
    notify(`This slide no longer inherits from ${parent}: what it showed from there is now its own, and changes there no longer reach it. Ctrl+Z undoes this.`);
  }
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
  const { currentSlideId, selection, editingId, pathVertex } = state();
  // Editing a path's points: Delete removes the selected point (a path keeps at least 2, closed 3).
  if (currentSlideId && editingId && pathVertex !== null) {
    const o = currentSlide(state())?.objects.find((x) => x.id === editingId);
    if (o?.type === 'path') {
      if (o.points.length > (o.closed ? 3 : 2)) {
        dispatch('path.setPoints', { slide: currentSlideId, id: o.id, points: o.points.filter((_, i) => i !== pathVertex) }, { label: 'Delete point' });
        useEditor.setState({ pathVertex: null });
      }
      return;
    }
  }
  if (currentSlideId && selection.length) dispatch('object.delete', { slide: currentSlideId, ids: selection });
  else if (sidebarFocused()) deleteSlide();
}

const hasSelection = (s: EditorState) => s.selection.length > 0;
const hasMany = (n: number) => (s: EditorState) => s.selection.length >= n;

/** Run a document command on the current slide's selection. */
function onSelection(id: string, args: Record<string, unknown> = {}): void {
  const { currentSlideId, selection } = state();
  if (currentSlideId && selection.length) dispatch(id, { slide: currentSlideId, ids: selection, ...args });
}

function editText(): void {
  const host = selectedTextHosts()[0];
  if (host) return startEditing(host.id, 'all');
  if (selectedTable()) {
    const { r0, c0 } = cellRange();
    editCell(r0, c0);
  }
}

function toggleTool(tool: DrawTool): void {
  setTool(state().tool === tool ? null : tool);
}

function group(clip = false): void {
  const { currentSlideId, selection } = state();
  if (!currentSlideId || selection.length < 2) return;
  const r = dispatch<{ id: string }>('object.group', { slide: currentSlideId, ids: selection, ...(clip ? { clip: true } : {}) }, { label: clip ? 'Make Clipping Mask' : 'Group' });
  if (r) select([r.id]);
}

/** Crop mode on the selected picture (its crop handles), or leave it. */
function cropPicture(): void {
  const pics = selectedPictures(state());
  if (pics.length !== 1) return;
  const id = pics[0]!.id;
  if (state().editingId === id) stopEditing();
  else startEditing(id);
}

// --- symbols (decision 0023) ---

const selectedInstances = (s: EditorState) =>
  [...walkObjects(s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects ?? [])].filter((o) => o.type === 'symbol' && s.selection.includes(o.id));

/** Make a symbol from the selection, named "Symbol N"; its instance takes the selection's place. */
function makeSymbol(): void {
  const { currentSlideId, selection, deck } = state();
  if (!currentSlideId || selection.length === 0) return;
  const names = new Set((deck.symbols ?? []).map((d) => d.name));
  let n = (deck.symbols?.length ?? 0) + 1;
  while (names.has(`Symbol ${n}`)) n++;
  const r = dispatch<{ id: string }>('symbol.create', { slide: currentSlideId, ids: selection, name: `Symbol ${n}` }, { label: 'Make Symbol' });
  if (r) select([r.id]);
}

function detachSymbol(): void {
  const { currentSlideId } = state();
  const ids = selectedInstances(state()).map((o) => o.id);
  if (!currentSlideId || ids.length === 0) return;
  const r = dispatch<{ ids: string[] }>('symbol.detach', { slide: currentSlideId, ids }, { label: 'Detach Symbol' });
  if (r) select(r.ids);
}

/** Put an instance of symbol `id` in the middle of the current slide. */
export function placeSymbol(id: string): void {
  const { currentSlideId } = state();
  if (!currentSlideId) return;
  const r = dispatch<{ id: string }>('symbol.place', { slide: currentSlideId, symbol: id }, { label: 'Insert Symbol' });
  if (r) select([r.id]);
}

/** Make the selection the new content of symbol `id`. */
export function redefineSymbol(id: string): void {
  const { currentSlideId, selection } = state();
  if (!currentSlideId || selection.length === 0) return;
  const r = dispatch<{ id: string }>('symbol.redefine', { slide: currentSlideId, ids: selection, symbol: id }, { label: 'Redefine Symbol' });
  if (r) select([r.id]);
}

const selectedClipGroup = (s: EditorState) =>
  [...walkObjects(s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects ?? [])].find((o) => o.type === 'group' && o.clip && s.selection.includes(o.id));

function releaseClip(): void {
  const { currentSlideId } = state();
  const g = selectedClipGroup(state());
  if (currentSlideId && g) dispatch('group.setClip', { slide: currentSlideId, id: g.id, clip: false }, { label: 'Release Clipping Mask' });
}

function ungroup(): void {
  const { currentSlideId, selection } = state();
  if (!currentSlideId || !selection.length) return;
  const groups = selection.filter((id) =>
    [...walkObjects(state().deck.slides.find((s) => s.id === currentSlideId)?.objects ?? [])].some((o) => o.id === id && o.type === 'group'),
  );
  if (!groups.length) return;
  const r = dispatch<{ ids: string[] }>('object.ungroup', { slide: currentSlideId, ids: groups });
  if (r) select([...selection.filter((id) => !groups.includes(id)), ...r.ids]);
}

const isGroupSelected = (s: EditorState) =>
  [...walkObjects(s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects ?? [])].some((o) => o.type === 'group' && s.selection.includes(o.id));

function align(edge: string): void {
  const { selection, alignTo, alignKeepSpacing } = state();
  // Keeping the spacing aligns the selection's combined bounds, so only the slide is a useful target.
  if (alignKeepSpacing) onSelection('object.align', { edge, relativeTo: 'slide', keepSpacing: true });
  else onSelection('object.align', { edge, relativeTo: selection.length === 1 ? 'slide' : alignTo });
}

function distribute(axis: 'horizontal' | 'vertical'): void {
  onSelection('object.distribute', { axis, relativeTo: state().alignTo });
}

/** Arrow keys nudge the selection by the deck's nudge distance (default 1 pt; ten times with Shift). */
function nudge(dx: number, dy: number): () => void {
  return () => {
    const { currentSlideId, selection, deck } = state();
    const locked = new Set(deck.slides.find((s) => s.id === currentSlideId)?.objects.filter((o) => o.locked).map((o) => o.id));
    const ids = selection.filter((id) => !locked.has(id));
    if (!currentSlideId || !ids.length) return;
    const k = deck.nudge ?? 1;
    dispatch('object.move', { slide: currentSlideId, ids, dx: dx * k, dy: dy * k }, { coalesceKey: `nudge-${ids.join(',')}` });
  };
}

// --- guides and grid (decision 0015) ---

function toggleGrid(key: 'show' | 'snap'): void {
  const g = state().deck.grid;
  dispatch('deck.setGrid', { [key]: !(g?.[key] ?? false) }, { label: key === 'show' ? 'Show grid' : 'Snap to grid' });
}

/** A new guide through the middle of the slide (drag it into place; drag it off the slide to remove it). */
function addGuide(axis: 'x' | 'y'): void {
  const { deck } = state();
  const at = axis === 'x' ? deck.slideSize.width / 2 : deck.slideSize.height / 2;
  const list = [...(deck.guides?.[axis] ?? [])];
  // Not on top of one already there.
  let p = at;
  while (list.some((q) => Math.abs(q - p) < 1)) p += 18;
  dispatch('deck.setGuides', { [axis]: [...list, p] }, { label: 'Add guide' });
}

function escape(): void {
  // An open Find panel closes first, wherever the focus is.
  if (state().findDialog) useEditor.setState({ findDialog: null });
  else if (state().tool) setTool(null);
  else if (state().editingId) stopEditing(); // an Escape the editor did not get (typed as it opened)
  else if (state().selection.length > 0) select([]);
  else if (state().isolated) leaveIsolation();
  // With nothing left to clear, the slide list takes the keys: the arrow keys change slides.
  else document.querySelector<HTMLElement>('.sidebar .thumb.active')?.focus();
}

function selectAll(): void {
  const { deck, currentSlideId, isolated } = state();
  const objects = deck.slides.find((s) => s.id === currentSlideId)?.objects ?? [];
  // In an isolated group: its children (decision 0019).
  const group = isolated ? [...walkObjects(objects)].find((o) => o.id === isolated) : undefined;
  const pool: readonly SlideObject[] = group?.type === 'group' ? group.children : objects;
  // Locked and hidden objects are left out (the layers panel can still select them).
  select(pool.filter((o) => !o.locked && !o.hidden).map((o) => o.id));
}

export const APP_COMMANDS: readonly AppCommand[] = [
  { id: 'file.new', title: 'New Window', run: () => void window.combodeck.window.newWindow() },
  { id: 'file.trustedFolders', title: 'Trusted Folders', run: () => openTrustedFolders() },
  { id: 'file.showFolder', title: 'Show Deck Folder', run: () => void window.combodeck.deck.showFolder(), enabled: (s) => s.dir !== null },
  { id: 'file.open', title: 'Open', run: () => void openDeck() },
  { id: 'file.saveAs', title: 'Save As', run: () => void saveDeckAs() },
  { id: 'file.saveAsFolder', title: 'Save as Folder', run: () => void saveDeckAs('folder') },
  { id: 'file.exportPortable', title: 'Save a Copy (the whole deck as one .cdh file, and keep working here)', run: exportPortable, enabled: (s) => s.dir !== null },
  { id: 'file.exportPdf', title: 'Export PDF', run: () => useEditor.setState({ exportDialog: 'pdf' }) },
  { id: 'file.exportImages', title: 'Export Images', run: () => useEditor.setState({ exportDialog: 'images' }), enabled: hasSlide },
  { id: 'file.exportHandout', title: 'Export Handout PDF (last build step of each slide)', run: async () => void (await exportPdf(undefined, true)) },
  { id: 'file.exportNotes', title: 'Export Notes PDF (each slide with its speaker notes)', run: async () => void (await exportPdf(undefined, false, true)) },
  { id: 'file.exportSheet', title: 'Export Print Sheet (slides side by side on paper, with crop marks)', run: () => useEditor.setState({ sheetDialog: true }) },
  { id: 'file.exportPng', title: 'Export Every Slide as PNG', run: async () => void (await exportPng()) },
  { id: 'file.exportCut', title: 'Export Vector File (SVG or DXF, at the slide\'s exact size)', run: () => useEditor.setState({ cutDialog: true }), enabled: hasSlide },
  { id: 'file.save', title: 'Save', run: () => void saveNow() },
  { id: 'file.toggleAutosave', title: 'AutoSave', run: () => setAutosave(!state().autosave) },
  { id: 'edit.undo', title: 'Undo', run: undo, enabled: (s) => s.undoLabel !== undefined },
  { id: 'edit.redo', title: 'Redo', run: redo, enabled: (s) => s.redoLabel !== undefined },
  { id: 'edit.delete', title: 'Delete', run: deleteSelection },
  { id: 'edit.cut', title: 'Cut', run: cutSelection, enabled: canCopy },
  { id: 'edit.copy', title: 'Copy', run: copySelection, enabled: canCopy },
  { id: 'edit.copyAsPng', title: 'Copy as PNG', run: copySelectionPicture, enabled: canCopy },
  { id: 'edit.copyAsSvg', title: 'Copy as SVG (outlines of shapes, lines and text)', run: copySelectionSvg, enabled: canCopy },
  { id: 'edit.copyAsText', title: 'Copy as Text', run: copySelectionText, enabled: (s) => canCopy() && s.selection.length > 0 && selectionHasText() },
  { id: 'edit.copyAsJson', title: 'Copy as JSON (for a text editor or an LLM)', run: copySelectionJson, enabled: canCopy },
  { id: 'edit.contextMenu', title: 'Open the Right-Click Menu', run: () => openObjectMenuFromKeys(state().selection), enabled: (s) => s.editingId === null && hasSlide(s) },
  { id: 'edit.paste', title: 'Paste', run: paste, enabled: (s) => s.editingId === null && hasSlide(s) },
  { id: 'edit.duplicate', title: 'Duplicate', run: duplicateSelection, enabled: canCopy },
  { id: 'edit.selectAll', title: 'Select all', run: selectAll, enabled: hasSlide },
  { id: 'edit.deselect', title: 'Deselect', run: escape },
  { id: 'view.grid', title: 'Show Grid', run: () => toggleGrid('show'), enabled: hasSlide },
  { id: 'view.snapGrid', title: 'Snap to Grid', run: () => toggleGrid('snap'), enabled: hasSlide },
  { id: 'view.guideV', title: 'Add Vertical Guide', run: () => addGuide('x'), enabled: hasSlide },
  { id: 'view.guideH', title: 'Add Horizontal Guide', run: () => addGuide('y'), enabled: hasSlide },
  { id: 'view.measure', title: 'Measure', run: () => toggleTool('measure'), enabled: hasSlide },
  { id: 'view.nextTab', title: 'Next Ribbon Tab', run: () => stepRibbon(1) },
  { id: 'view.previousTab', title: 'Previous Ribbon Tab', run: () => stepRibbon(-1) },
  { id: 'view.notes', title: 'Show or Hide Notes', run: () => useEditor.setState((s) => ({ showNotes: !s.showNotes })) },
  { id: 'view.clearGuides', title: 'Clear Guides', run: () => dispatch('deck.setGuides', { x: [], y: [] }, { label: 'Clear guides' }), enabled: (s) => (s.deck.guides?.x.length ?? 0) + (s.deck.guides?.y.length ?? 0) > 0 },
  { id: 'edit.nudgeLeft', title: 'Nudge left', run: nudge(-1, 0), enabled: hasSelection },
  { id: 'edit.nudgeRight', title: 'Nudge right', run: nudge(1, 0), enabled: hasSelection },
  { id: 'edit.nudgeUp', title: 'Nudge up', run: nudge(0, -1), enabled: hasSelection },
  { id: 'edit.nudgeDown', title: 'Nudge down', run: nudge(0, 1), enabled: hasSelection },
  { id: 'edit.nudgeLeftMore', title: 'Nudge left 10 pt', run: nudge(-10, 0), enabled: hasSelection },
  { id: 'edit.nudgeRightMore', title: 'Nudge right 10 pt', run: nudge(10, 0), enabled: hasSelection },
  { id: 'edit.nudgeUpMore', title: 'Nudge up 10 pt', run: nudge(0, -10), enabled: hasSelection },
  { id: 'edit.nudgeDownMore', title: 'Nudge down 10 pt', run: nudge(0, 10), enabled: hasSelection },
  { id: 'edit.nudgeLeftLess', title: 'Nudge left a little', run: nudge(-0.1, 0), enabled: hasSelection },
  { id: 'edit.nudgeRightLess', title: 'Nudge right a little', run: nudge(0.1, 0), enabled: hasSelection },
  { id: 'edit.nudgeUpLess', title: 'Nudge up a little', run: nudge(0, -0.1), enabled: hasSelection },
  { id: 'edit.nudgeDownLess', title: 'Nudge down a little', run: nudge(0, 0.1), enabled: hasSelection },
  { id: 'edit.selectNext', title: 'Select Next Object', run: () => selectNext(1), enabled: canCycle },
  { id: 'edit.selectPrevious', title: 'Select Previous Object', run: () => selectNext(-1), enabled: canCycle },
  { id: 'edit.copyLook', title: 'Copy Look', run: copyLook, enabled: canCopyLook },
  { id: 'edit.pasteLook', title: 'Paste Look', run: () => pasteLook(), enabled: canPasteLook },
  { id: 'format.painter', title: 'Format Painter', run: togglePainter, enabled: canPaint },
  { id: 'arrange.rotateLeft', title: 'Rotate Left 15°', run: () => rotateSelection(-15), enabled: hasSelection },
  { id: 'arrange.rotateRight', title: 'Rotate Right 15°', run: () => rotateSelection(15), enabled: hasSelection },
  { id: 'slide.next', title: 'Next Slide', run: () => stepSlide(1), enabled: canStep(1) },
  { id: 'slide.previous', title: 'Previous Slide', run: () => stepSlide(-1), enabled: canStep(-1) },
  { id: 'slide.moveUp', title: 'Move Slide Up', run: () => moveSlide(-1), enabled: canStep(-1) },
  { id: 'slide.moveDown', title: 'Move Slide Down', run: () => moveSlide(1), enabled: canStep(1) },
  { id: 'view.guides', title: 'Show Guides', run: () => useEditor.setState((s) => ({ showGuides: !s.showGuides })) },
  { id: 'tool.select', title: 'Select', run: () => setTool(null) },
  { id: 'format.clear', title: 'Clear Formatting', run: clearFormatting, enabled: isEditing },
  { id: 'insert.citation', title: 'Citation', run: insertCitation, enabled: isEditing },
  { id: 'file.close', title: 'Close Window', run: () => void window.combodeck.window.requestClose() },
  { id: 'file.quit', title: 'Quit', run: () => void window.combodeck.window.requestClose() },
  { id: 'edit.find', title: 'Find', run: () => useEditor.setState({ findDialog: { replace: state().findDialog?.replace ?? false } }) },
  { id: 'edit.replace', title: 'Find and Replace', run: () => useEditor.setState({ findDialog: { replace: true } }) },
  { id: 'help.shortcuts', title: 'Keyboard Shortcuts', run: () => useEditor.setState({ shortcutsDialog: true, palette: false }) },
  // Help ▾ (decision 0054): each guide's example slides and page.
  ...GUIDES.filter((g) => g.slides).map((g) => ({ id: `help.example.${g.id}`, title: `Example Slides: ${g.title}`, run: () => openExampleSlides(g.id) })),
  ...GUIDES.map((g) => ({ id: `help.guide.${g.id}`, title: `User Guide: ${g.title}`, run: () => openGuidePage(g.id) })),
  { id: 'help.about', title: 'About ComboDeck', run: () => useEditor.setState({ aboutDialog: true, palette: false, shortcutsDialog: false }) },
  { id: 'app.palette', title: 'Command Palette', run: () => useEditor.setState({ palette: true, shortcutsDialog: false }) },
  { id: 'slide.new', title: 'New Slide', run: () => newSlide() },
  ...SLIDE_LAYOUTS.map((layout) => ({ id: `slide.layout.${layout}`, title: `New Slide: ${SLIDE_LAYOUT_NAMES[layout]}`, run: () => newSlide(layout) })),
  { id: 'slide.duplicate', title: 'Duplicate Slide', run: duplicateSlide, enabled: hasSlide },
  { id: 'slide.saveLayout', title: 'Save Slide as Layout', run: () => useEditor.setState({ layoutDialog: true }), enabled: hasSlide },
  { id: 'slide.delete', title: 'Delete Slide', run: deleteSlide, enabled: hasSlide },
  { id: 'slide.newChild', title: 'Child Slide', run: newChildSlide, enabled: hasSlide },
  {
    id: 'slide.promote',
    title: 'Promote Slide',
    run: () => {
      const id = state().currentSlideId;
      if (id) dispatch('slide.promote', { id }, { label: 'Promote Slide' });
    },
    enabled: canPromote,
  },
  {
    id: 'slide.demote',
    title: 'Demote Slide',
    run: () => {
      const id = state().currentSlideId;
      if (id) dispatch('slide.demote', { id }, { label: 'Demote Slide' });
    },
    enabled: canDemote,
  },
  { id: 'slide.toggleHidden', title: 'Hide Slide', run: toggleHidden, enabled: hasSlide },
  { id: 'slide.detach', title: 'Detach from Parent', run: detachSlide, enabled: (s) => currentSlide(s)?.parent !== undefined },
  { id: 'insert.slideNumber', title: 'Slide Number', run: insertSlideNumber, enabled: hasSlide },
  { id: 'insert.value', title: 'Value (a live number from a data file)', run: () => openValueDialog(), enabled: hasSlide },
  { id: 'insert.sectionField', title: 'Section Name', run: insertSectionField, enabled: hasSlide },
  { id: 'insert.agenda', title: 'Agenda', run: insertAgenda, enabled: hasSlide },
  { id: 'insert.table', title: 'Table', run: () => insertTable(3, 3), enabled: hasSlide },
  { id: 'insert.latex', title: 'LaTeX', run: () => void insertLatex(), enabled: hasSlide },
  { id: 'insert.paperFloat', title: 'Float from the Paper (a figure, table or algorithm of the project\'s paper, kept up to date)', run: () => void insertPaperFloat(), enabled: (s) => hasSlide(s) && s.project?.paper !== undefined },
  { id: 'insert.references', title: 'References', run: () => void insertReferences(), enabled: hasSlide },
  ...BLOCK_KINDS.map((kind) => ({ id: `insert.block.${kind}`, title: BLOCK_NAMES[kind], run: () => void insertBlock(kind), enabled: hasSlide })),
  { id: 'insert.latexAlgorithm', title: 'Algorithm (LaTeX)', run: () => void insertLatexAlgorithm(), enabled: hasSlide },
  { id: 'insert.code', title: 'Code', run: () => void insertCode(), enabled: hasSlide },
  { id: 'insert.liveTable', title: 'Live Table', run: () => void insertLiveTable(), enabled: hasSlide },
  { id: 'table.insertRowAbove', title: 'Insert Row Above', run: () => insertRow(false), enabled: hasTable },
  { id: 'table.insertRowBelow', title: 'Insert Row Below', run: () => insertRow(true), enabled: hasTable },
  { id: 'table.insertColumnLeft', title: 'Insert Column Left', run: () => insertColumn(false), enabled: hasTable },
  { id: 'table.insertColumnRight', title: 'Insert Column Right', run: () => insertColumn(true), enabled: hasTable },
  { id: 'table.deleteRows', title: 'Delete Rows', run: deleteRows, enabled: hasTable },
  { id: 'table.deleteColumns', title: 'Delete Columns', run: deleteColumns, enabled: hasTable },
  { id: 'table.mergeCells', title: 'Merge Cells', run: mergeCells, enabled: canMerge },
  { id: 'table.splitCell', title: 'Split Cells', run: splitCell, enabled: canSplit },
  { id: 'table.headerRow', title: 'Header Row', run: () => toggleStyle('headerRow'), enabled: hasTable },
  { id: 'table.firstColumn', title: 'First Column', run: () => toggleStyle('firstColumn'), enabled: hasTable },
  { id: 'table.bandedRows', title: 'Banded Rows', run: () => toggleStyle('bandedRows'), enabled: hasTable },
  { id: 'format.valignTop', title: 'Align Text to Top', run: () => valign('top'), enabled: canValign },
  { id: 'format.valignMiddle', title: 'Align Text to Middle', run: () => valign('middle'), enabled: canValign },
  { id: 'format.valignBottom', title: 'Align Text to Bottom', run: () => valign('bottom'), enabled: canValign },
  { id: 'table.alignLeft', title: 'Align Column Left', run: () => alignColumns('left'), enabled: hasTable },
  { id: 'table.alignCenter', title: 'Center Column', run: () => alignColumns('center'), enabled: hasTable },
  { id: 'table.alignRight', title: 'Align Column Right', run: () => alignColumns('right'), enabled: hasTable },
  { id: 'table.alignJustify', title: 'Justify Column', run: () => alignColumns('justify'), enabled: hasTable },
  { id: 'table.alignDecimal', title: 'Align on Decimal Point', run: () => alignColumns('decimal'), enabled: hasTable },
  { id: 'table.refresh', title: 'Refresh', run: refreshSelectedTable, enabled: (s) => selectedTable(s)?.live !== undefined },
  { id: 'table.freeze', title: 'Freeze', run: () => freezeSelectedTable(true), enabled: (s) => selectedTable(s)?.live !== undefined },
  { id: 'table.unfreeze', title: 'Follow file', run: () => freezeSelectedTable(false), enabled: (s) => selectedTable(s)?.live !== undefined },
  { id: 'table.makeStatic', title: 'Convert to Static', run: makeTableStatic, enabled: (s) => selectedTable(s)?.live !== undefined },
  { id: 'table.changeSource', title: 'Change Source', run: () => void changeTableSource(), enabled: (s) => selectedTable(s)?.live !== undefined },
  { id: 'insert.rect', title: 'Rectangle', run: () => toggleTool('rect'), enabled: hasSlide },
  { id: 'insert.ellipse', title: 'Oval', run: () => toggleTool('ellipse'), enabled: hasSlide },
  { id: 'insert.line', title: 'Line', run: () => toggleTool('line'), enabled: hasSlide },
  { id: 'insert.arrow', title: 'Arrow', run: () => toggleTool('arrow'), enabled: hasSlide },
  { id: 'insert.text', title: 'Text Box', run: () => toggleTool('text'), enabled: hasSlide },
  { id: 'insert.polygon', title: 'Polygon', run: () => toggleTool('polygon'), enabled: hasSlide },
  { id: 'insert.blockArrow', title: 'Block Arrow', run: () => toggleTool('blockArrow'), enabled: hasSlide },
  { id: 'insert.star', title: 'Star', run: () => toggleTool('star'), enabled: hasSlide },
  { id: 'insert.freeform', title: 'Freeform', run: () => toggleTool('freeform'), enabled: hasSlide },
  { id: 'insert.pen', title: 'Pen', run: () => toggleTool('pen'), enabled: hasSlide },
  { id: 'insert.scribble', title: 'Scribble', run: () => toggleTool('scribble'), enabled: hasSlide },
  { id: 'insert.connector', title: 'Connector', run: () => toggleTool('connector'), enabled: hasSlide },
  { id: 'insert.elbow', title: 'Elbow Connector', run: () => toggleTool('elbow'), enabled: hasSlide },
  { id: 'insert.picture', title: 'Picture', run: () => void insertPicture(false), enabled: hasSlide },
  { id: 'insert.livePicture', title: 'Live Picture', run: () => void insertPicture(true), enabled: hasSlide },
  { id: 'insert.video', title: 'Video', run: () => void insertPicture(false, undefined, undefined, true), enabled: hasSlide },
  { id: 'picture.refresh', title: 'Refresh', run: refreshSelected, enabled: hasLivePicture },
  { id: 'picture.freeze', title: 'Freeze', run: () => freezeSelected(true), enabled: hasLivePicture },
  { id: 'picture.unfreeze', title: 'Follow file', run: () => freezeSelected(false), enabled: hasLivePicture },
  { id: 'picture.makeStatic', title: 'Convert to Static', run: () => void makeStaticSelected(), enabled: hasLivePicture },
  { id: 'picture.changeSource', title: 'Change Source', run: () => void changeSource(), enabled: (s) => selectedPictures(s).length === 1 },
  { id: 'picture.crop', title: 'Crop', run: cropPicture, enabled: (s) => selectedPictures(s).length === 1 },
  { id: 'insert.equation', title: 'Equation', run: () => insertEquation(false), enabled: hasSlide },
  { id: 'insert.displayEquation', title: 'Display Equation', run: () => insertEquation(true), enabled: hasSlide },
  {
    id: 'edit.editText',
    title: 'Edit text',
    run: editText,
    enabled: (s) => s.editingId === null && (selectedTextHosts(s).length === 1 || (s.selection.length === 1 && hasTable(s))),
  },
  { id: 'format.growFont', title: 'Increase Font Size', run: () => stepFontSize(1), enabled: hasText },
  { id: 'format.shrinkFont', title: 'Decrease Font Size', run: () => stepFontSize(-1), enabled: hasText },
  { id: 'format.bold', title: 'Bold', run: () => toggleMark('bold'), enabled: hasText },
  { id: 'format.italic', title: 'Italic', run: () => toggleMark('italic'), enabled: hasText },
  { id: 'format.underline', title: 'Underline', run: () => toggleMark('underline'), enabled: hasText },
  { id: 'format.strike', title: 'Strikethrough', run: () => toggleMark('strike'), enabled: hasText },
  { id: 'format.alert', title: 'Alert', run: () => toggleMark('alert'), enabled: hasText },
  { id: 'format.subscript', title: 'Subscript', run: () => toggleMark('subscript'), enabled: hasText },
  { id: 'format.superscript', title: 'Superscript', run: () => toggleMark('superscript'), enabled: hasText },
  { id: 'format.bullets', title: 'Bullets', run: () => toggleList('bullet'), enabled: hasText },
  { id: 'format.numbering', title: 'Numbering', run: () => toggleList('ordered'), enabled: hasText },
  { id: 'format.indent', title: 'Increase List Level', run: () => indent(true), enabled: (s) => s.editingId !== null },
  { id: 'format.outdent', title: 'Decrease List Level', run: () => indent(false), enabled: (s) => s.editingId !== null },
  { id: 'format.alignLeft', title: 'Align Text Left', run: () => setAlign('left'), enabled: hasText },
  { id: 'format.alignCenter', title: 'Center Text', run: () => setAlign('center'), enabled: hasText },
  { id: 'format.alignRight', title: 'Align Text Right', run: () => setAlign('right'), enabled: hasText },
  { id: 'format.justify', title: 'Justify', run: () => setAlign('justify'), enabled: hasText },
  { id: 'arrange.flipH', title: 'Flip Horizontal', run: () => onSelection('object.flip', { axis: 'horizontal' }), enabled: hasSelection },
  { id: 'arrange.flipV', title: 'Flip Vertical', run: () => onSelection('object.flip', { axis: 'vertical' }), enabled: hasSelection },
  { id: 'arrange.front', title: 'Bring to Front', run: () => onSelection('object.order', { to: 'front' }), enabled: hasSelection },
  { id: 'arrange.forward', title: 'Bring Forward', run: () => onSelection('object.order', { to: 'forward' }), enabled: hasSelection },
  { id: 'arrange.backward', title: 'Send Backward', run: () => onSelection('object.order', { to: 'backward' }), enabled: hasSelection },
  { id: 'arrange.back', title: 'Send to Back', run: () => onSelection('object.order', { to: 'back' }), enabled: hasSelection },
  { id: 'arrange.group', title: 'Group', run: () => group(), enabled: hasMany(2) },
  { id: 'symbol.make', title: 'Make Symbol', run: makeSymbol, enabled: (s) => s.selection.length > 0 && s.editingId === null },
  { id: 'symbol.detach', title: 'Detach Symbol', run: detachSymbol, enabled: (s) => selectedInstances(s).length > 0 },
  { id: 'arrange.clip', title: 'Make Clipping Mask', run: () => group(true), enabled: hasMany(2) },
  { id: 'arrange.releaseClip', title: 'Release Clipping Mask', run: releaseClip, enabled: (s) => selectedClipGroup(s) !== undefined },
  { id: 'arrange.mask', title: 'Make Opacity Mask', run: makeOpacityMask, enabled: hasMany(2) },
  { id: 'arrange.releaseMask', title: 'Release Opacity Mask', run: releaseOpacityMask, enabled: (s) => selectedMaskGroup(s) !== undefined },
  {
    id: 'arrange.release',
    title: 'Release Clipping or Opacity Mask',
    run: () => (selectedClipGroup(state()) !== undefined ? releaseClip() : releaseOpacityMask()),
    enabled: (s) => selectedClipGroup(s) !== undefined || selectedMaskGroup(s) !== undefined,
  },
  { id: 'shape.unite', title: 'Unite Shapes', run: () => combineShapes('unite'), enabled: canCombine },
  { id: 'shape.intersect', title: 'Intersect Shapes', run: () => combineShapes('intersect'), enabled: canCombine },
  { id: 'shape.subtract', title: 'Subtract Front Shapes', run: () => combineShapes('subtract'), enabled: canCombine },
  { id: 'shape.exclude', title: 'Exclude Overlap', run: () => combineShapes('exclude'), enabled: canCombine },
  { id: 'shape.outlineStroke', title: 'Outline Stroke', run: outlineStroke, enabled: canOutlineStroke },
  { id: 'shape.convertToPath', title: 'Convert to Path', run: () => onSelection('object.convertToPath'), enabled: canConvertToPath },
  { id: 'shape.textToOutlines', title: 'Convert Text to Outlines', run: () => void convertTextToOutlines(), enabled: (s) => selectedTextBoxes(s).length > 0 },
  { id: 'shape.recolor', title: 'Recolor', run: () => useEditor.setState({ recolorDialog: true }), enabled: (s) => s.selection.length > 0 && s.editingId === null },
  { id: 'arrange.repeat', title: 'Repeat', run: () => useEditor.setState({ repeatDialog: true }), enabled: (s) => s.selection.length > 0 && s.editingId === null },
  { id: 'arrange.repeatTransform', title: 'Repeat Transform', run: repeatTransform, enabled: canRepeatTransform },
  { id: 'arrange.ungroup', title: 'Ungroup', run: ungroup, enabled: isGroupSelected },
  { id: 'align.left', title: 'Align Left', run: () => align('left'), enabled: hasSelection },
  { id: 'align.center', title: 'Align Center', run: () => align('center'), enabled: hasSelection },
  { id: 'align.right', title: 'Align Right', run: () => align('right'), enabled: hasSelection },
  { id: 'align.top', title: 'Align Top', run: () => align('top'), enabled: hasSelection },
  { id: 'align.middle', title: 'Align Middle', run: () => align('middle'), enabled: hasSelection },
  { id: 'align.bottom', title: 'Align Bottom', run: () => align('bottom'), enabled: hasSelection },
  {
    id: 'align.distributeH',
    title: 'Distribute Horizontally',
    run: () => distribute('horizontal'),
    enabled: (s) => s.selection.length >= (s.alignTo === 'slide' ? 1 : 3),
  },
  {
    id: 'align.distributeV',
    title: 'Distribute Vertically',
    run: () => distribute('vertical'),
    enabled: (s) => s.selection.length >= (s.alignTo === 'slide' ? 1 : 3),
  },
  { id: 'show.fromStart', title: 'From Beginning', run: () => startPresenting(false), enabled: (s) => s.deck.slides.length > 0 },
  { id: 'show.fromCurrent', title: 'From Current Slide', run: () => startPresenting(true), enabled: hasSlide },
  { id: 'show.presenterView', title: 'Presenter View', run: () => startPresenting(true, true), enabled: hasSlide },
  { id: 'view.zoomIn', title: 'Zoom In', run: () => setZoom(nextZoom(state().zoom, 1)) },
  { id: 'view.zoomOut', title: 'Zoom Out', run: () => setZoom(nextZoom(state().zoom, -1)) },
  { id: 'view.zoomFit', title: 'Fit Slide to Window', run: () => setZoom(state().zoom, true) },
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
  { id: 'design.slideSize', title: 'Slide Size', run: () => useEditor.setState({ slideSizeDialog: true }) },
  { id: 'design.footer', title: 'Header and Footer', run: () => useEditor.setState({ footerDialog: true }) },
  { id: 'design.customSize', title: 'Custom Size', run: () => useEditor.setState({ slideSizeDialog: true }) },
  { id: 'design.macros', title: 'Math Macros', run: () => useEditor.setState({ macrosDialog: true }) },
  { id: 'design.theme', title: 'Theme', run: () => useEditor.setState({ themeDialog: true }) },
  ...REVIEW_APP_COMMANDS,
];

const byId = new Map(APP_COMMANDS.map((c) => [c.id, c]));

export function appCommand(id: string): AppCommand {
  const c = byId.get(id);
  if (!c) throw new Error(`unknown app command "${id}"`);
  return c;
}

/**
 * Whether `c` can run now. An enabled check that fails counts as disabled: the ribbon asks on every
 * change, so an error here must never take the window down.
 */
export function isEnabled(c: AppCommand, s: EditorState): boolean {
  if (!c.enabled) return true;
  try {
    return c.enabled(s);
  } catch (e) {
    console.error(`ComboDeck: checking "${c.id}" failed`, e);
    return false;
  }
}

export function runAppCommand(id: string): void {
  const c = appCommand(id);
  if (!isEnabled(c, state())) return;
  void c.run();
}

setCommandRunner((id) => {
  const c = byId.get(id);
  if (!c || !isEnabled(c, state())) return false;
  void c.run();
  return true;
});

/** Ask the ribbon to show the next (1) or previous (-1) tab; the ribbon owns which tabs exist. */
function stepRibbon(by: 1 | -1): void {
  useEditor.setState((s) => ({ ribbonStep: { by, n: (s.ribbonStep?.n ?? 0) + 1 } }));
}

const CANVAS_KEYS = keymap('canvas');
const APP_KEYS = keymap('app');
const SLIDE_LIST_KEYS = keymap('slides');
const TOOL_KEYS = keymap('tools');

/** Keys of the slide list (Tab nests, Ctrl+↑ moves, Delete deletes): the command for a key event, if any. */
export function slideListCommand(e: KeyboardEvent): string | undefined {
  return SLIDE_LIST_KEYS.get(keyName(e));
}

/** Whether the user has selected text outside the slide (panel help, a status line, a dialog). */
function pageTextSelected(): boolean {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.toString().trim() === '') return false;
  const node = sel.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return !el?.closest('.canvas');
}

/** Keyboard handling for the window; text fields keep their own keys. */
export function handleKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented) return; // handled by the text editor, a popover or a dialog
  const target = e.target as HTMLElement | null;
  // The Terminal tab's keys all go to the AI assistant (decision 0050 §5).
  if (target?.closest('.terminal-host')) return;
  const name = keyName(e);
  // Keys that work everywhere, also while typing (M25): Ctrl+S, F5, Ctrl+T, F1 and so on.
  const anywhere = APP_KEYS.get(name);
  if (anywhere) {
    e.preventDefault();
    runAppCommand(anywhere);
    return;
  }
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) return; // fields keep their keys
  // Enter and Space press the button (or tab, menu item) that has the keyboard focus, as in any app.
  if ((e.key === 'Enter' || e.key === ' ') && target?.closest('button, a[href], [role="button"], [role="tab"], [role="menuitem"]')) return;
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && state().editingId !== null && selectedTable()) {
    // A Tab typed while the next cell's editor is mounting.
    e.preventDefault();
    moveCell(e.shiftKey ? -1 : 1);
    return;
  }
  // Tab moves the keyboard focus through buttons and panels as usual; on the slide it steps objects.
  if (e.key === 'Tab' && target && target !== document.body && !target.closest('.canvas')) return;
  const id = CANVAS_KEYS.get(name);
  // Text selected in a panel or dialog (not on the slide) copies as text, as in any app.
  if (id === 'edit.copy' && pageTextSelected()) return;
  if (id) {
    e.preventDefault();
    runAppCommand(id);
    return;
  }
  // A tool letter (M25) picks a tool when nothing is selected; with a selection, typing goes to its text.
  const tool = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey ? TOOL_KEYS.get(name) : undefined;
  if (tool && state().selection.length === 0 && state().editingId === null) {
    e.preventDefault();
    runAppCommand(tool);
    return;
  }
  typeToEdit(e);
}

/**
 * Typing a character with one text box or shape selected starts editing it, replacing its text
 * (as in PowerPoint). Space is left to panning.
 */
/** The text typed into an object that is just starting to edit (keys a moment apart). */
let typing: { id: string; text: string; key: string; at: number } | null = null;
let typingCounter = 0;

/**
 * `id` (empty) has just started editing: keys typed before its editor has the focus go into it
 * rather than being lost (e.g. right after clicking a master's placeholder).
 */
export function expectTyping(id: string): void {
  typing = { id, text: '', key: `type-${++typingCounter}`, at: Date.now() };
}

/** Typing into the cursor cell of the selected table: as for text boxes, keys that arrive before the cell's editor has the focus go into the cell. */
function typeToCell(e: KeyboardEvent, s: EditorState, slide: string, table: TableObject): void {
  const { r0: row, c0: col } = cellRange(s);
  const id = `${table.id}:${row}:${col}`;
  if (s.editingId === table.id) {
    const editor = activeEditor();
    if (editor && !editor.isDestroyed && typing?.id !== id) {
      e.preventDefault();
      editor.chain().focus('end').insertContent({ type: 'text', text: e.key }).run();
      return;
    }
  }
  if (!typing || typing.id !== id || Date.now() - typing.at > 1000) typing = { id, text: '', key: `type-${++typingCounter}`, at: Date.now() };
  typing.at = Date.now();
  typing.text += e.key;
  e.preventDefault();
  const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: typing.text }] }] } as RichDoc;
  dispatch('table.setCell', { slide, id: table.id, row, col, content }, { coalesceKey: typing.key, label: 'Edit cell' });
  if (s.editingId === null) editCell(row, col);
}

function typeToEdit(e: KeyboardEvent): void {
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
  const s = state();
  // Space is panning, except while an editor that is starting up collects the typing.
  if (e.key === ' ' && !(s.editingId !== null && typing?.id === s.editingId)) return;
  const table = selectedTable(s);
  if (s.currentSlideId && table) return typeToCell(e, s, s.currentSlideId, table);
  const host = selectedTextHosts(s)[0];
  if (!s.currentSlideId || !host) return;
  if (s.editingId !== null) {
    // Keys that arrive while the editor is still mounting reach the window, not the editor: they
    // extend the text typed so far (the editor loads it, then takes the keys itself).
    if (!typing || typing.id !== s.editingId || Date.now() - typing.at > 1000) return;
    typing.at = Date.now();
    const editor = activeEditor();
    if (editor && !editor.isDestroyed) {
      // The editor is there but does not have the focus yet: type into it and give it the focus.
      e.preventDefault();
      editor.chain().focus('end').insertContent({ type: 'text', text: e.key }).run();
      return;
    }
    typing.text += e.key;
  } else {
    if (s.selection.length !== 1) return;
    typing = { id: host.id, text: e.key, key: `type-${++typingCounter}`, at: Date.now() };
  }
  e.preventDefault();
  const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: typing.text }] }] } as RichDoc;
  dispatch('object.update', { slide: s.currentSlideId, id: host.id, props: contentProps(host, content) }, { coalesceKey: typing.key, label: 'Edit text' });
  if (s.editingId === null) startEditing(host.id, null);
}

/** Exposed for tests and the smoke run. */
export function debugHandle() {
  return {
    session,
    state,
    runAppCommand,
    exportPdf,
    exportPng,
    setPngDpi,
    insertPicture,
    changeSource,
    pictures: () => usePictures.getState(),
    frames: () => useFrames.getState(),
    insertLiveTable,
    openValueDialog,
    liveTables: () => useLiveTables.getState(),
    insertLatex,
    insertPaperFloat,
    insertReferences,
    insertBlock,
    insertCode,
    latexBoxes: () => useLatexBoxes.getState(),
    select,
    exportCut,
    /** The Review tab's state and the AI features' state and settings (decision 0050). */
    review: () => useReview.getState(),
    warn: (text: string) => warn(text),
    ai: () => useAi.getState(),
    setAi: (p: Partial<Pick<ReturnType<typeof useAi.getState>, 'preset' | 'custom' | 'autoSubmit' | 'autoSubmitConfirmed' | 'history' | 'edits'>>) => useAi.setState(p),
  };
}
