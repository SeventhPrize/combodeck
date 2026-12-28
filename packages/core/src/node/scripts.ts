/**
 * Running live scripts (decision 0025) on Node: the command runs in a shell, in its folder, with the
 * box size in its environment; it is stopped after its timeout. Callers decide whether a deck may
 * run its scripts at all (the CLI's `--run-scripts`, the app's trusted decks).
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { liveScriptRun } from '../liveScript.ts';
import { deckHome, resolveLiveSource } from './index.ts';
import { walkObjects, type Deck, type ImageObject, type LiveScript } from '../schema.ts';

export interface ScriptResult {
  ok: boolean;
  /** Exit code, or null when stopped. */
  code: number | null;
  /** The end of what the command printed to stderr (and stdout, when it failed). */
  output: string;
  ms: number;
}

const TAIL = 2000;

/** Run one picture's script; resolves when the command ends (never rejects). */
export function runLiveScript(dir: string, slide: string, o: ImageObject & { live: { script: LiveScript } }): Promise<ScriptResult> {
  const deckDir = resolve(dir);
  const output = resolveLiveSource(dir, o.live.path);
  const run = liveScriptRun(o, slide, deckDir, output, resolve, deckHome(dir));
  const started = Date.now();
  return new Promise((done) => {
    let out = '';
    const keep = (d: Buffer) => {
      out = (out + d.toString()).slice(-TAIL);
    };
    let child: ReturnType<typeof spawn>;
    try {
      // Its own process group on POSIX, so a timeout stops what the shell started too.
      child = spawn(run.command, { cwd: run.cwd, env: { ...process.env, ...run.env }, shell: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    } catch (e) {
      done({ ok: false, code: null, output: e instanceof Error ? e.message : String(e), ms: 0 });
      return;
    }
    let finished = false;
    const finish = (r: Omit<ScriptResult, 'ms'>) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      done({ ...r, ms: Date.now() - started });
    };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    let stopped = false;
    const timer = setTimeout(() => {
      stopped = true;
      out += `\nstopped after ${run.timeoutMs / 1000} s`;
      killTree(child);
    }, run.timeoutMs);
    child.on('error', (e) => finish({ ok: false, code: null, output: `${out}\n${e.message}`.trim() }));
    child.on('close', (code) => finish({ ok: code === 0 && !stopped, code: stopped ? null : code, output: out.trim() }));
    // Something the command started may keep its output open after it ends: do not wait for it.
    child.on('exit', (code) => setTimeout(() => finish({ ok: code === 0 && !stopped, code: stopped ? null : code, output: out.trim() }), 500));
  });
}

/** Stop a command and everything it started. */
function killTree(child: ReturnType<typeof spawn>): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill();
  }
}

/** Every live picture with a script that is not frozen, with its slide. */
export function liveScripts(deck: Deck): { slide: string; object: ImageObject & { live: { script: LiveScript } } }[] {
  const out: { slide: string; object: ImageObject & { live: { script: LiveScript } } }[] = [];
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type === 'image' && o.live?.script && !o.live.frozen) out.push({ slide: slide.id, object: o as ImageObject & { live: { script: LiveScript } } });
    }
  }
  return out;
}
