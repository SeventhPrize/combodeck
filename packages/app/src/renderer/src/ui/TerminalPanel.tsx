/**
 * The Terminal tab (decision 0050 §5): shows the AI assistant's session, which runs in the main
 * process. The terminal is made once and moved into the tab each time it is shown, so switching
 * tabs never interrupts the session or loses what it printed.
 */
import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef, type ReactElement } from 'react';
import { onTerminalEcho, PRESET_NAMES, setTerminalSize, startAssistant, stopAssistant, useAi } from '../editor/ai.ts';
import { noteInput, noteOutput } from '../editor/aiActivity.ts';

let term: Terminal | null = null;
let fit: FitAddon | null = null;
let host: HTMLDivElement | null = null;
/** What the session printed before the terminal was first shown. */
let early: string[] = [];

function write(data: string): void {
  if (term) term.write(data);
  else early.push(data);
}

let subscribed = false;
/** Follow the session's output (called once, early, so nothing is missed). */
export function listenForTerminal(): void {
  if (subscribed) return;
  subscribed = true;
  window.combodeck.ai.onData((data) => {
    noteOutput();
    write(data);
  });
  onTerminalEcho(write);
}

/**
 * The terminal program, loaded the first time the Terminal tab shows (v1 review): most decks never
 * show it, and it is a large part of the app's script.
 */
let loading: Promise<void> | null = null;

function ensureTerminal(container: HTMLElement): Promise<void> {
  if (!host) {
    host = document.createElement('div');
    host.className = 'terminal-host';
  }
  container.appendChild(host);
  loading ??= Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]).then(([x, f]) => makeTerminal(x.Terminal, f.FitAddon));
  return loading;
}

function makeTerminal(Term: typeof Terminal, Fit: typeof FitAddon): void {
  if (term || !host) return;
  term = new Term({
    fontFamily: "'Source Code Pro', Consolas, 'DejaVu Sans Mono', monospace",
    fontSize: 13,
    cursorBlink: true,
    scrollback: 5000,
    theme: { background: '#1e1e1e', foreground: '#e6e6e6' },
  });
  fit = new Fit();
  term.loadAddon(fit);
  term.open(host);
  // Ctrl+C copies when text is selected (and interrupts otherwise); Ctrl+Shift+C and Ctrl+Shift+V copy and paste.
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (ctrl && key === 'c' && (e.shiftKey || term?.hasSelection())) {
      const text = term?.getSelection() ?? '';
      if (text) void window.combodeck.clipboard.writeText(text);
      return false;
    }
    if (ctrl && e.shiftKey && key === 'v') {
      void navigator.clipboard.readText().then((text) => term?.paste(text));
      return false;
    }
    return true;
  });
  term.onData((data) => {
    noteInput();
    void window.combodeck.ai.write(data);
  });
  for (const d of early) term.write(d);
  early = [];
}

function refit(): void {
  if (!term || !fit || !host?.isConnected || host.clientWidth === 0) return;
  try {
    fit.fit();
    setTerminalSize(term.cols, term.rows);
  } catch {
    // Not laid out yet.
  }
}

export function TerminalPanel(): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const status = useAi((s) => s.terminal);
  const preset = useAi((s) => s.preset);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    void ensureTerminal(el).then(() => {
      refit();
      term?.focus();
    });
    const ro = new ResizeObserver(() => refit());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const name = PRESET_NAMES[preset];
  return (
    <div className="terminal-pane" data-testid="terminal-pane">
      <div className="terminal-bar" role="status">
        {status.status === 'running' && (
          <>
            <span>{name} is running in the deck's folder.</span>
            <button type="button" onClick={stopAssistant}>
              Stop
            </button>
          </>
        )}
        {status.status === 'starting' && <span>Starting {name}.</span>}
        {(status.status === 'idle' || status.status === 'exited' || status.status === 'error') && (
          <>
            <span className={status.status === 'error' ? 'terminal-error' : ''}>
              {status.status === 'error' ? status.message : status.status === 'exited' ? `${name} has exited.` : `${name} is not running.`}
            </span>
            <button type="button" onClick={() => void startAssistant().then(() => term?.focus())}>
              {status.status === 'idle' ? 'Start' : 'Start Again'}
            </button>
          </>
        )}
      </div>
      <div className="terminal-box" ref={box} />
    </div>
  );
}
