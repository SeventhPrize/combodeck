import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMcpServer } from './mcp.ts';

const DEMO = new URL('../../../examples/demo.combodeck', import.meta.url);

let tmp: string;
let deck: string;
let client: Client;
let savedState: string | undefined;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-mcp-'));
  deck = join(tmp, 'talk.combodeck');
  await cp(DEMO, deck, { recursive: true });
  // No running app is found here, so the server works on the files.
  savedState = process.env['COMBODECK_STATE_DIR'];
  process.env['COMBODECK_STATE_DIR'] = join(tmp, 'state');
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer({ deck }).connect(a);
  client = new Client({ name: 'test', version: '0' });
  await client.connect(b);
});
afterEach(async () => {
  await client.close();
  if (savedState === undefined) delete process.env['COMBODECK_STATE_DIR'];
  else process.env['COMBODECK_STATE_DIR'] = savedState;
  await rm(tmp, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown> = {}): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}
// any: tool results are JSON the tests pick apart freely.
function json(r: CallToolResult): any {
  const first = r.content[0];
  if (first?.type !== 'text') throw new Error('no text');
  return JSON.parse(first.text);
}

describe('mcp server (files)', () => {
  it('lists the tools, with instructions', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'apply_commands',
      'begin_change',
      'check',
      'finish_change',
      'get_comment',
      'get_selection',
      'get_slide',
      'list_commands',
      'list_comments',
      'list_slides',
      'read_guide',
      'refresh_live',
      'reply_to_comment',
      'resolve_comment',
    ]);
    expect(client.getInstructions()).toMatch(/Markdown/);
    expect(client.getInstructions()).toMatch(/read_guide/);
  });

  it('serves the guides for agents', async () => {
    const r = await call('read_guide', { topic: 'equations' });
    const first = r.content[0];
    expect(first?.type === 'text' && first.text).toMatch(/\\label/);
    expect((await call('read_guide', { topic: 'nope' })).isError).toBe(true);
  });

  it('reads the outline and a slide', async () => {
    const outline = json(await call('list_slides'));
    expect(outline.source).toBe('files');
    const first = outline.slides[0];
    expect(first.index).toBe(1);
    const slide = json(await call('get_slide', { slide: first.id, image: false }));
    expect(slide.id).toBe(first.id);
    const missing = await call('get_slide', { slide: 'nope', image: false });
    expect(missing.isError).toBe(true);
  });

  it('applies commands to the files as an agent', async () => {
    const outline = json(await call('list_slides'));
    const slide = outline.slides[0].id;
    const r = await call('apply_commands', {
      steps: [{ command: 'object.add', args: { slide, object: { type: 'text', id: 'from-mcp', x: 40, y: 400, width: 400, height: 40, content: '**Hello** from $x^2$' } } }],
    });
    expect(r.isError).toBeFalsy();
    const file = JSON.parse(await readFile(join(deck, 'slides', `${slide}.json`), 'utf8'));
    const added = file.objects.find((o: { id: string }) => o.id === 'from-mcp');
    expect(added.content.content[0].content.some((n: { type: string }) => n.type === 'inlineMath')).toBe(true);

  });

  it('refuses to change human-owned objects', async () => {
    const outline = json(await call('list_slides'));
    const slide = outline.slides[0].id;
    // Mark an object human-owned the way the app's layers panel does (as the user).
    const { applyToBundle } = await import('./main.ts');
    await applyToBundle(deck, [{ command: 'object.add', args: { slide, object: { type: 'rect', id: 'mine', x: 0, y: 0, width: 10, height: 10, owner: 'human' } } }], { human: true });
    const r = await call('apply_commands', { steps: [{ command: 'object.delete', args: { slide, ids: ['mine'] } }] });
    expect(r.isError).toBe(true);
    const file = JSON.parse(await readFile(join(deck, 'slides', `${slide}.json`), 'utf8'));
    expect(file.objects.some((o: { id: string }) => o.id === 'mine')).toBe(true);
  });

  it('checks the deck and lists commands', async () => {
    const check = json(await call('check'));
    expect(check.errors).toEqual([]);
    expect(Array.isArray(check.findings)).toBe(true);
    const commands = json(await call('list_commands', { prefix: 'table.' }));
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.every((c: { id: string }) => c.id.startsWith('table.'))).toBe(true);
    const selection = await call('get_selection');
    expect(selection.isError).toBe(true);
  });
});
