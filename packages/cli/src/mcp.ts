/**
 * `combodeck mcp`: a Model Context Protocol server on stdio (decision 0017). An agent such as
 * Claude reads slides (structure and a rendered PNG), applies command scripts, refreshes live
 * objects and runs the checks. When the app has the deck open, every call goes through its local
 * API, so edits show at once and undo in one step; otherwise the server works on the files.
 * Agents never change human-owned objects (decision 0016).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { commandDocs, createRegistry, outlineDeck, ScriptStepSchema, type ScriptStep } from '@combodeck/core';
import { findInstance, isPortablePath, type ApiInstance } from '@combodeck/core/node';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { applyToBundle, checkDeck, readDeck, refreshBundle } from './main.ts';
import { runRender } from './render.ts';

export const MCP_INSTRUCTIONS = `ComboDeck slide decks. Coordinates are points (1/72 in) from the slide's top-left; a 16:9 slide
is 960 × 540. Each slide has an id and objects in z-order (back to front); every object has an id.

Work in this order: list_slides for the outline, get_slide for one slide's JSON and picture,
apply_commands to change the deck, then get_slide again to look at the result and check to lint it.
list_commands gives every command and its arguments (object.add, object.update, object.move,
slide.add, text and table commands, …). A script applies all or nothing and undoes in one step.

Text content may be a Markdown string: one paragraph per line, # headings, - and 1. lists (indent
two spaces to nest), **bold**, *italic*, ~~strike~~, \`code\`, ^sup^, ~sub~, $inline math$, a line
$$display math$$, \\cite{key}, [text]{color=accent1 size=28 font=mono}, and a trailing {align=center}
on a line. Colours are #rrggbb or theme names (text, background, accent1…). Text is 20 pt by
default; keep body text at least 18 pt, stay inside the slide, and use theme colours.

Objects marked owner "human" belong to the user: scripts that change them are refused.`;

/** A deck reached through the app's local API, or as files. */
interface Backend {
  readonly mode: 'app' | 'files';
  outline(): Promise<unknown>;
  slide(id: string): Promise<unknown>;
  png(id: string, dpi: number): Promise<Uint8Array>;
  apply(steps: ScriptStep[], label?: string): Promise<unknown>;
  refresh(ids?: string[]): Promise<unknown>;
  selection(): Promise<unknown>;
  check(): Promise<unknown>;
}

class ToolError extends Error {
  override name = 'ToolError';
}

class AppBackend implements Backend {
  readonly mode = 'app';
  private readonly info: ApiInstance;
  constructor(info: ApiInstance) {
    this.info = info;
  }

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`http://127.0.0.1:${this.info.port}/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${this.info.token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!res.ok) {
      const text = await res.text();
      let message = text;
      try {
        message = (JSON.parse(text) as { error?: string }).error ?? text;
      } catch {
        // Not JSON: use the text.
      }
      throw new ToolError(message);
    }
    return res;
  }
  private async json(method: string, path: string, body?: unknown): Promise<unknown> {
    return (await this.call(method, path, body)).json();
  }

  outline = () => this.json('GET', 'slides');
  slide = (id: string) => this.json('GET', `slides/${encodeURIComponent(id)}`);
  png = async (id: string, dpi: number) => new Uint8Array(await (await this.call('GET', `slides/${encodeURIComponent(id)}/png?dpi=${dpi}`)).arrayBuffer());
  apply = (steps: ScriptStep[], label?: string) => this.json('POST', 'commands', { steps, ...(label ? { label } : {}) });
  refresh = (ids?: string[]) => this.json('POST', 'refresh', ids ? { ids } : {});
  selection = () => this.json('GET', 'selection');
  check = () => this.json('GET', 'check');
}

class FileBackend implements Backend {
  readonly mode = 'files';
  private readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  outline = async () => outlineDeck((await readDeck(this.dir)).deck);
  slide = async (id: string) => {
    const slide = (await readDeck(this.dir)).deck.slides.find((s) => s.id === id);
    if (!slide) throw new ToolError(`no slide "${id}"`);
    return slide;
  };
  png = async (id: string, dpi: number) => {
    const out = await mkdtemp(join(tmpdir(), 'combodeck-mcp-'));
    try {
      const [file] = await runRender({ deck: this.dir, png: { dir: out, dpi }, slides: [id] });
      if (!file) throw new ToolError(`slide "${id}" did not render`);
      return new Uint8Array(await readFile(file));
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  };
  apply = (steps: ScriptStep[]) => applyToBundle(this.dir, steps);
  refresh = async () => {
    const r = await refreshBundle(this.dir);
    return {
      objects: [
        ...r.pictures.map((p) => ({ id: p.id, type: 'image', status: p.status, ...(p.error ? { message: p.error } : {}) })),
        ...r.tables.map((t) => ({ id: t.id, type: 'table', status: t.status, ...(t.error ? { message: t.error } : {}) })),
        ...r.latex.map((l) => ({ id: l.id, type: 'latex', status: l.status, ...(l.error ? { message: l.error } : {}) })),
      ],
    };
  };
  selection = async () => {
    throw new ToolError('the deck is not open in ComboDeck, so nothing is selected');
  };
  check = async () => {
    const r = await checkDeck(this.dir);
    return { errors: r.errors, warnings: r.warnings, findings: r.lint };
  };
}

export interface McpOptions {
  /** The deck folder, or a `.cdh` open in the app; without it, the deck open in the only running ComboDeck window. */
  deck?: string;
}

/** Resolve the backend at every call: the app may open or close the deck in between. */
async function backendFor(options: McpOptions): Promise<Backend> {
  const deck = options.deck ? resolve(options.deck) : undefined;
  const app = await findInstance(deck);
  if (app?.deck) return new AppBackend(app);
  // A .cdh is served through the app, which keeps its working copy (decision 0044).
  if (deck && isPortablePath(deck)) throw new ToolError(`${deck} is not open in ComboDeck: open it there, or serve a deck folder`);
  if (deck) return new FileBackend(deck);
  throw new ToolError('no deck: open one in ComboDeck, or start the server with `combodeck mcp <deck>`');
}

const text = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

function failure(e: unknown): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }] };
}

export function createMcpServer(options: McpOptions = {}): McpServer {
  const server = new McpServer({ name: 'combodeck', version: '0.1.0' }, { instructions: MCP_INSTRUCTIONS });
  const tool = <T>(run: (b: Backend, args: T) => Promise<CallToolResult>) => async (args: T): Promise<CallToolResult> => {
    try {
      return await run(await backendFor(options), args);
    } catch (e) {
      return failure(e);
    }
  };

  server.registerTool(
    'list_slides',
    {
      title: 'List slides',
      description: "The deck's outline: each slide's id, position, title and objects (type, box in points, text excerpt, flags).",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    tool(async (b) => text({ source: b.mode, slides: await b.outline() })),
  );

  server.registerTool(
    'get_slide',
    {
      title: 'Get slide',
      description: "One slide's full JSON, and (by default) a PNG rendered exactly as the app draws it.",
      inputSchema: {
        slide: z.string().describe('Slide id'),
        image: z.boolean().default(true).describe('Include a rendered PNG'),
        dpi: z.number().min(24).max(300).default(96).describe('PNG resolution (96: one pixel per 0.75 pt)'),
      },
      annotations: { readOnlyHint: true },
    },
    tool(async (b, { slide, image, dpi }: { slide: string; image: boolean; dpi: number }) => {
      const json = await b.slide(slide);
      const result = text(json);
      if (image) {
        try {
          const png = await b.png(slide, dpi);
          result.content.push({ type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' });
        } catch (e) {
          result.content.push({ type: 'text', text: `(no picture: ${e instanceof Error ? e.message : String(e)})` });
        }
      }
      return result;
    }),
  );

  server.registerTool(
    'apply_commands',
    {
      title: 'Apply commands',
      description:
        'Run a script of named commands on the deck, all or nothing (one undo step in the app). Returns each command\'s result (e.g. new ids). Text content may be a Markdown string. Changes to human-owned objects are refused.',
      inputSchema: {
        steps: z.array(ScriptStepSchema).min(1).describe('[{ "command": "object.add", "args": { … } }, …]'),
        label: z.string().optional().describe('Name of the undo step in the app'),
      },
    },
    tool(async (b, { steps, label }: { steps: ScriptStep[]; label?: string | undefined }) => text(await b.apply(steps, label))),
  );

  server.registerTool(
    'refresh_live',
    {
      title: 'Refresh live objects',
      description: 'Re-read the files behind live pictures and tables (all, or the ids given) and report their state.',
      inputSchema: { ids: z.array(z.string()).optional().describe('Object ids (default: all live objects)') },
    },
    tool(async (b, { ids }: { ids?: string[] | undefined }) => text(await b.refresh(ids))),
  );

  server.registerTool(
    'get_selection',
    {
      title: 'Get selection',
      description: 'The slide shown in the app and the objects selected on it (needs the deck open in ComboDeck).',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    tool(async (b) => text(await b.selection())),
  );

  server.registerTool(
    'check',
    {
      title: 'Check',
      description:
        'Lint the deck: objects off the slide, text too small, too many fonts, low contrast, text overflowing its box (and, for files, bundle errors).',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    tool(async (b) => text(await b.check())),
  );

  server.registerTool(
    'list_commands',
    {
      title: 'List commands',
      description: 'Every command apply_commands accepts, with its description and JSON Schema of arguments.',
      inputSchema: { prefix: z.string().optional().describe('Only commands whose id starts with this, e.g. "table."') },
      annotations: { readOnlyHint: true },
    },
    async ({ prefix }: { prefix?: string | undefined }) => {
      const docs = commandDocs(createRegistry().list()).filter((c) => !prefix || c.id.startsWith(prefix));
      return text(docs);
    },
  );

  return server;
}

/** Serve on stdio until the client closes the connection. */
export async function serveMcp(options: McpOptions = {}): Promise<void> {
  const server = createMcpServer(options);
  const transport = new StdioServerTransport();
  const closed = new Promise<void>((done) => {
    transport.onclose = () => done();
    process.stdin.once('end', () => done());
  });
  await server.connect(transport);
  await closed;
  await server.close();
}
