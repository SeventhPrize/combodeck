/**
 * The AI assistant's terminal session (decision 0050 §5): the user's own assistant (Claude Code,
 * Codex CLI, Gemini CLI or a custom command) runs in a pseudo-terminal that the renderer's Terminal
 * tab shows. One session per window; it ends when the window closes.
 *
 * ComboDeck never installs, signs in or looks for credentials: if the command is not found the
 * answer names the command it looked for and nothing more (no install link); a sign-in the assistant needs is its own
 * business, shown in the terminal. The assistant reaches the deck through ComboDeck's MCP server,
 * which it starts itself; the server finds this window through `COMBODECK_AI_PORT` and
 * `COMBODECK_AI_TOKEN` in its environment, so no discovery file is needed.
 *
 * The assistant is started directly, not through a shell, so the session ends with it: a prompt
 * pasted later can never land in a shell and run as a command.
 */
import { app, ipcMain, type WebContents } from 'electron';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import type { IPty } from 'node-pty';

export type Preset = 'claude' | 'codex' | 'gemini' | 'custom';

export interface StartOptions {
  preset: Preset;
  /** The custom command line; `{mcpConfig}` stands for the MCP configuration file's path. */
  custom: string;
  /** Ignored (v1 review): main works out the folder itself, from the deck it has open. */
  cwd?: string;
  cols: number;
  rows: number;
}

export interface StartResult {
  ok: boolean;
  /** False when a session was already running. */
  started?: boolean;
  error?: string;
  /** Said once in the terminal, e.g. that this assistant is started without the ComboDeck connection. */
  note?: string;
}

/** How to reach the local API, from the window's main process. */
export interface AiHost {
  owner(): WebContents | undefined;
  api(): { port: number; token: string } | null;
  /** The assistant's working folder: the folder holding the open deck, or null if none is open. */
  folder(): string | null;
}

/** The command and arguments of each preset, without the MCP connection. */
const PRESET_COMMANDS: Record<Exclude<Preset, 'custom'>, string> = { claude: 'claude', codex: 'codex', gemini: 'gemini' };
const PRESET_NAMES: Record<Exclude<Preset, 'custom'>, string> = { claude: 'Claude Code', codex: 'Codex CLI', gemini: 'Gemini CLI' };

/** What the Terminal tab and the warning bar say when the assistant's command is not on this computer. */
function notFound(options: StartOptions, name: string | undefined): string {
  if (options.preset === 'custom') {
    return name ? `ComboDeck could not find ${name} on this computer: no command named ${name} is on the PATH.` : 'No custom command is set. Enter one in AI Settings.';
  }
  return `ComboDeck could not find ${PRESET_NAMES[options.preset]} on this computer: no command named ${PRESET_COMMANDS[options.preset]} is on the PATH.`;
}

let session: IPty | null = null;
let lastOutput = 0;
let mcpFile: string | null = null;

/**
 * The `combodeck` CLI's entry, run by Electron as Node for the MCP server. An installed app runs the
 * bundled copy, kept outside the app archive (decision 0052); a source checkout runs the sources.
 */
function cliEntry(): string | null {
  const candidates = app.isPackaged
    ? [resolve(`${app.getAppPath()}.unpacked`, 'out/cli/combodeck.mjs')]
    : [resolve(app.getAppPath(), '../cli/bin/combodeck.mjs'), resolve(app.getAppPath(), 'cli/bin/combodeck.mjs')];
  return candidates.find((p) => existsSync(p)) ?? null;
}

/** The MCP server the assistant should start: this Electron, as Node, running `combodeck mcp`. */
function mcpServer(api: { port: number; token: string }): { command: string; args: string[]; env: Record<string, string> } | null {
  const cli = cliEntry();
  if (!cli) return null;
  return {
    command: process.execPath,
    args: [cli, 'mcp'],
    env: { ELECTRON_RUN_AS_NODE: '1', COMBODECK_AI_PORT: String(api.port), COMBODECK_AI_TOKEN: api.token },
  };
}

/** Write the MCP configuration file (Claude Code's `--mcp-config` format), readable only by this user. */
function writeMcpConfig(server: NonNullable<ReturnType<typeof mcpServer>>): string {
  removeMcpConfig();
  // A fresh private folder (mode 0700) and a new file (`wx`), so nothing planted in the shared
  // temporary folder can be written through.
  const file = join(mkdtempSync(join(tmpdir(), 'combodeck-mcp-')), 'mcp.json');
  writeFileSync(file, `${JSON.stringify({ mcpServers: { combodeck: { type: 'stdio', ...server } } }, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  mcpFile = file;
  return file;
}

function removeMcpConfig(): void {
  if (!mcpFile) return;
  try {
    rmSync(dirname(mcpFile), { recursive: true, force: true });
  } catch {
    // Left in the temporary folder; it holds only this session's token.
  }
  mcpFile = null;
}

/** Split a command line into words: spaces separate, quotes group (no other shell syntax). */
export function splitCommand(line: string): string[] {
  const words: string[] = [];
  let word = '';
  let quote: '"' | "'" | null = null;
  let any = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = null;
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      any = true;
    } else if (/\s/.test(ch)) {
      if (word || any) words.push(word);
      word = '';
      any = false;
    } else word += ch;
  }
  if (word || any) words.push(word);
  return words;
}

/** A TOML basic string (JSON's escapes are TOML's). */
const toml = (s: string): string => JSON.stringify(s);

/** The assistant's command and arguments, with the MCP connection where the tool takes it on the command line. */
function commandFor(options: StartOptions, api: { port: number; token: string }): { words: string[]; note?: string } {
  const server = mcpServer(api);
  const noServer = 'ComboDeck could not find its MCP server, so the AI assistant starts without access to the deck.';
  switch (options.preset) {
    case 'claude':
      return server ? { words: [PRESET_COMMANDS.claude, '--mcp-config', writeMcpConfig(server)] } : { words: [PRESET_COMMANDS.claude], note: noServer };
    case 'codex': {
      if (!server) return { words: [PRESET_COMMANDS.codex], note: noServer };
      const env = `{${Object.entries(server.env).map(([k, v]) => `${k}=${toml(v)}`).join(', ')}}`;
      return {
        words: [
          PRESET_COMMANDS.codex,
          '-c',
          `mcp_servers.combodeck.command=${toml(server.command)}`,
          '-c',
          `mcp_servers.combodeck.args=[${server.args.map(toml).join(', ')}]`,
          '-c',
          `mcp_servers.combodeck.env=${env}`,
        ],
      };
    }
    case 'gemini':
      return {
        words: [PRESET_COMMANDS.gemini],
        note: 'Gemini CLI reads its MCP servers only from its settings file, which ComboDeck does not change. To connect it to this deck, see the user guide.',
      };
    case 'custom': {
      const words = splitCommand(options.custom);
      if (words.some((w) => w.includes('{mcpConfig}'))) {
        if (!server) return { words: words.filter((w) => !w.includes('{mcpConfig}')), note: noServer };
        const file = writeMcpConfig(server);
        return { words: words.map((w) => w.replaceAll('{mcpConfig}', file)) };
      }
      return { words };
    }
  }
}

/** Windows: the program file for `name` on PATH (with PATHEXT), or null. */
function whichWindows(name: string): string | null {
  const exts = (process.env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const tryFile = (p: string): string | null => {
    for (const candidate of extname(p) ? [p, ...exts.map((e) => p + e)] : exts.map((e) => p + e)) {
      try {
        if (statSync(candidate).isFile()) return candidate;
      } catch {
        // Not here.
      }
    }
    return null;
  };
  if (isAbsolute(name) || name.includes('\\') || name.includes('/')) return tryFile(resolve(name));
  const path = process.env['PATH'] ?? process.env['Path'] ?? '';
  for (const dir of path.split(delimiter).filter(Boolean)) {
    const found = tryFile(join(dir, name));
    if (found) return found;
  }
  return null;
}

/** Linux and macOS: the user's login shell, which sets the PATH their terminal has. */
const userShell = (): string => process.env['SHELL'] || '/bin/bash';

const shQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** Linux and macOS: whether the login shell finds `name`. */
function whichPosix(name: string): Promise<boolean> {
  return new Promise((done) => {
    execFile(userShell(), ['-lic', `command -v ${shQuote(name)}`], { timeout: 10_000 }, (error, stdout) => done(!error && stdout.trim() !== ''));
  });
}

/** A Windows command-line argument for cmd.exe running a .cmd or .bat file. */
const cmdQuote = (s: string): string => (/[\s"&|<>^()]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

async function start(host: AiHost, options: StartOptions): Promise<StartResult> {
  if (session) return { ok: true, started: false };
  const api = host.api();
  if (!api) return { ok: false, error: 'Turn on AI features to use the Terminal tab.' };
  const cwd = host.folder();
  if (!cwd) return { ok: false, error: 'Open a saved deck to use the Terminal tab.' };
  const { words, note } = commandFor(options, api);
  const name = words[0];
  if (!name) return { ok: false, error: notFound(options, name) };
  let file: string;
  let args: string[];
  if (process.platform === 'win32') {
    const found = whichWindows(name);
    if (!found) {
      removeMcpConfig();
      return { ok: false, error: notFound(options, name) };
    }
    if (/\.(cmd|bat)$/i.test(found)) {
      file = process.env['ComSpec'] || 'cmd.exe';
      args = ['/d', '/s', '/c', [found, ...words.slice(1)].map(cmdQuote).join(' ')];
    } else {
      file = found;
      args = words.slice(1);
    }
  } else {
    if (!(await whichPosix(name))) {
      removeMcpConfig();
      return { ok: false, error: notFound(options, name) };
    }
    file = userShell();
    args = ['-lic', `exec ${words.map(shQuote).join(' ')}`];
  }
  // The environment is passed through untouched; ComboDeck adds only its own variables.
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  env['COMBODECK_AI_PORT'] = String(api.port);
  env['COMBODECK_AI_TOKEN'] = api.token;
  env['TERM'] ??= 'xterm-256color';
  // Windows: cmd.exe (which runs npm's claude.cmd and codex.cmd) looks for programs such as node in
  // the current folder first; the deck's folder must never supply them (v1 review).
  if (process.platform === 'win32') env['NoDefaultCurrentDirectoryInExePath'] = '1';
  let pty: typeof import('node-pty');
  try {
    pty = await import('node-pty');
  } catch (e) {
    removeMcpConfig();
    return { ok: false, error: `The terminal could not start: ${e instanceof Error ? e.message : String(e)}` };
  }
  try {
    session = pty.spawn(file, args, { name: 'xterm-256color', cols: Math.max(20, options.cols), rows: Math.max(5, options.rows), cwd, env });
  } catch {
    removeMcpConfig();
    return { ok: false, error: notFound(options, name) };
  }
  const own = session;
  lastOutput = Date.now();
  own.onData((data) => {
    lastOutput = Date.now();
    const owner = host.owner();
    if (owner && !owner.isDestroyed()) owner.send('ai:data', data);
  });
  own.onExit(({ exitCode }) => {
    if (session === own) session = null;
    removeMcpConfig();
    const owner = host.owner();
    if (owner && !owner.isDestroyed()) owner.send('ai:exit', exitCode);
  });
  return { ok: true, started: true, ...(note ? { note } : {}) };
}

/** Stop the session (AI features turned off, the window closing). */
export function stopAi(): void {
  const own = session;
  session = null;
  removeMcpConfig();
  if (!own) return;
  try {
    own.kill();
  } catch {
    // Already gone.
  }
}

export function aiRunning(): boolean {
  return session !== null;
}

/** Wait until the terminal has printed nothing for `quietMs` (the assistant is ready), at most `maxMs`. */
async function waitQuiet(quietMs: number, maxMs: number): Promise<void> {
  const until = Date.now() + maxMs;
  while (session && Date.now() < until && Date.now() - lastOutput < quietMs) await new Promise((r) => setTimeout(r, 100));
}

export function registerAiIpc(host: AiHost): void {
  ipcMain.handle('ai:start', (_e, options: StartOptions) => start(host, options));
  ipcMain.handle('ai:write', (_e, data: string) => {
    if (typeof data === 'string') session?.write(data);
  });
  ipcMain.handle('ai:resize', (_e, cols: number, rows: number) => {
    if (session && cols > 0 && rows > 0) session.resize(Math.floor(cols), Math.floor(rows));
  });
  ipcMain.handle('ai:stop', () => stopAi());
  ipcMain.handle('ai:running', () => aiRunning());
  ipcMain.handle('ai:waitQuiet', (_e, quietMs: number, maxMs: number) => waitQuiet(Math.min(10_000, quietMs), Math.min(60_000, maxMs)));
  process.on('exit', () => {
    removeMcpConfig();
    try {
      session?.kill();
    } catch {
      // Exiting anyway.
    }
  });
}
