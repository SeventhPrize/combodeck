// M23 end-to-end: laser-cut export (decision 0028). A slide of shapes and text exports as SVG and
// DXF at its size in millimetres, text as outlines, one layer per colour: from the CLI (as an
// agent would) and from the app's Export Cut File dialog.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { APP_DIR, DEMO, eventually, launchOn } from './helpers.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');

function runCli(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', fail);
    child.on('exit', (code) => done({ code, out, err }));
  });
}

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  const exec = (id, args) => page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
  await exec('slide.add', { id: 'cut' });
  await exec('object.add', { slide: 'cut', object: { type: 'rect', id: 'frame', x: 36, y: 36, width: 288, height: 144, fill: 'none', stroke: { color: '#ff0000', width: 1 } } });
  await exec('object.add', { slide: 'cut', object: { type: 'ellipse', id: 'hole', x: 72, y: 72, width: 36, height: 36, fill: 'none', stroke: { color: '#ff0000', width: 1 } } });
  const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Engrave' }] }] };
  await exec('object.add', { slide: 'cut', object: { type: 'text', id: 'label', x: 150, y: 80, width: 160, height: 40, content, style: { fontSize: 24, color: '#0000ff' } } });
  await exec('object.add', { slide: 'cut', object: { type: 'image', id: 'pic', x: 400, y: 36, width: 50, height: 50, src: 'assets/missing.png' } });
  // The deck autosaves: wait for the slide on disk.
  await eventually(async () => JSON.parse(await readFile(join(deck, 'slides', 'cut.json'), 'utf8')).objects.length === 4, { message: 'saved', timeout: 10000 });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

test('the CLI writes an SVG cut file in millimetres, text as outlines, a group per colour', async () => {
  const out = join(tmp, 'cut');
  const r = await runCli(['export', ctx.deck, '--cut', 'svg', '--hairline', '--slides', 'cut', '-o', out, '--no-refresh']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /warning: slide cut: the picture "pic" has no outlines to cut/);
  const svg = await readFile(join(out, 'cut.svg'), 'utf8');
  const { slideSize } = JSON.parse(await readFile(join(ctx.deck, 'deck.json'), 'utf8'));
  const mm = (pt) => String(Math.round((pt * 25.4) / 72 * 10000) / 10000);
  assert.ok(svg.includes(`width="${mm(slideSize.width)}mm" height="${mm(slideSize.height)}mm"`), svg.slice(0, 300));
  assert.match(svg, /<g id="color-ff0000">/);
  assert.match(svg, /<path data-object="frame" d="M36 36L324 36L324 180L36 180Z" fill="none" stroke="#ff0000" stroke-width="0\.0283"/);
  // The letters of "Engrave" are blue outlines (seven letters, more contours with the counters).
  const label = /<g id="color-0000ff">\s*<path data-object="label" d="([^"]+)"/.exec(svg);
  assert.ok(label, 'the text is outlined');
  assert.ok(label[1].split('M').length - 1 >= 8, `letter outlines (${label[1].split('M').length - 1})`);
});

test('the CLI writes a DXF with a layer per colour', async () => {
  const out = join(tmp, 'dxf');
  const r = await runCli(['export', ctx.deck, '--cut', 'dxf', '--slides', 'cut', '-o', out, '--no-refresh']);
  assert.equal(r.code, 0, r.err);
  const dxf = (await readFile(join(out, 'cut.dxf'), 'utf8')).split('\n');
  const pairs = [];
  for (let i = 0; i + 1 < dxf.length; i += 2) pairs.push([dxf[i], dxf[i + 1]]);
  assert.ok(pairs.some(([c, v]) => c === '2' && v === 'FF0000'), 'red layer');
  assert.ok(pairs.some(([c, v]) => c === '2' && v === '0000FF'), 'blue layer');
  const polylines = pairs.filter(([c, v]) => c === '0' && v === 'POLYLINE').length;
  assert.ok(polylines >= 10, `polylines (${polylines})`);
  assert.equal(pairs.at(-1).join(), '0,EOF');
  assert.equal((await runCli(['export', ctx.deck, '--cut', 'dxf', '--no-fills'])).code, 2);
});

test('the app exports the current slide from the Export Cut File dialog', async () => {
  await ctx.page.locator('.sidebar .thumb[data-slide-id="cut"]').click();
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('file.exportCut'));
  const dialog = ctx.page.getByRole('dialog', { name: 'Export Cut File' });
  await dialog.waitFor();
  assert.match(await dialog.textContent(), /Text becomes the outlines of its letters/);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  // The same export, with the file named (the dialog asks where to save).
  const target = join(tmp, 'app.svg');
  const files = await ctx.page.evaluate((t) => window.__combodeckDebug.exportCut({ format: 'svg', hairline: false, fills: true }, ['cut'], t), target);
  assert.deepEqual(files, [target]);
  const svg = await readFile(target, 'utf8');
  assert.match(svg, /data-object="label"/);
  assert.match(svg, /stroke-width="1"/);
  // The picture was left out, and the app says so.
  await eventually(async () => /no outlines to cut/.test((await ctx.page.getByRole('alertdialog').textContent()) ?? ''), { message: 'left-out notice' });
});
