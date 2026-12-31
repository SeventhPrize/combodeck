/**
 * Running ComboDeck windows that serve the local API (decision 0017). Each writes
 * `<state dir>/instances/<pid>.json` with its port, token and open deck; the state dir is
 * `COMBODECK_STATE_DIR` or `~/.combodeck`. Clients (CLI, MCP server, Python SDK) read them here.
 */
import { readdir, readFile, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const API_VERSION = 1;

export interface ApiInstance {
  api: number;
  pid: number;
  port: number;
  token: string;
  /** The open deck's folder (for a `.cdh`, its working copy), or null. */
  deck: string | null;
  /** The open `.cdh` file, when the deck is one (decision 0044). */
  file?: string | null;
  app?: string;
}

export function stateDir(): string {
  return process.env['COMBODECK_STATE_DIR'] || join(homedir(), '.combodeck');
}

export function instancesDir(): string {
  return join(stateDir(), 'instances');
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Same folder, ignoring trailing separators (and case on Windows and macOS). */
export function sameDeck(a: string, b: string): boolean {
  const norm = (p: string) => {
    const r = resolve(p).replace(/[\\/]+$/, '');
    return process.platform === 'linux' ? r : r.toLowerCase();
  };
  return norm(a) === norm(b);
}

/** Every running instance; files left by instances that died are removed. */
export async function listInstances(): Promise<ApiInstance[]> {
  const dir = instancesDir();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const out: ApiInstance[] = [];
  for (const name of names.filter((n) => n.endsWith('.json'))) {
    const file = join(dir, name);
    try {
      const info = JSON.parse(await readFile(file, 'utf8')) as ApiInstance;
      if (info.api !== API_VERSION || typeof info.port !== 'number' || typeof info.token !== 'string') continue;
      if (!alive(info.pid)) {
        await rm(file, { force: true });
        continue;
      }
      out.push(info);
    } catch {
      // Being written, or not ours: skip it.
    }
  }
  return out;
}

/**
 * The instance to talk to: the one with `deck` open, or with no deck named, the only one running
 * (null when there are none or several).
 */
export async function findInstance(deck?: string | null): Promise<ApiInstance | null> {
  const all = await listInstances();
  if (deck) return all.find((i) => (i.deck !== null && sameDeck(i.deck, deck)) || (typeof i.file === 'string' && sameDeck(i.file, deck))) ?? null;
  return all.length === 1 ? all[0]! : null;
}
