/**
 * The local API (decision 0017): an HTTP server on 127.0.0.1 that lets scripts, the Python SDK and
 * the MCP server read and edit the deck open in this window. Requests go to the renderer, which
 * holds the document and runs them as commands (agents by default, so human-owned objects are
 * protected and every request is one undo step).
 *
 * Security: loopback only, a random bearer token, a `Host` header that must name the loopback
 * address (DNS rebinding), and no browser `Origin`.
 *
 * The API follows the deck's AI features (decision 0050 §4): it runs only while they are on, and
 * the assistant in the Terminal tab gets the port and token in its environment. Other AI assistants
 * on this computer find them in the discovery file, written while the API runs and readable only by
 * this user (`<state dir>/instances/<pid>.json`, where the state dir is `COMBODECK_STATE_DIR` or
 * `~/.combodeck`).
 * `COMBODECK_API=1` starts the API at launch with the discovery file (tests, scripts);
 * `COMBODECK_API=0` keeps it off.
 */
import { app, ipcMain, type WebContents } from 'electron';
import { API_VERSION, instancesDir, type ApiInstance } from '@combodeck/core/node';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
const MAX_BODY = 32 * 1024 * 1024;
const RENDERER_TIMEOUT_MS = 60_000;

/** A slide to render as PNG; `crop` (points from the slide's top left) keeps only that part. */
export interface RenderJob {
  deck: string;
  liveIds: string[];
  theme: string;
  slide: string;
  dpi: number;
  crop?: { x: number; y: number; width: number; height: number };
}

/** What the renderer answers: JSON, or a job for main to render as PNG. */
export type ApiReply = { status: number; json: unknown } | { status: 200; render: RenderJob };

export interface ApiRequest {
  id: number;
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

export interface ApiHost {
  /** The window that holds the document, if any. */
  owner(): WebContents | undefined;
  /** The open deck's folder, if any. */
  deckDir(): string | null;
  /** The open `.cdh` file, when the deck is one. */
  deckFile(): string | null;
  /** Render one slide as PNG bytes. */
  png(job: RenderJob): Promise<Uint8Array>;
}

let nextId = 1;
/** The exit handler that removes this process's discovery file (its name is the same at every start). */
let exitHandlerAdded = false;
const pending = new Map<number, { resolve: (r: ApiReply) => void; timer: NodeJS.Timeout }>();

ipcMain.handle('api:reply', (_e, id: number, reply: ApiReply) => {
  const p = pending.get(id);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(id);
  p.resolve(reply);
});

function ask(owner: WebContents, req: Omit<ApiRequest, 'id'>): Promise<ApiReply> {
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ status: 504, json: { error: 'the editor did not answer' } });
    }, RENDERER_TIMEOUT_MS);
    pending.set(id, { resolve, timer });
    owner.send('api:request', { ...req, id } satisfies ApiRequest);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error('request body too large'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('request body is not JSON'), { status: 400 });
  }
}

function sameToken(given: string, token: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface RunningApi {
  port: number;
  token: string;
  file: string;
  /** Rewrite the discovery file (after a deck is opened or closed), if there is one. */
  update(): Promise<void>;
  /** Write the discovery file, or remove it. */
  setDiscovery(on: boolean): Promise<void>;
  close(): Promise<void>;
}

export async function startApi(host: ApiHost, options: { discovery: boolean }): Promise<RunningApi | null> {
  if (process.env['COMBODECK_API'] === '0') return null;
  const token = randomBytes(24).toString('base64url');
  let port = 0;

  const server = createServer((req, res) => {
    void handle(req, res).catch((e: unknown) => {
      const status = (e as { status?: number }).status ?? 500;
      if (!res.headersSent) send(res, status, { error: e instanceof Error ? e.message : String(e) });
      else res.end();
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const hostHeader = (req.headers.host ?? '').toLowerCase();
    if (hostHeader !== `127.0.0.1:${port}` && hostHeader !== `localhost:${port}`) return send(res, 403, { error: 'bad Host header' });
    if (req.headers.origin !== undefined) return send(res, 403, { error: 'browser requests are not allowed' });
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ') || !sameToken(auth.slice(7), token)) return send(res, 401, { error: 'missing or wrong token' });

    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const prefix = `/v${API_VERSION}/`;
    if (!url.pathname.startsWith(prefix)) return send(res, 404, { error: `unknown path ${url.pathname}` });
    const path = url.pathname.slice(prefix.length).replace(/\/+$/, '');
    const method = req.method ?? 'GET';
    const body = method === 'GET' ? undefined : await readBody(req);
    const owner = host.owner();
    if (!owner || owner.isDestroyed()) return send(res, 503, { error: 'no editor window' });
    const reply = await ask(owner, { method, path, query: Object.fromEntries(url.searchParams), body });
    if ('render' in reply) {
      const png = await host.png(reply.render);
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
      res.end(Buffer.from(png));
      return;
    }
    send(res, reply.status, reply.json);
  }

  const wanted = Number(process.env['COMBODECK_API_PORT'] ?? 0) || 0;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(wanted, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  port = typeof address === 'object' && address ? address.port : wanted;

  const dir = instancesDir();
  const file = join(dir, `${process.pid}.json`);
  let discovery = options.discovery;
  const update = async (): Promise<void> => {
    if (!discovery) return;
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const info: ApiInstance = { api: API_VERSION, pid: process.pid, port, token, deck: host.deckDir(), file: host.deckFile(), app: app.getVersion() };
    await writeFile(file, `${JSON.stringify(info, null, 2)}\n`, { mode: 0o600 });
    // `mode` applies only when the file is created: a file left by an earlier run keeps its own.
    await chmod(file, 0o600).catch(() => {});
  };
  await update();
  // Leave no discovery file behind, even on a hard exit (one handler, however often the API starts).
  if (!exitHandlerAdded) {
    exitHandlerAdded = true;
    process.on('exit', () => {
      try {
        rmSync(file, { force: true });
      } catch {
        // Nothing to do while exiting.
      }
    });
  }
  return {
    port,
    token,
    file,
    update,
    setDiscovery: async (on: boolean) => {
      discovery = on;
      if (on) await update();
      else await rm(file, { force: true });
    },
    close: async () => {
      server.close();
      server.closeAllConnections();
      await rm(file, { force: true });
    },
  };
}
