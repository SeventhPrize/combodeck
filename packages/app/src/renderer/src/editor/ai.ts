/**
 * AI features (decision 0050 §4–§8): off for every deck until the user turns them on for it, after
 * a disclosure. The choice is remembered in ComboDeck's settings (localStorage), keyed by the deck's
 * path, never in the deck file. While they are on, the local API runs, the Terminal tab shows the
 * AI assistant's session, and Ask AI pastes a short prompt there that names a comment.
 *
 * Each Ask opens an AI change set: the deck as it was, and a snapshot of the files in its folder.
 * The assistant closes it with `finish_change` (MCP); otherwise the next Ask closes it.
 */
import { commentArea, deckComments, diffDecks, findComment, newId, promptLine as oneLine, type ChangeSet, type Deck } from '@combodeck/core';
import { create } from 'zustand';
import { notify, session, useEditor } from './store.ts';
import { onChangeClosed, onRestoreFiles, openPanel, recordChange, useReview, warn, type AskKind } from './review.ts';
import { noteInput, stopActivity, useActivity } from './aiActivity.ts';
import { practiceCopyOpen } from './help.ts';

export type Preset = 'claude' | 'codex' | 'gemini' | 'custom';
/** Setting "Slide pictures for the AI assistant" (§6). */
export type PictureSetting = 'full' | 'crop' | 'both';

export const PRESET_NAMES: Record<Preset, string> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  gemini: 'Gemini CLI',
  custom: 'Custom command',
};

export const PICTURE_NAMES: Record<PictureSetting, string> = {
  full: 'Full slide with outline',
  crop: 'Cropped only',
  both: 'Both up front',
};

/** How AI assistants change the deck (decision 0050): as change cards, directly, or not at all. */
export type AiEdits = 'cards' | 'direct' | 'suggest';

export const EDIT_NAMES: Record<AiEdits, string> = {
  cards: 'As Change Cards',
  direct: 'Directly',
  suggest: 'Suggest Only',
};

/** The mode as the AI Edits button shows it: "AI Edits: Change Cards". */
export const EDIT_SHORT: Record<AiEdits, string> = {
  cards: 'Change Cards',
  direct: 'Directly',
  suggest: 'Suggest Only',
};

export const EDIT_HELP: Record<AiEdits, string> = {
  cards: "AI assistant's edits are gathered into a change card under Comments that you can keep or revert.",
  direct: "AI assistant's edits apply immediately.",
  suggest: 'AI assistants reply in Comments without editing the slides.',
};

interface AiPrefs {
  /** Decks (by path) with AI features on. */
  decks: string[];
  preset: Preset;
  custom: string;
  autoSubmit: boolean;
  /** The one-time Auto-submit warning has been confirmed. */
  autoSubmitConfirmed: boolean;
  pictures: PictureSetting;
  /** History: closed changes and file snapshots are kept beside the deck (§8). */
  history: boolean;
  edits: AiEdits;
}

export type TerminalStatus = 'idle' | 'starting' | 'running' | 'exited' | 'error';

export interface AiState extends AiPrefs {
  /** AI features are on for the open deck. */
  on: boolean;
  /** The Turn On dialog is open. */
  consent: boolean;
  /** The Auto-submit dialog is open (the first time Auto-submit is turned on). */
  autoSubmitAsk: boolean;
  terminal: { status: TerminalStatus; message?: string };
  /**
   * An AI assistant's open change set: the deck before it began, the comment it answers (an Ask),
   * and the file snapshot taken then.
   */
  pending: { before: Deck; comment?: string; snapshot: string | null } | null;
}

const KEY = 'combodeck.ai';

const DEFAULTS: AiPrefs = { decks: [], preset: 'claude', custom: '', autoSubmit: false, autoSubmitConfirmed: false, pictures: 'full', history: true, edits: 'cards' };

function readPrefs(): AiPrefs {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Partial<AiPrefs>;
    return {
      decks: Array.isArray(saved.decks) ? saved.decks.filter((d): d is string => typeof d === 'string') : [],
      preset: saved.preset && saved.preset in PRESET_NAMES ? saved.preset : DEFAULTS.preset,
      custom: typeof saved.custom === 'string' ? saved.custom : '',
      autoSubmit: saved.autoSubmit === true,
      autoSubmitConfirmed: saved.autoSubmitConfirmed === true,
      pictures: saved.pictures && saved.pictures in PICTURE_NAMES ? saved.pictures : DEFAULTS.pictures,
      history: saved.history !== false,
      edits: saved.edits && saved.edits in EDIT_NAMES ? saved.edits : DEFAULTS.edits,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export const useAi = create<AiState>(() => ({ ...readPrefs(), on: false, consent: false, autoSubmitAsk: false, terminal: { status: 'idle' }, pending: null }));
const set = useAi.setState;
const get = useAi.getState;

useAi.subscribe((s, prev) => {
  if (s.decks === prev.decks && s.preset === prev.preset && s.custom === prev.custom && s.autoSubmit === prev.autoSubmit && s.autoSubmitConfirmed === prev.autoSubmitConfirmed && s.pictures === prev.pictures && s.history === prev.history && s.edits === prev.edits) return;
  const { decks, preset, custom, autoSubmit, autoSubmitConfirmed, pictures, history, edits } = s;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ decks, preset, custom, autoSubmit, autoSubmitConfirmed, pictures, history, edits }));
  } catch {
    // Not remembered; the settings still apply to this session.
  }
});

/** The deck's key in the settings: its `.cdh` file or its folder; null for a deck never saved. */
const deckKey = (s = useEditor.getState()): string | null => s.file ?? s.dir;

/** Same path, ignoring trailing separators and (outside Linux) case. */
const norm = (p: string): string => {
  const r = p.replace(/[\\/]+$/, '');
  return window.combodeck.platform === 'linux' ? r : r.toLowerCase();
};

function isOnFor(key: string | null, decks: readonly string[]): boolean {
  return key !== null && decks.some((d) => norm(d) === norm(key));
}

/** Follow the open deck: AI features are on if the user turned them on for it. */
function sync(): void {
  const on = isOnFor(deckKey(), get().decks);
  if (on === get().on) return;
  set({ on, ...(on ? {} : { pending: null }) });
  void window.combodeck.ai.setEnabled(on);
  if (!on) {
    void window.combodeck.ai.stop();
    if (useReview.getState().panelTab === 'terminal') useReview.setState({ panelTab: 'comments' });
  }
}
useEditor.subscribe((s, prev) => {
  if (s.file !== prev.file || s.dir !== prev.dir) sync();
});

/** Turn On AI Features: opens the disclosure; a deck never saved must be saved first. */
export function requestTurnOn(): void {
  // A practice copy of example slides lives in a temporary folder that goes with its window (decision 0054).
  if (practiceCopyOpen()) {
    warn('This deck is a practice copy, which is deleted when its window closes. Save it with File › Save As first, then turn on AI features.');
    return;
  }
  if (!deckKey()) {
    warn('Save the deck first. AI features can be turned on only for a saved deck, because the AI assistant works in the deck\'s folder.');
    return;
  }
  set({ consent: true });
}

/** The disclosure's Turn On. */
export function turnOn(): void {
  const key = deckKey();
  set({ consent: false });
  if (!key) return;
  set({ decks: [...get().decks.filter((d) => norm(d) !== norm(key)), key] });
  sync();
  notify('AI features are on for this deck.');
}

export function turnOff(): void {
  const key = deckKey();
  if (!key) return;
  set({ decks: get().decks.filter((d) => norm(d) !== norm(key)) });
  sync();
  notify('AI features are off for this deck. The AI assistant was stopped.');
}

/** How AI assistants change the deck now: with AI features off (the API started for scripts), directly. */
export const editMode = (): AiEdits => (get().on ? get().edits : 'direct');

export function setEdits(edits: AiEdits): void {
  set({ edits });
  notify(`AI assistants now change the deck ${EDIT_NAMES[edits].toLowerCase()}. ${EDIT_HELP[edits]}`);
}

/**
 * Open a change set for an AI assistant, if none is open: the deck as it is now and, with History
 * on, a snapshot of the folder's files. Called by Ask AI, by `begin_change`, and at an assistant's
 * first edit (too late for a file snapshot then, but the deck edits are caught).
 */
export async function beginAiChange(comment?: string, files = true): Promise<void> {
  if (get().pending) return;
  set({ pending: { before: session.deck, ...(comment ? { comment } : {}), snapshot: null } });
  if (!files || !historyActive()) return;
  try {
    const snapshot = await window.combodeck.history.snapshot();
    const p = get().pending;
    if (p) set({ pending: { ...p, snapshot } });
  } catch (e) {
    warn(`The files could not be saved to the history: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export const AUTO_SUBMIT_WARNING =
  'Auto-submit presses Enter in the Terminal tab. If your AI assistant is showing a question or permission request in the Terminal tab at that moment, the Enter may answer it by accident. Auto-submit never sends the first prompt after the AI assistant starts, since a newly started assistant may be asking a question. Use with caution.';

/** Auto-submit Prompts; the first time it is turned on, a dialog asks for confirmation. */
export function setAutoSubmit(on: boolean): void {
  if (on && !get().autoSubmitConfirmed) {
    set({ autoSubmitAsk: true });
    return;
  }
  set({ autoSubmit: on });
}

/** The Auto-submit dialog's Turn On. */
export function confirmAutoSubmit(): void {
  set({ autoSubmitAsk: false, autoSubmitConfirmed: true, autoSubmit: true });
}

// --- the terminal session ----------------------------------------------------------------------

/** The terminal's size, kept by the Terminal tab so a session starts at the size it is shown. */
let size = { cols: 100, rows: 30 };
export function setTerminalSize(cols: number, rows: number): void {
  size = { cols, rows };
  void window.combodeck.ai.resize(cols, rows);
}

/** Writes to the terminal's screen (not to the assistant), set by the Terminal tab. */
let echo: (text: string) => void = () => {};
export function onTerminalEcho(write: (text: string) => void): void {
  echo = write;
}

/** Start the AI assistant if it is not running. True once it runs. */
export async function startAssistant(): Promise<boolean> {
  if (!get().on) return false;
  if (get().terminal.status === 'running' && (await window.combodeck.ai.running())) return true;
  const cwd = await window.combodeck.ai.folder();
  if (!cwd) return false;
  set({ terminal: { status: 'starting' } });
  const { preset, custom } = get();
  const r = await window.combodeck.ai.start({ preset, custom, cwd, ...size });
  if (!r.ok) {
    set({ terminal: { status: 'error', message: r.error ?? 'No AI assistant found.' } });
    return false;
  }
  set({ terminal: { status: 'running' } });
  if (r.note) echo(`\x1b[2m${r.note}\x1b[0m\r\n`);
  return true;
}

export function stopAssistant(): void {
  void window.combodeck.ai.stop();
  set({ terminal: { status: 'idle' } });
}

let listening = false;
/** Follow the session's end (called once at startup). */
export function listenForAssistant(): void {
  if (listening) return;
  listening = true;
  window.combodeck.ai.onExit(() => {
    stopActivity();
    void closeDirect();
    set({ terminal: { status: 'exited' } });
  });
}

// --- Ask AI ------------------------------------------------------------------------------------

const PICTURE_HINTS: Record<PictureSetting, (target: string) => string> = {
  full: (t) => `Look at the slide with get_slide (outline: "${t}"); ask for a crop (region: "${t}") only if you need detail.`,
  crop: (t) => `Look at the area with get_slide (region: "${t}").`,
  both: (t) => `Look at the slide with get_slide twice: once with outline: "${t}" and once with region: "${t}".`,
};

/** One line, so pasting it never sends part of it. */
/**
 * Text from a comment (perhaps from someone else's deck) as one line for the terminal: control
 * characters become spaces, so a carriage return or an escape sequence can never act as a key press.
 */

/** The prompt pasted into the terminal (decision 0050 §6): small, naming what the assistant can fetch. */
/** The end of an Ask AI prompt: what the assistant may change, in the user's chosen mode. */
const EDIT_PROMPTS: Record<AiEdits, string> = {
  cards: 'Change the deck or its files only if the question asks for a change, then call finish_change with a short summary.',
  direct: 'Change the deck or its files only if the question asks for a change.',
  suggest: 'Do not change the deck or its files: the user wants suggestions only, so describe any change in your reply.',
};

export function askPrompt(deck: Deck, commentId: string, kind: AskKind, pictures: PictureSetting, edits: AiEdits = 'cards'): string | null {
  const found = findComment(deck, commentId);
  if (!found) return null;
  const { slide, comment } = found;
  const n = deck.slides.indexOf(slide) + 1;
  const question = oneLine(kind === 'comment' ? (comment.replies?.at(-1)?.text ?? comment.text) : comment.text);
  const area = commentArea(slide, comment);
  let about = '';
  if (comment.objects?.length) about = `, about object${comment.objects.length > 1 ? 's' : ''} ${comment.objects.join(', ')}`;
  else if (comment.rect) about = ', about a rectangle on the slide';
  else if (comment.at) about = ', about a point on the slide';
  const where = `ComboDeck comment ${comment.id} on slide ${n} (id ${slide.id})${about}`;
  const look = area ? PICTURE_HINTS[pictures](comment.id) : 'Look at the slide with get_slide.';
  const thread = kind === 'comment' ? `Read the thread with get_comment first. ` : '';
  return `${where}: ${question} -- ${thread}${look} Answer with reply_to_comment on comment ${comment.id}. ${EDIT_PROMPTS[edits]}`;
}

/**
 * Close the AI assistant's open change set: what changed in the deck and in its folder since the
 * Ask becomes a change waiting for review, its title the assistant's summary. Returns the change's
 * id, or null when nothing changed.
 */
export async function finishAiChange(summary: string | null): Promise<{ change: string | null; files: string[] }> {
  const pending = get().pending;
  if (!pending) return { change: null, files: [] };
  set({ pending: null });
  const files = pending.snapshot ? await window.combodeck.history.changedSince(pending.snapshot).catch(() => []) : [];
  const title = summary?.trim() ? oneLine(summary).slice(0, 500) : 'AI changes (no summary given)';
  const id = recordChange(pending.before, { author: 'agent', title, comment: pending.comment, files });
  if (id) useReview.setState({ selectedChange: id });
  if (pending.snapshot) collectHistory();
  return { change: id, files: files.map((f) => f.path) };
}

/** Whether History is kept: closed changes, and file snapshots around AI assistants' turns. */
export const historyActive = (): boolean => get().history;

/**
 * Ask AI (§6) about a posted comment: open the AI change set, start the assistant if needed, wait
 * for it to be ready and paste the prompt (and Enter, with Auto-submit on).
 */
export async function sendAsk(commentId: string, kind: AskKind): Promise<void> {
  if (!get().on) return;
  const prompt = askPrompt(session.deck, commentId, kind, get().pictures, editMode());
  if (!prompt) return;
  if (get().pending) await finishAiChange(null);
  if (editMode() === 'cards') await beginAiChange(commentId);
  openPanel('terminal');
  const wasRunning = get().terminal.status === 'running' && (await window.combodeck.ai.running());
  if (!(await startAssistant())) {
    set({ pending: null });
    warn(get().terminal.message ?? 'No AI assistant found.');
    return;
  }
  // A new session may show a welcome or a question (trust this folder?): wait until it is quiet.
  await window.combodeck.ai.waitQuiet(wasRunning ? 300 : 1500, wasRunning ? 5000 : 30_000);
  noteInput();
  await window.combodeck.ai.write(prompt);
  if (!wasRunning) {
    // Never press Enter for the user in a session that has just started: it may be asking something.
    // With Auto-submit on, say so where it is seen, since the user expects the prompt to go.
    if (get().autoSubmit) {
      warn('AI assistant has just started, so Auto-submit skipped this prompt. Check the Terminal tab, then press Enter.', {
        tone: 'ai',
        action: { label: 'Open', title: 'Open the Terminal tab', run: () => openPanel('terminal') },
      });
    } else notify('The AI assistant has just started. Check the Terminal tab, then press Enter to send the prompt.');
    return;
  }
  if (get().autoSubmit) {
    await new Promise((r) => setTimeout(r, 150));
    noteInput();
    await window.combodeck.ai.write('\r');
    notify('The prompt was sent to the AI assistant. To check prompts before they are sent, turn off Auto-submit Prompts.');
  } else notify('Press Enter in the Terminal tab to send the prompt to the AI assistant. To send prompts automatically, turn on Auto-submit Prompts.');
}

/** Reply (in an AI change's card): a follow-up question in the comment's thread, asked like Ask AI about Comment. */
export function commentForChange(change: ChangeSet): string | undefined {
  if (!change.comment) return undefined;
  for (const { comment } of deckComments(session.deck)) if (comment.id === change.comment) return comment.id;
  return undefined;
}

// --- history hooks ---------------------------------------------------------------------------

/** Let the History store drop what no change needs, keeping the files of the cards still in the deck. */
export function collectHistory(): void {
  const keep = (session.deck.changes ?? []).flatMap((c) => (c.files ?? []).flatMap((f) => [f.before, f.after].filter((h): h is string => h !== null)));
  void window.combodeck.history.collect(keep).catch(() => undefined);
}

onChangeClosed((change, how) => {
  if (historyActive())
    void window.combodeck.history
      .archive(change, how)
      .then(collectHistory)
      .catch(() => undefined);
});
// --- direct edits in History ------------------------------------------------------------------

/** Edits made directly (no change card) since the last History entry: the deck before the first. */
let direct: { before: Deck; timer: ReturnType<typeof setTimeout> | null } | null = null;
/** A burst of direct edits ends once no edit has come for this long and the assistant is quiet. */
const DIRECT_QUIET_MS = 5000;

/**
 * An AI assistant edited the deck directly (AI Edits: Directly). With History on, its edits gather
 * into one History entry, written once it has stopped for a while, so a turn of many commands makes
 * one entry rather than one per command.
 */
export function noteDirectEdit(before: Deck): void {
  if (!historyActive()) return;
  direct ??= { before, timer: null };
  scheduleDirect();
}

function scheduleDirect(): void {
  if (!direct) return;
  if (direct.timer) clearTimeout(direct.timer);
  direct.timer = setTimeout(() => {
    if (useActivity.getState().busy) scheduleDirect();
    else void closeDirect();
  }, DIRECT_QUIET_MS);
}

/** Write the gathered direct edits to History now (nothing when they were all undone). */
export async function closeDirect(): Promise<void> {
  const d = direct;
  direct = null;
  if (!d) return;
  if (d.timer) clearTimeout(d.timer);
  const content = diffDecks(d.before, session.deck);
  if (!content) return;
  const change: ChangeSet = { id: newId('change'), created: new Date().toISOString(), author: 'agent', title: 'Edits the AI assistant made directly', ...content };
  await window.combodeck.history
    .archive(change, 'applied')
    .then(collectHistory)
    .catch(() => undefined);
}

onRestoreFiles((change) => (change.files?.length ? window.combodeck.history.restore(change.files) : Promise.resolve([])));
