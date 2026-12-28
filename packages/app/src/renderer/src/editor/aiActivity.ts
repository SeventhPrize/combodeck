/**
 * What the AI assistant is doing, shown on the right panel's tabs in one AI color (decision 0050):
 * the Terminal tab is tinted while the assistant is working, the Comments tab is tinted while AI
 * items (replies, comments, change cards) have landed unseen, and both pulse when the assistant
 * finishes. Each AI item that lands also shows a short notice at the top of the slide, naming the
 * slide.
 *
 * "Working" is read from the terminal: output that keeps coming for a moment (a spinner, a stream
 * of text) and is not the echo of what was just typed or pasted. Two seconds of quiet is finished.
 */
import { deckComments, type Deck } from '@combodeck/core';
import { create } from 'zustand';
import { closeWarning, openPanel, useReview, warn } from './review.ts';
import { useEditor } from './store.ts';

export interface ActivityState {
  /** The AI assistant is working (its terminal output keeps coming). */
  busy: boolean;
  /** AI items that landed while the Comments tab was not shown. */
  unseen: number;
  /** Bumped to replay each tab's pulse. */
  pulse: { terminal: number; comments: number };
}

export const useActivity = create<ActivityState>(() => ({ busy: false, unseen: 0, pulse: { terminal: 0, comments: 0 } }));
const set = useActivity.setState;
const get = useActivity.getState;

const pulse = (tab: 'terminal' | 'comments') => set({ pulse: { ...get().pulse, [tab]: get().pulse[tab] + 1 } });

// --- working or quiet ---------------------------------------------------------------------------

/** Output this soon after input is its echo. */
const ECHO_MS = 400;
/** Output must keep coming this long to count as working. */
const SUSTAINED_MS = 700;
/** This long without output is finished. */
const QUIET_MS = 2000;

let lastInput = 0;
let burstStart: number | null = null;
let quietTimer: ReturnType<typeof setTimeout> | undefined;

/** Something was typed or pasted into the terminal: its echo is not the assistant working. */
export function noteInput(): void {
  lastInput = Date.now();
}

/** The terminal printed something. */
export function noteOutput(): void {
  const now = Date.now();
  if (now - lastInput < ECHO_MS) return;
  burstStart ??= now;
  if (!get().busy && now - burstStart >= SUSTAINED_MS) set({ busy: true });
  clearTimeout(quietTimer);
  quietTimer = setTimeout(finished, QUIET_MS);
}

function finished(): void {
  burstStart = null;
  if (!get().busy) return;
  set({ busy: false });
  pulse('terminal');
  if (get().unseen > 0) pulse('comments');
}

/** The assistant exited: no longer working, and nothing to announce. */
export function stopActivity(): void {
  clearTimeout(quietTimer);
  burstStart = null;
  set({ busy: false });
}

// --- AI items landing ---------------------------------------------------------------------------

type Kind = 'reply' | 'comment' | 'change' | 'edit';
interface Landed {
  kind: Kind;
  /** 1-based slide numbers. */
  slides: number[];
}

/** Ids of the AI items already in the deck, so only new ones are announced. */
const seen = new Set<string>();

function aiItems(deck: Deck): { id: string; kind: Kind; slide?: string }[] {
  const out: { id: string; kind: Kind; slide?: string }[] = [];
  for (const { slide, comment } of deckComments(deck)) {
    if (comment.author === 'agent') out.push({ id: comment.id, kind: 'comment', slide: slide.id });
    for (const r of comment.replies ?? []) if (r.author === 'agent') out.push({ id: r.id, kind: 'reply', slide: slide.id });
  }
  for (const c of deck.changes ?? []) {
    if (c.author !== 'agent') continue;
    const first = c.slides.map((s) => s.id).find((id) => deck.slides.some((x) => x.id === id));
    out.push({ id: c.id, kind: 'change', ...(first ? { slide: first } : {}) });
  }
  return out;
}

const slideNumber = (deck: Deck, id: string | undefined): number | undefined => {
  const i = id ? deck.slides.findIndex((s) => s.id === id) : -1;
  return i >= 0 ? i + 1 : undefined;
};

function remember(deck: Deck): void {
  for (const item of aiItems(deck)) seen.add(item.id);
}

let queue: Landed[] = [];
let flushTimer: ReturnType<typeof setTimeout> | undefined;

function land(item: Landed): void {
  queue.push(item);
  clearTimeout(flushTimer);
  // Items that arrive together (a reply and its card) make one notice.
  flushTimer = setTimeout(flush, 600);
}

/** The AI assistant edited these slides directly (AI Edits: Directly). */
export function aiEdited(slideIds: readonly string[]): void {
  const deck = useEditor.getState().deck;
  land({ kind: 'edit', slides: [...new Set(slideIds)].map((id) => slideNumber(deck, id)).filter((n): n is number => n !== undefined) });
}

const VERBS: Record<Kind, string> = { reply: 'replied', comment: 'commented', change: 'made a change', edit: 'edited' };

function slideList(numbers: number[]): string {
  const n = [...new Set(numbers)].sort((a, b) => a - b);
  if (!n.length) return '';
  if (n.length === 1) return `slide ${n[0]}`;
  return `slides ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** The notice: "AI assistant replied on slide 7. Open the Comments tab for details." */
export function noticeText(items: readonly Landed[]): string {
  const kinds = (['reply', 'comment', 'change', 'edit'] as const).filter((k) => items.some((i) => i.kind === k));
  const where = slideList(items.flatMap((i) => i.slides));
  const onlyEdits = kinds.length === 1 && kinds[0] === 'edit';
  if (onlyEdits) return where ? `AI assistant edited ${where}. Press Ctrl+Z to undo.` : 'AI assistant edited the deck. Press Ctrl+Z to undo.';
  const verbs = kinds.map((k) => VERBS[k]);
  const did = verbs.length > 1 ? `${verbs.slice(0, -1).join(', ')} and ${verbs[verbs.length - 1]}` : verbs[0]!;
  return `AI assistant ${did}${where ? ` on ${where}` : ''}. Open the Comments tab for details.`;
}

function flush(): void {
  const items = queue;
  queue = [];
  if (!items.length) return;
  const onlyEdits = items.every((i) => i.kind === 'edit');
  const showing = useReview.getState().panelTab === 'comments';
  if (!onlyEdits) {
    if (!showing) set({ unseen: get().unseen + items.filter((i) => i.kind !== 'edit').length });
    pulse('comments');
  }
  warn(noticeText(items), { tone: 'ai', seconds: 10, ...(onlyEdits || showing ? {} : { action: { label: 'Open', title: 'Open the Comments tab', run: () => openPanel('comments') } }) });
}

// Follow the deck: a new deck starts with its AI items seen; new ones after that are announced.
useEditor.subscribe((s, prev) => {
  if (s.dir !== prev.dir || s.file !== prev.file) {
    seen.clear();
    remember(s.deck);
    queue = [];
    set({ unseen: 0 });
    return;
  }
  if (s.deck === prev.deck) return;
  for (const item of aiItems(s.deck)) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const n = slideNumber(s.deck, item.slide);
    land({ kind: item.kind, slides: n === undefined ? [] : [n] });
  }
});
remember(useEditor.getState().deck);

// Showing the Comments tab is seeing what landed: the notice has done its job too.
useReview.subscribe((s, prev) => {
  if (s.panelTab !== 'comments' || prev.panelTab === 'comments') return;
  if (get().unseen) set({ unseen: 0 });
  if (s.warning && s.warningTone === 'ai') closeWarning();
});
