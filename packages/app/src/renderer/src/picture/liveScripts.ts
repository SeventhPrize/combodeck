/**
 * Live scripts in the editor (decision 0025). Run script runs a live picture's command at once.
 * In a deck the user allowed to run its scripts, a script also runs again by itself when its box
 * is resized or its command changes (so the figure is made at the size it is shown), and when one
 * of its input files changes. The picture itself updates through the live-picture watcher.
 */
import { liveScriptKey, walkObjects, type Deck, type ImageObject, type LiveScript } from '@combodeck/core';
import { create } from 'zustand';
import { session } from '../editor/store.ts';

export interface LiveScriptState {
  status: 'running' | 'ok' | 'failed';
  output?: string;
  ms?: number;
}

export const useLiveScripts = create<{ trusted: boolean; runs: Record<string, LiveScriptState> }>(() => ({ trusted: false, runs: {} }));

const bridge = () => window.combodeck.script;
const setRun = (id: string, s: LiveScriptState) => useLiveScripts.setState((st) => ({ runs: { ...st.runs, [id]: s } }));

type ScriptPicture = ImageObject & { live: { script: LiveScript } };

function find(id: string): { slide: string; object: ScriptPicture } | null {
  for (const slide of session.deck.slides) {
    for (const o of walkObjects(slide.objects)) if (o.id === id && o.type === 'image' && o.live?.script) return { slide: slide.id, object: o as ScriptPicture };
  }
  return null;
}

/** Run picture `id`'s script now; resolves when it ends. */
export async function runScript(id: string): Promise<LiveScriptState | null> {
  const found = find(id);
  if (!found) return null;
  setRun(id, { status: 'running' });
  try {
    const r = await bridge().run(found.slide, found.object);
    const state: LiveScriptState = { status: r.ok ? 'ok' : 'failed', output: r.output, ms: r.ms };
    setRun(id, state);
    if (r.ok) void window.combodeck.picture.refresh(id);
    return state;
  } catch (e) {
    const state: LiveScriptState = { status: 'failed', output: e instanceof Error ? e.message : String(e) };
    setRun(id, state);
    return state;
  }
}

/** Let the open deck run its scripts by themselves, or stop it. */
export async function trustDeck(dir: string, on: boolean): Promise<void> {
  useLiveScripts.setState({ trusted: on });
  await bridge().trust(dir, on);
  syncLiveScripts(session.deck, dir);
}

let currentDir: string | null = null;
/** What each script picture's figure was made for (command, folder, size), when last seen. */
const keys = new Map<string, string>();
const inputs = new Map<string, string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let listening = false;

function schedule(id: string): void {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => void runScript(id), 800));
}

/** Follow the deck's script pictures: in an allowed deck, run a script again when its figure is out of date. */
export function syncLiveScripts(deck: Deck, dir: string | null): void {
  if (!listening) {
    listening = true;
    bridge().onChanged((id) => {
      if (useLiveScripts.getState().trusted) schedule(id);
    });
  }
  if (dir !== currentDir) {
    currentDir = dir;
    keys.clear();
    for (const id of inputs.keys()) void bridge().unwatch(id);
    inputs.clear();
    useLiveScripts.setState({ trusted: false, runs: {} });
    if (dir) {
      void bridge()
        .trusted(dir)
        .then((trusted) => {
          if (currentDir !== dir) return;
          useLiveScripts.setState({ trusted });
          if (trusted) syncLiveScripts(session.deck, dir);
        });
    }
  }
  const trusted = useLiveScripts.getState().trusted;
  const seen = new Set<string>();
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'image' || !o.live?.script || o.live.frozen) continue;
      seen.add(o.id);
      const key = liveScriptKey(o)!;
      const before = keys.get(o.id);
      keys.set(o.id, key);
      // A new script (or one first seen when the deck opens) runs only when asked; a change runs it again.
      if (trusted && before !== undefined && before !== key) schedule(o.id);
      const wanted = trusted ? JSON.stringify(o.live.script.inputs ?? []) : '[]';
      if ((inputs.get(o.id) ?? '[]') !== wanted) {
        inputs.set(o.id, wanted);
        void bridge().watch(o.id, JSON.parse(wanted) as string[]);
      }
    }
  }
  for (const id of [...keys.keys()]) {
    if (seen.has(id)) continue;
    keys.delete(id);
    clearTimeout(timers.get(id));
    if (inputs.delete(id)) void bridge().unwatch(id);
  }
}
