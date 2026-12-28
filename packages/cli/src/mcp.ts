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
import { commandDocs, commentArea, createRegistry, deckComments, findComment, outlineDeck, ScriptStepSchema, type ScriptStep } from '@combodeck/core';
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

Objects marked owner "human" belong to the user: scripts that change them are refused.

Review (when the deck is open in ComboDeck with AI features on): the user asks questions in
comments. A prompt from ComboDeck names a comment id; read it with get_comment, look at the slide
with get_slide (outline and region take the comment id, or object ids, and draw or crop that area),
and answer with reply_to_comment. When the user asks you to resolve a comment, or a comment's request
is fully done and the user asked for it, mark it with resolve_comment. Change the deck or the files in its folder only when the question
asks for a change. Never edit the hidden folder .combodeck-history (ComboDeck's own history).

How the user wants AI edits made is their choice in ComboDeck; begin_change tells you which:
- change cards: call begin_change before you edit the deck or its files, and finish_change with a
  one-line summary when done; the user keeps or reverts the change as one card;
- directly: edits apply at once, with no card (begin_change and finish_change do nothing);
- suggest only: edits are refused; describe the changes you suggest with reply_to_comment.
Call begin_change before your first edit even when ComboDeck sent no prompt.`;

/** A deck reached through the app's local API, or as files. */
interface Backend {
  readonly mode: 'app' | 'files';
  outline(): Promise<unknown>;
  slide(id: string): Promise<unknown>;
  png(id: string, dpi: number, area?: PictureArea): Promise<Uint8Array>;
  comments(): Promise<unknown>;
  comment(id: string): Promise<unknown>;
  reply(id: string, text: string): Promise<unknown>;
  resolve(id: string, resolved: boolean): Promise<unknown>;
  begin(): Promise<unknown>;
  finish(summary: string): Promise<unknown>;
  apply(steps: ScriptStep[], label?: string): Promise<unknown>;
  refresh(ids?: string[]): Promise<unknown>;
  selection(): Promise<unknown>;
  check(): Promise<unknown>;
}

class ToolError extends Error {
  override name = 'ToolError';
}

/** What get_slide outlines or crops: a comment id, or object ids separated by commas. */
interface PictureArea {
  outline?: string | undefined;
  region?: string | undefined;
}

/** The app's local API: from the AI assistant's environment (the Terminal tab), or a discovery file. */
type AppConnection = Pick<ApiInstance, 'port' | 'token'>;

class AppBackend implements Backend {
  readonly mode = 'app';
  private readonly info: AppConnection;
  constructor(info: AppConnection) {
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
  png = async (id: string, dpi: number, area?: PictureArea) => {
    const q = new URLSearchParams();
    if (!area?.region) q.set('dpi', String(dpi));
    if (area?.outline) q.set('outline', area.outline);
    if (area?.region) q.set('region', area.region);
    return new Uint8Array(await (await this.call('GET', `slides/${encodeURIComponent(id)}/png?${q.toString()}`)).arrayBuffer());
  };
  comments = () => this.json('GET', 'comments');
  comment = (id: string) => this.json('GET', `comments/${encodeURIComponent(id)}`);
  reply = (id: string, text: string) => this.json('POST', `comments/${encodeURIComponent(id)}/reply`, { text });
  resolve = (id: string, resolved: boolean) => this.json('POST', `comments/${encodeURIComponent(id)}/resolve`, { resolved });
  begin = () => this.json('POST', 'change/begin', {});
  finish = (summary: string) => this.json('POST', 'change/finish', { summary });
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
  png = async (id: string, dpi: number, area?: PictureArea) => {
    if (area?.outline || area?.region) throw new ToolError('outline and region need the deck open in ComboDeck');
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
  comments = async () => {
    const { deck } = await readDeck(this.dir);
    return { comments: [...deckComments(deck)].map(({ slide, comment }) => ({ ...comment, slide: slide.id, slideNumber: deck.slides.indexOf(slide) + 1, area: commentArea(slide, comment) })) };
  };
  comment = async (id: string) => {
    const { deck } = await readDeck(this.dir);
    const found = findComment(deck, id);
    if (!found) throw new ToolError(`no comment "${id}"`);
    return { ...found.comment, slide: found.slide.id, slideNumber: deck.slides.indexOf(found.slide) + 1, area: commentArea(found.slide, found.comment) };
  };
  reply = async (id: string, text: string) => {
    const found = findComment((await readDeck(this.dir)).deck, id);
    if (!found) throw new ToolError(`no comment "${id}"`);
    return applyToBundle(this.dir, [{ command: 'comment.reply', args: { slide: found.slide.id, comment: id, text } }]);
  };
  resolve = async (id: string, resolved: boolean) => {
    const found = findComment((await readDeck(this.dir)).deck, id);
    if (!found) throw new ToolError(`no comment "${id}"`);
    return applyToBundle(this.dir, [{ command: 'comment.resolve', args: { slide: found.slide.id, comment: id, resolved } }]);
  };
  begin = async () => ({ mode: 'files', message: 'The deck is not open in ComboDeck, so edits go straight to its files, with no change card.' });
  finish = async () => ({ change: null, message: 'The deck is not open in ComboDeck, so there is no change card to finish.' });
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
  // Started by the AI assistant in ComboDeck's Terminal tab (decision 0050 §5): that window's deck.
  const port = Number(process.env['COMBODECK_AI_PORT']);
  const token = process.env['COMBODECK_AI_TOKEN'];
  if (!options.deck && port > 0 && token) return new AppBackend({ port, token });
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
  const server = new McpServer({ name: 'combodeck', version: '1.0.0' }, { instructions: MCP_INSTRUCTIONS });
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
        dpi: z.number().min(24).max(300).default(96).describe('PNG resolution (96: one pixel per 0.75 pt); a region picks its own'),
        outline: z.string().optional().describe('Draw a dashed outline on the picture (not on the slide) around this: a comment id, or object ids separated by commas'),
        region: z.string().optional().describe('Crop the picture to this area, sharp: a comment id, or object ids separated by commas'),
      },
      annotations: { readOnlyHint: true },
    },
    tool(async (b, { slide, image, dpi, outline, region }: { slide: string; image: boolean; dpi: number; outline?: string | undefined; region?: string | undefined }) => {
      // With a crop, the slide's JSON is left out: the picture is the point, and tokens matter.
      const result = text(region ? `Slide ${slide}, cropped to ${region}.` : await b.slide(slide));
      if (image || region) {
        try {
          const png = await b.png(slide, dpi, { outline, region });
          result.content.push({ type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' });
        } catch (e) {
          result.content.push({ type: 'text', text: `(no picture: ${e instanceof Error ? e.message : String(e)})` });
        }
      }
      return result;
    }),
  );

  server.registerTool(
    'list_comments',
    {
      title: 'List comments',
      description: "Every review comment in the deck with its thread, its slide and the area it is about (points; null for the whole slide).",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    tool(async (b) => text(await b.comments())),
  );

  server.registerTool(
    'get_comment',
    {
      title: 'Get comment',
      description: 'One comment with its replies, its slide, the objects, point or rectangle it is pinned to, and its area in points.',
      inputSchema: { id: z.string().describe('Comment id, e.g. comment-ab12') },
      annotations: { readOnlyHint: true },
    },
    tool(async (b, { id }: { id: string }) => text(await b.comment(id))),
  );

  server.registerTool(
    'reply_to_comment',
    {
      title: 'Reply to comment',
      description: "Answer in a comment's thread. The user reads replies in ComboDeck's Comments tab.",
      inputSchema: { id: z.string().describe('Comment id'), text: z.string().min(1).describe('The reply (plain text)') },
    },
    tool(async (b, { id, text: reply }: { id: string; text: string }) => text(await b.reply(id, reply))),
  );

  server.registerTool(
    'resolve_comment',
    {
      title: 'Resolve comment',
      description: 'Mark a comment as dealt with, or open it again (resolved: false). A resolved comment stays in the Comments tab as a grayed-out record.',
      inputSchema: { id: z.string().describe('Comment id'), resolved: z.boolean().optional().describe('false opens the comment again; default true') },
    },
    tool(async (b, { id, resolved }: { id: string; resolved?: boolean | undefined }) => text(await b.resolve(id, resolved !== false))),
  );

  server.registerTool(
    'begin_change',
    {
      title: 'Begin change',
      description:
        "Call before your first edit to the deck or the files in its folder. Says how the user wants AI edits made (as a change card, directly, or suggestions only) and, for a card, opens it so that file edits are caught too.",
      inputSchema: {},
    },
    tool(async (b) => text(await b.begin())),
  );

  server.registerTool(
    'finish_change',
    {
      title: 'Finish change',
      description:
        'Call once when you have finished your edits (in the change cards mode). What changed in the deck and in the files of its folder since begin_change (or the question from ComboDeck) becomes one change card for the user to keep or revert, titled with your summary.',
      inputSchema: { summary: z.string().min(1).describe('One line saying what you changed') },
    },
    tool(async (b, { summary }: { summary: string }) => text(await b.finish(summary))),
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
