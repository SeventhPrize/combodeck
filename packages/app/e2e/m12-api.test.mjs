// M12 end-to-end: the local API. The app writes a discovery file with its port and token; requests
// need the token, a loopback Host and no browser Origin; commands run as an agent in one undo step
// (human-owned objects are refused unless the request says `human`); slides render to PNG; the
// discovery file goes away when the app quits.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { APP_DIR, DEMO, eventually, launchOn } from './helpers.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');

let ctx;
let tmp;
let info;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  const state = join(tmp, 'state');
  await cp(DEMO, deck, { recursive: true });
  // The API follows AI features (decision 0050); COMBODECK_API=1 starts it at launch, with its discovery file.
  const { app, page } = await launchOn(deck, { COMBODECK_STATE_DIR: state, COMBODECK_API: '1' });
  ctx = { app, page, deck, state };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  const dir = join(state, 'instances');
  info = await eventually(async () => {
    const files = await readdir(dir);
    if (files.length !== 1) return null;
    ctx.file = join(dir, files[0]);
    const i = JSON.parse(await readFile(ctx.file, 'utf8'));
    return i.deck ? i : null;
  }, { message: 'discovery file names the deck' });
  assert.equal(`${info.pid}.json`, ctx.file.split(/[\\/]/).pop());
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

/** A raw HTTP request (so the test controls Host and Origin). */
function call(method, path, { body, token = info.token, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const req = request(
      {
        host: '127.0.0.1',
        port: info.port,
        method,
        path: `/v1/${path}`,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const bytes = Buffer.concat(chunks);
          const type = res.headers['content-type'] ?? '';
          resolve({ status: res.statusCode, type, bytes, json: type.startsWith('application/json') ? JSON.parse(bytes.toString('utf8')) : undefined });
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);

test('discovery file and access checks', async () => {
  assert.equal(info.api, 1);
  assert.equal(info.deck, ctx.deck);
  assert.ok(info.token.length >= 24);
  assert.equal((await call('GET', 'status', { token: '' })).status, 401);
  assert.equal((await call('GET', 'status', { token: 'wrong' })).status, 401);
  assert.equal((await call('GET', 'status', { headers: { origin: 'https://example.com' } })).status, 403);
  assert.equal((await call('GET', 'status', { headers: { host: `evil.example:${info.port}` } })).status, 403);
  const status = await call('GET', 'status');
  assert.equal(status.status, 200);
  assert.equal(status.json.title, 'ComboDeck demo');
  assert.equal(status.json.deck, ctx.deck);
});

test('reads the deck, the outline, one slide and the commands', async () => {
  const deck = (await call('GET', 'deck')).json;
  const outline = (await call('GET', 'slides')).json;
  assert.equal(outline.length, deck.slides.length);
  assert.equal(outline[0].id, deck.slides[0].id);
  const slide = (await call('GET', `slides/${deck.slides[0].id}`)).json;
  assert.deepEqual(slide, deck.slides[0]);
  assert.equal((await call('GET', 'slides/nope')).status, 404);
  const commands = (await call('GET', 'commands')).json;
  assert.ok(commands.some((c) => c.id === 'object.add'));
});

test('runs a script as an agent in one undo step', async () => {
  const slide = (await doc()).slides[0].id;
  const r = await call('POST', 'commands', {
    body: {
      label: 'Agent edit',
      steps: [
        { command: 'object.add', args: { slide, object: { type: 'text', id: 'agent-note', x: 40, y: 40, width: 300, height: 40, content: 'Made by **an agent**' } } },
        { command: 'object.move', args: { slide, ids: ['agent-note'], dx: 10, dy: 0 } },
      ],
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.results.length, 2);
  const note = (await doc()).slides[0].objects.find((o) => o.id === 'agent-note');
  assert.equal(note.x, 50);
  // Markdown in content strings: bold text.
  const runs = note.content.content[0].content;
  assert.ok(runs.some((n) => n.text === 'an agent' && n.marks?.some((m) => m.type === 'bold')));
  assert.equal(await ctx.page.evaluate(() => window.__combodeckDebug.session.undoLabel), 'Agent edit');

  // A failing step changes nothing.
  const bad = await call('POST', 'commands', { body: [{ command: 'object.delete', args: { slide, ids: ['agent-note'] } }, { command: 'no.such' }] });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /step 2/);
  assert.ok((await doc()).slides[0].objects.some((o) => o.id === 'agent-note'));

  await ctx.page.evaluate(() => window.__combodeckDebug.session.undo());
  assert.ok(!(await doc()).slides[0].objects.some((o) => o.id === 'agent-note'));
});

test('human-owned objects are refused to agents', async () => {
  const slide = (await doc()).slides[0].id;
  await ctx.page.evaluate(
    ([s]) => window.__combodeckDebug.session.execute('object.add', { slide: s, object: { type: 'rect', id: 'mine', x: 0, y: 0, width: 50, height: 50, owner: 'human' } }),
    [slide],
  );
  const move = [{ command: 'object.move', args: { slide, ids: ['mine'], dx: 5, dy: 5 } }];
  const refused = await call('POST', 'commands', { body: move });
  assert.equal(refused.status, 400);
  assert.match(refused.json.error, /human/);
  const allowed = await call('POST', 'commands', { body: { steps: move, human: true } });
  assert.equal(allowed.status, 200);
  assert.equal((await doc()).slides[0].objects.find((o) => o.id === 'mine').x, 5);
});

test('renders a slide as PNG, lints, selects and refreshes', async () => {
  const deck = await doc();
  const slide = deck.slides[0].id;
  const png = await call('GET', `slides/${slide}/png?dpi=48`);
  assert.equal(png.status, 200);
  assert.equal(png.type, 'image/png');
  assert.equal(png.bytes.subarray(1, 4).toString('latin1'), 'PNG');
  // Width in pixels: the slide width in points at 48 dpi.
  assert.equal(png.bytes.readUInt32BE(16), Math.round((deck.slideSize.width / 72) * 48));

  const check = await call('GET', 'check');
  assert.ok(Array.isArray(check.json.findings));

  const target = deck.slides[1].id;
  const sel = await call('POST', 'selection', { body: { slide: target, objects: [deck.slides[1].objects[0].id] } });
  assert.equal(sel.status, 200);
  assert.equal((await call('GET', 'selection')).json.slide, target);
  assert.equal(await ctx.page.evaluate(() => window.__combodeckDebug.state().currentSlideId), target);

  const refreshed = await call('POST', 'refresh', { body: {} });
  assert.equal(refreshed.status, 200);
  assert.ok(Array.isArray(refreshed.json.objects));
  for (const o of refreshed.json.objects) assert.notEqual(o.status, 'loading', JSON.stringify(o));
});

/** Talk to `combodeck mcp` over stdio (newline-delimited JSON-RPC), as an MCP client would. */
async function withMcp(fn) {
  const child = spawn(process.execPath, [CLI, 'mcp'], { env: { ...process.env, COMBODECK_STATE_DIR: ctx.state }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  const waiting = new Map();
  child.stdout.on('data', (d) => {
    buffer += d.toString('utf8');
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      waiting.get(msg.id)?.(msg);
    }
  });
  let nextId = 1;
  const rpc = (method, params) =>
    new Promise((resolve) => {
      const id = nextId++;
      waiting.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } });
    assert.equal(init.result.serverInfo.name, 'combodeck');
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    await fn((name, args = {}) => rpc('tools/call', { name, arguments: args }).then((m) => m.result));
  } finally {
    child.stdin.end();
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

test('the MCP server works through the open app', async () => {
  await withMcp(async (tool) => {
    const outline = JSON.parse((await tool('list_slides')).content[0].text);
    assert.equal(outline.source, 'app');
    const slide = outline.slides[0].id;
    const shot = await tool('get_slide', { slide, dpi: 48 });
    assert.equal(JSON.parse(shot.content[0].text).id, slide);
    assert.equal(shot.content[1].type, 'image');
    assert.equal(shot.content[1].mimeType, 'image/png');
    const applied = await tool('apply_commands', {
      label: 'From Claude',
      steps: [{ command: 'object.add', args: { slide, object: { type: 'text', id: 'via-mcp', x: 60, y: 300, width: 300, height: 40, content: 'Hello' } } }],
    });
    assert.ok(!applied.isError, JSON.stringify(applied));
    assert.ok((await doc()).slides[0].objects.some((o) => o.id === 'via-mcp'));
    assert.equal(await ctx.page.evaluate(() => window.__combodeckDebug.session.undoLabel), 'From Claude');
    const refused = await tool('apply_commands', { steps: [{ command: 'object.delete', args: { slide, ids: ['mine'] } }] });
    assert.equal(refused.isError, true);
    const sel = JSON.parse((await tool('get_selection')).content[0].text);
    assert.ok('slide' in sel);
  });
});

/** A Python 3 to run the SDK's tests with: COMBODECK_PYTHON, python3 or python; null if none. */
function python() {
  for (const cmd of [process.env.COMBODECK_PYTHON, 'python3', 'python'].filter(Boolean)) {
    const r = spawnSync(cmd, ['-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === '3') return cmd;
  }
  return null;
}

test('the Python SDK works through the open app', async (t) => {
  const py = python();
  if (!py) return t.skip('no Python 3');
  // Asynchronously: a blocked test process would stall Playwright's link to the app.
  const child = spawn(py, ['-m', 'unittest', '-v', 'test_app'], {
    cwd: resolve(APP_DIR, '../../python/tests'),
    env: { ...process.env, COMBODECK_STATE_DIR: ctx.state, COMBODECK_TEST_APP_DECK: ctx.deck },
  });
  const r = { stdout: '', stderr: '', status: null };
  child.stdout.on('data', (d) => (r.stdout += d));
  child.stderr.on('data', (d) => (r.stderr += d));
  r.status = await new Promise((done) => child.on('close', done));
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stderr, /Ran 1 test/);
  assert.doesNotMatch(r.stderr, /skipped/);
});

test('the discovery file goes when the app quits', async () => {
  await ctx.app.close();
  assert.equal(existsSync(ctx.file), false);
  ctx = { ...ctx, app: { close: async () => {} } };
});
