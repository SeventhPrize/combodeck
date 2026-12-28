/**
 * The Review tab's state (decision 0050): comments and their drafts, the comment tool, Track
 * Changes and the change sets waiting for review. Document changes go through commands
 * (`comment.*`, `change.*`); what is only a view (which comment is selected, the panel tab, the
 * Compare dialog) lives here.
 */
import { deckComments, diffDecks, findComment, newId, revertChange, type Area, type ChangeSet, type Deck } from '@combodeck/core';
import { create } from 'zustand';
import { setPaneOpen, setPaneSize, useLayout } from '../ui/layoutPrefs.ts';
import { dispatch, notify, session, setCurrentSlide, setTool, stopEditing, useEditor } from './store.ts';

/** The right panel's tabs; Terminal shows only while AI features are on. */
export type PanelTab = 'format' | 'layers' | 'comments' | 'terminal';

/** What an Ask AI button asks about (decision 0050 §6). */
export type AskKind = 'slide' | 'selection' | 'comment';

/** A comment being typed in the Comments tab. */
export type CommentDraft =
  | { kind: 'new'; slide: string; objects?: string[]; at?: { x: number; y: number }; rect?: Area; ask?: AskKind }
  | { kind: 'reply'; slide: string; comment: string; ask?: AskKind }
  | { kind: 'edit'; slide: string; comment: string; reply?: string; text: string; moved?: Anchor };

/** Where a comment is pinned: a point, a rectangle or objects; none of them is the whole slide. */
export type Anchor = { at?: { x: number; y: number } | undefined; rect?: Area | undefined; objects?: string[] | undefined };

export interface ReviewState {
  panelTab: PanelTab;
  /** Comment markers are drawn on the slide (Review › Show Comments). */
  showComments: boolean;
  /**
   * New Comment is waiting for a click or a drag on the slide; `ask` when an Ask AI button armed it,
   * `redraw` when it pins the comment being written or edited anew.
   */
  placing: { ask?: AskKind; redraw?: boolean } | null;
  selectedComment: string | null;
  selectedChange: string | null;
  draft: CommentDraft | null;
  /** Track Changes is on: the deck as it was when the current change set began. */
  tracking: { before: Deck } | null;
  /** The change set shown in the Compare dialog: one in the deck, or a record from the history. */
  compare: ChangeSet | null;
  historyDialog: boolean;
  /** A warning shown at the top of the slide until closed (the status bar is easy to miss). */
  warning: string | null;
  /** `ai`: a notice that an AI item landed, in the AI color. */
  warningTone: 'warning' | 'ai';
  /** A button in the warning bar next to Close. */
  warningAction: { label: string; title?: string; run: () => void } | null;
}

export const useReview = create<ReviewState>(() => ({
  panelTab: 'format',
  showComments: true,
  placing: null,
  selectedComment: null,
  selectedChange: null,
  draft: null,
  tracking: null,
  compare: null,
  historyDialog: false,
  warning: null,
  warningTone: 'warning',
  warningAction: null,
}));

const set = useReview.setState;
const get = useReview.getState;
const editor = () => useEditor.getState();

/** The panel's width the Terminal tab asks for: about 80 columns (decision 0050 §5). */
const TERMINAL_WIDTH = 680;
let widened = false;

/**
 * Show a tab of the right panel, opening the panel if it was dragged shut. The first time the
 * Terminal tab shows, a narrow panel widens so the AI assistant has room; after that the width is
 * the user's.
 */
export function openPanel(tab: PanelTab): void {
  setPaneOpen('properties', true);
  set({ panelTab: tab });
  if (tab === 'terminal' && !widened) {
    widened = true;
    const now = useLayout.getState().properties;
    if (now < TERMINAL_WIDTH) setPaneSize('properties', Math.max(now, Math.min(TERMINAL_WIDTH, Math.round(window.innerWidth * 0.45))));
  }
}

// A deck opened, or a new one: the review view starts afresh (Track Changes is per deck).
useEditor.subscribe((s, prev) => {
  if (s.dir === prev.dir && s.file === prev.file) return;
  set({ placing: null, selectedComment: null, selectedChange: null, draft: null, tracking: null, compare: null });
});

// The selected comment was resolved, from its card, by an AI assistant or by undo or redo: it leaves
// the slide at once, since a resolved comment's marker shows only while it is selected.
useEditor.subscribe((s, prev) => {
  const id = get().selectedComment;
  if (!id || s.deck === prev.deck) return;
  if (findComment(s.deck, id)?.comment.resolved && !findComment(prev.deck, id)?.comment.resolved) set({ selectedComment: null });
});

// --- comments ------------------------------------------------------------------------------------

/** Start typing a comment in the Comments tab. */
export function startDraft(draft: CommentDraft): void {
  set({ draft, placing: null, ...(draft.kind === 'new' ? { selectedComment: null } : { selectedComment: draft.comment }) });
  openPanel('comments');
}

export function cancelDraft(): void {
  set({ draft: null, placing: null });
}

let warningTimer: ReturnType<typeof setTimeout> | undefined;

export interface WarnOptions {
  tone?: 'warning' | 'ai';
  /** How long it shows; 20 seconds unless given. */
  seconds?: number;
  action?: { label: string; title?: string; run: () => void };
}

/** Show a warning (or an AI notice) at the top of the slide; it closes itself after a while. */
export function warn(text: string, options: WarnOptions = {}): void {
  clearTimeout(warningTimer);
  set({ warning: text, warningTone: options.tone ?? 'warning', warningAction: options.action ?? null });
  warningTimer = setTimeout(closeWarning, (options.seconds ?? 20) * 1000);
}

export function closeWarning(): void {
  clearTimeout(warningTimer);
  set({ warning: null, warningAction: null });
}

/** Escape while placing: Redraw Area stops and the draft stays; New Comment is cancelled. */
export function cancelPlacing(): void {
  if (get().placing?.redraw) set({ placing: null });
  else cancelDraft();
}

/**
 * New Comment (decision 0050 §2): with objects selected the comment is pinned to them; otherwise
 * the next click on the slide places a point comment and a drag a rectangle comment.
 */
export function newComment(ask?: AskKind): void {
  const { currentSlideId, selection } = editor();
  if (!currentSlideId) return;
  stopEditing();
  if (selection.length) {
    startDraft({ kind: 'new', slide: currentSlideId, objects: [...selection], ...(ask ? { ask } : {}) });
    return;
  }
  setTool(null);
  set({ placing: ask ? { ask } : {}, draft: null, showComments: true });
}

/** The comment tool's click (a point) or drag (a rectangle) on the current slide. */
export function placeComment(where: { at: { x: number; y: number } } | { rect: Area }): void {
  const slide = editor().currentSlideId;
  const { placing, draft } = get();
  if (placing?.redraw && draft) {
    set({ placing: null });
    moveDraft(where);
    return;
  }
  const ask = placing?.ask;
  if (!slide) return cancelDraft();
  startDraft({ kind: 'new', slide, ...where, ...(ask ? { ask } : {}) });
}

/**
 * Where the comment being written or edited is pinned: the draft's own place, or for an edit the
 * comment's until it is moved. Null for a reply, which has no place of its own.
 */
export function draftAnchor(draft: CommentDraft | null): Anchor | null {
  if (!draft) return null;
  if (draft.kind === 'new') return draft;
  if (draft.kind !== 'edit' || draft.reply) return null;
  if (draft.moved) return draft.moved;
  return findComment(session.deck, draft.comment)?.comment ?? null;
}

/** Pin the comment being written or edited somewhere else (Redraw Area, or a drag on the slide). */
export function moveDraft(where: Anchor): void {
  const draft = get().draft;
  if (!draft || draft.kind === 'reply' || (draft.kind === 'edit' && draft.reply)) return;
  if (draft.kind === 'new') {
    const { at: _at, rect: _rect, objects: _objects, ...rest } = draft;
    set({ draft: { ...rest, ...(where.at ? { at: where.at } : {}), ...(where.rect ? { rect: where.rect } : {}), ...(where.objects ? { objects: where.objects } : {}) } });
  } else set({ draft: { ...draft, moved: where } });
}

/** Redraw Area: the next click or drag on the slide pins the draft's comment there. */
export function redrawDraft(): void {
  if (!get().draft) return;
  setTool(null);
  set({ placing: { redraw: true }, showComments: true });
}

/** What posting a draft made: the comment it belongs to, for Ask AI. */
export interface Posted {
  slide: string;
  comment: string;
  ask?: AskKind;
}

/** Post the draft as a comment, a reply or an edit. Undefined if the text is empty or the command failed. */
export function postDraft(text: string): Posted | undefined {
  const draft = get().draft;
  const body = text.trim();
  if (!draft || !body) return undefined;
  let posted: Posted | undefined;
  if (draft.kind === 'new') {
    const id = dispatch<string>('comment.add', { slide: draft.slide, text: body, ...(draft.objects ? { objects: draft.objects } : {}), ...(draft.at ? { at: draft.at } : {}), ...(draft.rect ? { rect: draft.rect } : {}) }, { label: 'New Comment' });
    if (id) posted = { slide: draft.slide, comment: id, ...(draft.ask ? { ask: draft.ask } : {}) };
  } else if (draft.kind === 'reply') {
    const id = dispatch<string>('comment.reply', { slide: draft.slide, comment: draft.comment, text: body }, { label: 'Reply' });
    if (id) posted = { slide: draft.slide, comment: draft.comment, ...(draft.ask ? { ask: draft.ask } : {}) };
  } else {
    const before = session.deck;
    dispatch('comment.edit', { slide: draft.slide, comment: draft.comment, ...(draft.reply ? { reply: draft.reply } : {}), text: body, ...(draft.moved ? { move: true, ...draft.moved } : {}) }, { label: 'Edit Comment' });
    // The command returns nothing: it worked if the deck changed (or the text was already this).
    if (session.deck !== before || (!draft.moved && commentText(draft.comment, draft.reply) === body)) posted = { slide: draft.slide, comment: draft.comment };
  }
  if (posted) set({ draft: null, selectedComment: posted.comment, showComments: true });
  return posted;
}

function commentText(id: string, reply?: string): string | undefined {
  for (const { comment } of deckComments(session.deck)) {
    if (comment.id !== id) continue;
    return reply ? comment.replies?.find((r) => r.id === reply)?.text : comment.text;
  }
  return undefined;
}

export function deleteComment(slide: string, comment: string, reply?: string): void {
  dispatch('comment.delete', { slide, comment, ...(reply ? { reply } : {}) }, { label: reply ? 'Delete Reply' : 'Delete Comment' });
  if (!reply && get().selectedComment === comment) set({ selectedComment: null });
}

/** Resolve a comment (it stays as a grayed-out record) or open it again. */
export function resolveComment(slide: string, comment: string, resolved: boolean): void {
  dispatch('comment.resolve', { slide, comment, resolved }, { label: resolved ? 'Resolve Comment' : 'Reopen Comment' });
}

/** Select a comment: show its slide and its thread. */
export function selectComment(id: string | null): void {
  if (!id) {
    set({ selectedComment: null });
    return;
  }
  for (const { slide, comment } of deckComments(session.deck)) {
    if (comment.id !== id) continue;
    setCurrentSlide(slide.id);
    set({ selectedComment: id, selectedChange: null, showComments: true });
    openPanel('comments');
    return;
  }
}

/** The comments not yet resolved, in slide order. */
const openComments = (deck: Deck) => [...deckComments(deck)].filter((c) => !c.comment.resolved);

/** Previous and Next Comment: through the open comments, in slide order, wrapping around. */
export function stepComment(by: 1 | -1): void {
  const all = openComments(session.deck).map((c) => c.comment.id);
  if (!all.length) return;
  const { selectedComment } = get();
  let i = selectedComment ? all.indexOf(selectedComment) : -1;
  if (i < 0) {
    // From the current slide: the first comment on or after it (before it, going back).
    const slides = session.deck.slides.map((s) => s.id);
    const here = slides.indexOf(editor().currentSlideId ?? '');
    const at = openComments(session.deck).map((c) => slides.indexOf(c.slide.id));
    i = by > 0 ? at.findIndex((k) => k >= here) - 1 : at.findLastIndex((k) => k <= here) + 1;
    if (i < -1) i = by > 0 ? -1 : all.length;
  }
  selectComment(all[(i + by + all.length) % all.length]!);
}

export const hasComments = (deck: Deck): boolean => openComments(deck).length > 0;

// --- change sets -------------------------------------------------------------------------------

/** The deck's change sets waiting for review. */
export const openChanges = (deck: Deck): readonly ChangeSet[] => deck.changes ?? [];

/** Called with each change set that leaves the deck (kept or reverted), for the history (§8). */
let onClosed: (change: ChangeSet, how: 'kept' | 'reverted') => void = () => {};
export function onChangeClosed(listener: typeof onClosed): void {
  onClosed = listener;
}

/** Called after a change set is reverted, to put back the files it changed (§8). */
let restoreFiles: (change: ChangeSet) => Promise<string[]> = async () => [];
export function onRestoreFiles(listener: typeof restoreFiles): void {
  restoreFiles = listener;
}

/** Record what changed since `before` as a change set; its id, or null when nothing changed. */
export function recordChange(before: Deck, fields: Pick<ChangeSet, 'author' | 'title'> & Partial<Pick<ChangeSet, 'comment' | 'files'>>): string | null {
  const content = diffDecks(before, session.deck);
  if (!content && !fields.files?.length) return null;
  const change: ChangeSet = {
    id: newId('change'),
    created: new Date().toISOString(),
    ...fields,
    ...(content ?? { slides: [] }),
  };
  if (!change.files?.length) delete change.files;
  dispatch('change.record', { change }, { label: fields.author === 'agent' ? 'AI Change' : 'Track Changes' });
  return change.id;
}

/** Track Changes on or off; turning it off closes the change set (§3). */
export function toggleTracking(): void {
  if (get().tracking) {
    closeTracked();
    set({ tracking: null });
    notify('Track Changes is off. Later edits are not gathered into a change.');
  } else {
    stopEditing();
    set({ tracking: { before: session.deck } });
    notify('Track Changes is on. Your edits gather into one change until you turn it off.');
  }
}

function closeTracked(): string | null {
  const t = get().tracking;
  if (!t) return null;
  const id = recordChange(t.before, { author: 'user', title: 'Your changes' });
  if (id) set({ selectedChange: id });
  return id;
}

/** Keep a change set: its edits stay, and it leaves the list. */
export function keepChange(id: string): void {
  const kept = dispatch<ChangeSet>('change.keep', { id }, { label: 'Keep Change' });
  if (!kept) return;
  if (get().selectedChange === id) set({ selectedChange: null });
  onClosed(kept, 'kept');
}

/**
 * Revert a change set (decision 0050 §3). Parts edited again since stay as they are; ComboDeck
 * lists them first and asks. False if the user cancels.
 */
export async function revertOne(id: string, ask = true): Promise<boolean> {
  const change = openChanges(session.deck).find((c) => c.id === id);
  if (!change) return false;
  const { conflicts } = revertChange(session.deck, change);
  if (ask && conflicts.length && !window.confirm(`Some parts were edited again after this change, so Revert leaves them as they are:\n\n${conflicts.map((c) => `• ${c}`).join('\n')}\n\nRevert the rest of the change?`)) return false;
  // Edits gathered by Track Changes must not include the revert itself.
  if (get().tracking) closeTracked();
  const r = dispatch<{ change: ChangeSet; conflicts: string[] }>('change.revert', { id }, { label: 'Revert Change' });
  if (get().tracking) set({ tracking: { before: session.deck } });
  if (!r) return false;
  if (get().selectedChange === id) set({ selectedChange: null });
  const failed = change.files?.length ? await restoreFiles(change) : [];
  if (failed.length) warn(`These files could not be put back: ${failed.join(', ')}`);
  onClosed(change, 'reverted');
  return true;
}

export function keepAll(): void {
  for (const c of [...openChanges(session.deck)]) keepChange(c.id);
}

/** Revert every change set, newest first, after one question. */
export async function revertAll(): Promise<void> {
  const all = [...openChanges(session.deck)].reverse();
  if (!all.length) return;
  if (!window.confirm(`Revert all ${all.length} changes waiting for review? Parts edited again since stay as they are.`)) return;
  for (const c of all) await revertOne(c.id, false);
}

/** Select a change set and show the first slide it touched. */
export function selectChange(id: string): void {
  const change = openChanges(session.deck).find((c) => c.id === id);
  if (!change) return;
  const slide = change.slides.map((s) => s.id).find((s) => session.deck.slides.some((x) => x.id === s));
  if (slide) setCurrentSlide(slide);
  set({ selectedChange: id, selectedComment: null });
  openPanel('comments');
}

/** Previous and Next Change, wrapping around. */
export function stepChange(by: 1 | -1): void {
  const all = openChanges(session.deck).map((c) => c.id);
  if (!all.length) return;
  const i = all.indexOf(get().selectedChange ?? '');
  selectChange(all[i < 0 ? (by > 0 ? 0 : all.length - 1) : (i + by + all.length) % all.length]!);
}

/** The change set that Keep, Revert and Compare act on: the selected one, else the only one. */
export function currentChange(deck: Deck, selected: string | null): ChangeSet | undefined {
  const all = openChanges(deck);
  return all.find((c) => c.id === selected) ?? (all.length === 1 ? all[0] : undefined);
}
