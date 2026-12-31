/**
 * Commands added with the keyboard scheme (M25, decision 0030): copy and paste look, select the
 * next object, fine nudges, 15° rotation, moving between and reordering slides, and two text
 * commands (clear formatting, insert a citation). Each is a named app command, so the ribbon, the
 * command palette and the shortcut table all run the same code.
 */
import { applyNamedStyle, objectBounds, styleFromObject, walkObjects, type Gradient, type ObjectStyle, type SlideObject } from '@combodeck/core';
import { activeEditor } from '../text/active.ts';
import { selectedObjects } from './drawCommands.ts';
import { dispatch, notify, select, setCurrentSlide, useEditor, type EditorState } from './store.ts';

const state = () => useEditor.getState();
let keyCounter = 0;
const nextKey = () => `key-${++keyCounter}`;

// --- copy and paste look ------------------------------------------------------------------------

/** The copied look: fill, outline, corner radius, opacity, text style and padding, and any gradient. */
let copiedLook: { style: ObjectStyle; gradient: Gradient | null } | null = null;

export function canCopyLook(s: EditorState): boolean {
  return s.editingId === null && selectedObjects(s).length === 1 && selectedObjects(s)[0]!.type !== 'group';
}

export function copyLook(): void {
  const o = selectedObjects()[0];
  if (!o || o.type === 'group') return;
  const g = (o as { gradient?: Gradient }).gradient;
  copiedLook = { style: styleFromObject(o), gradient: g ?? null };
  useEditor.setState({ lookCopied: true });
}

export function canPasteLook(s: EditorState): boolean {
  return s.lookCopied && s.editingId === null && s.selection.length > 0;
}

/** Give every selected object the copied look, as one undo step. */
export function pasteLook(label = 'Paste look'): void {
  const look = copiedLook;
  const slide = state().currentSlideId;
  if (!look || !slide) return;
  const key = nextKey();
  for (const o of selectedObjects()) {
    if (o.type === 'group') continue;
    const next = applyNamedStyle(o, look.style) as Record<string, unknown>;
    const props: Record<string, unknown> = {};
    for (const k of ['opacity', 'fill', 'stroke', 'cornerRadius', 'style', 'padding', 'text']) {
      if (JSON.stringify(next[k]) !== JSON.stringify((o as Record<string, unknown>)[k])) props[k] = next[k];
    }
    if (Object.keys(props).length) dispatch('object.update', { slide, id: o.id, props }, { coalesceKey: key, label });
    if ('fill' in o && o.type !== 'code' && JSON.stringify((o as { gradient?: Gradient }).gradient ?? null) !== JSON.stringify(look.gradient)) {
      dispatch('shape.setGradient', { slide, ids: [o.id], gradient: look.gradient }, { coalesceKey: key, label });
    }
  }
}

// --- format painter -----------------------------------------------------------------------------

export function canPaint(s: EditorState): boolean {
  return s.painter !== null || canCopyLook(s);
}

/**
 * The Format Painter (decision 0034): copy the selected object's look, then give it to the next
 * object clicked (selected). Clicking the painter again, Escape or a click on empty slide cancels.
 */
export function togglePainter(): void {
  if (state().painter) {
    useEditor.setState({ painter: null });
    return;
  }
  if (!canCopyLook(state())) return;
  copyLook();
  useEditor.setState({ painter: { from: [...state().selection] } });
  notify('Click an object to give it this look. Escape cancels.');
}

useEditor.subscribe((s, prev) => {
  if (s.painter !== prev.painter) document.body.classList.toggle('painting', s.painter !== null);
  if (!s.painter || !prev.painter || s.selection === prev.selection) return;
  if (s.selection.length === 0 || s.editingId !== null) {
    useEditor.setState({ painter: null });
    return;
  }
  if (s.selection.join() === s.painter.from.join()) return;
  useEditor.setState({ painter: null });
  pasteLook('Format Painter');
});

// --- selection ----------------------------------------------------------------------------------

/** The objects Tab steps through: the slide's own (or an isolated group's), unlocked and shown, back to front. */
function cycleList(s: EditorState): SlideObject[] {
  const objects = s.deck.slides.find((x) => x.id === s.currentSlideId)?.objects ?? [];
  const group = s.isolated ? [...walkObjects(objects)].find((o) => o.id === s.isolated) : undefined;
  const pool = group?.type === 'group' ? group.children : objects;
  return pool.filter((o) => !o.locked && !o.hidden);
}

export function canCycle(s: EditorState): boolean {
  return s.editingId === null && cycleList(s).length > 0;
}

/** Select the next (or previous) object, wrapping around; from no selection, the first (or last). */
export function selectNext(direction: 1 | -1): void {
  const s = state();
  const list = cycleList(s);
  if (!list.length) return;
  const at = list.findIndex((o) => o.id === s.selection[s.selection.length - 1]);
  const i = at < 0 ? (direction > 0 ? 0 : list.length - 1) : (at + direction + list.length) % list.length;
  select([list[i]!.id]);
}

// --- rotation -----------------------------------------------------------------------------------

/** Rotate each selected object by `angle` degrees about its own centre (PowerPoint's Alt+arrow). */
export function rotateSelection(angle: number): void {
  const s = state();
  const slide = s.currentSlideId;
  if (!slide) return;
  const key = nextKey();
  for (const o of selectedObjects(s)) {
    if (o.locked) continue;
    const b = objectBounds(o);
    dispatch('object.rotate', { slide, ids: [o.id], angle, about: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } }, { coalesceKey: key, label: 'Rotate' });
  }
}

// --- slides -------------------------------------------------------------------------------------

export function canStep(direction: 1 | -1): (s: EditorState) => boolean {
  return (s) => {
    const i = s.deck.slides.findIndex((x) => x.id === s.currentSlideId);
    return i >= 0 && i + direction >= 0 && i + direction < s.deck.slides.length;
  };
}

/** Go to the next or previous slide in the slide list. */
export function stepSlide(direction: 1 | -1): void {
  const s = state();
  const i = s.deck.slides.findIndex((x) => x.id === s.currentSlideId);
  const next = s.deck.slides[i + direction];
  if (next) setCurrentSlide(next.id);
}

/** Move the current slide one place up or down the slide list. */
export function moveSlide(direction: 1 | -1): void {
  const s = state();
  const i = s.deck.slides.findIndex((x) => x.id === s.currentSlideId);
  if (i < 0 || !s.deck.slides[i + direction]) return;
  dispatch('slide.move', { ids: [s.currentSlideId], index: i + direction }, { label: direction < 0 ? 'Move slide up' : 'Move slide down' });
}

// --- text ---------------------------------------------------------------------------------------

export const isEditing = (s: EditorState) => s.editingId !== null;

/** Remove the character formatting (bold, color, size and so on) from the selected text. */
export function clearFormatting(): void {
  activeEditor()?.chain().focus().unsetAllMarks().run();
}

/**
 * Start a citation at the cursor: types `\cite{`. Typing the key and the closing brace turns it
 * into a citation, as typing the whole command by hand does.
 */
export function insertCitation(): void {
  activeEditor()?.chain().focus().insertContent('\\cite{').run();
}
