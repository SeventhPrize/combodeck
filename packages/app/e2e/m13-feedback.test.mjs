// M13 end-to-end: the feedback batch from the Phase 1 review. Path tools show a preview while
// dragging; tables and code boxes move by dragging; the table-size menu is not hidden by the
// panel below the ribbon; a block arrow holds text; an image dragged from a web page becomes a
// picture; table columns are resized by dragging their boundary; a new child slide goes after
// its siblings; hidden slides and parent slides are marked in the slide list.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { encodePng } from './png.mjs';

let ctx;
let tmp;
let server;
let origin;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  // A tiny web server with one picture, standing in for a web page's image.
  const png = encodePng(40, 20, new Uint8Array(40 * 20 * 4).fill(200));
  server = createServer((req, res) => {
    if (req.url === '/cat.png') {
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length });
      res.end(png);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}`;
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.app.close();
  await new Promise((r) => server?.close(r));
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, current: s.currentSlideId };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const run = (id) => ctx.page.evaluate((i) => window.__combodeckDebug.runAppCommand(i), id);
const canvas = () => ctx.page.getByTestId('slide-canvas');
const tab = (name) => ctx.page.getByRole('tab', { name, exact: true }).click();
const cmd = (id) => ctx.page.locator(`[data-command="${id}"]`).first().click();

let slide;
const objects = async () => (await doc()).slides.find((s) => s.id === slide).objects;
const object = async (id) => (await objects()).find((o) => o.id === id);
const addObject = async (o) => (await exec('object.add', { slide, object: o })).id;

/** Screen position of slide point (x, y) in points. */
async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}

async function drag(from, to, { steps = 8 } = {}) {
  const m = ctx.page.mouse;
  await m.move(from.x, from.y);
  await m.down();
  await m.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await m.move(to.x, to.y, { steps });
  await m.up();
}

async function newSlide() {
  await tab('Home');
  await cmd('slide.new');
  slide = await canvas().getAttribute('data-slide-id');
}

test('path tools show a preview while dragging', async () => {
  await newSlide();
  await tab('Insert');
  for (const tool of ['insert.polygon', 'insert.blockArrow', 'insert.elbow']) {
    await cmd(tool);
    const m = ctx.page.mouse;
    const a = await screen(100, 100);
    const b = await screen(300, 250);
    await m.move(a.x, a.y);
    await m.down();
    await m.move(b.x, b.y, { steps: 6 });
    try {
      await eventually(async () => (await canvas().locator('.draw-preview :is(path, polyline)').count()) > 0, { message: `${tool} preview` });
    } finally {
      await m.up();
    }
    assert.equal(await canvas().locator('.draw-preview').count(), 0, `${tool} preview gone`);
  }
});

test('tables and code boxes move by dragging', async () => {
  await newSlide();
  const table = await addObject({ type: 'table', x: 100, y: 100, columns: 3, width: 300, data: [['a', 'b', 'c'], ['1', '2', '3']] });
  const code = await addObject({ type: 'code', x: 500, y: 300, width: 300, language: 'python', source: 'x = 1\n' });
  await drag(await screen(250, 115), await screen(350, 165));
  let t = await object(table);
  assert.ok(Math.abs(t.x - 200) < 3 && Math.abs(t.y - 150) < 3, `table moved to ${t.x}, ${t.y}`);
  await drag(await screen(600, 310), await screen(560, 260));
  const c = await object(code);
  assert.ok(Math.abs(c.x - 460) < 3 && Math.abs(c.y - 250) < 3, `code moved to ${c.x}, ${c.y}`);

  // Drag the boundary between the first two columns 40 points to the right.
  const inTable = await screen(350, 165);
  await ctx.page.mouse.click(inTable.x, inTable.y);
  await eventually(async () => (await state()).selection.join() === table, { message: 'table selected' });
  const h = await ctx.page.locator('[data-handle="col:0"]').boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  await drag({ x: h.x + h.width / 2, y: h.y + h.height / 2 }, { x: h.x + h.width / 2 + 40 * k, y: h.y + h.height / 2 });
  t = await object(table);
  const widths = t.columns.map((col) => col.width);
  assert.ok(Math.abs(widths[0] - 140) < 1.5 && Math.abs(widths[1] - 60) < 1.5, `widths ${widths}`);
  assert.ok(Math.abs(widths.reduce((s, w) => s + w, 0) - 300) < 0.01, 'total width kept');
  // One undo step for the whole drag.
  await run('edit.undo');
  assert.deepEqual((await object(table)).columns.map((col) => Math.round(col.width)), [100, 100, 100]);
});

test('the table-size menu shows above the panels', async () => {
  await tab('Insert');
  await cmd('insert.table');
  const pop = ctx.page.locator('.table-picker-pop');
  await pop.waitFor();
  const box = await pop.boundingBox();
  // The menu's lower part is where the panel below the ribbon used to hide it.
  const onTop = await ctx.page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('.table-picker-pop') !== null,
    [box.x + box.width / 2, box.y + box.height - 6],
  );
  assert.ok(onTop, 'the bottom of the table menu is not covered');
  await ctx.page.keyboard.press('Escape');
  await ctx.page.mouse.click(5, (await canvas().boundingBox()).y + 5);
});

test('a block arrow and a closed path hold text', async () => {
  await newSlide();
  await tab('Insert');
  await cmd('insert.blockArrow');
  await drag(await screen(100, 100), await screen(400, 220));
  const arrow = (await objects()).at(-1);
  assert.equal(arrow.type, 'shape');
  assert.equal(arrow.kind, 'blockArrow');
  const mid = await screen(220, 160);
  await ctx.page.mouse.dblclick(mid.x, mid.y);
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();
  assert.equal((await state()).editingId, arrow.id);
  await ctx.page.keyboard.type('Go');
  await ctx.page.keyboard.press('Escape');
  await eventually(async () => JSON.stringify((await object(arrow.id)).text ?? {}).includes('Go'), { message: 'arrow text saved' });
  assert.equal(await canvas().locator(`[data-text-of="${arrow.id}"]`).innerText(), 'Go');

  // The Edit points button still reaches the points of a closed path.
  await ctx.page.mouse.click(mid.x, mid.y);
  await ctx.page.getByRole('button', { name: 'Edit points' }).click();
  await eventually(async () => (await ctx.page.getByTestId('path-points').count()) === 1, { message: 'points mode' });
  await ctx.page.getByRole('button', { name: 'Done editing points' }).click();
});

test('an image dragged from a web page becomes a picture', async () => {
  await newSlide();
  const url = `${origin}/cat.png`;
  const p = await screen(200, 150);
  const dt = await ctx.page.evaluateHandle((u) => {
    const d = new DataTransfer();
    d.setData('text/html', `<img src="${u}" alt="cat">`);
    d.setData('text/uri-list', u);
    d.setData('text/plain', u);
    return d;
  }, url);
  const target = ctx.page.locator('main.canvas');
  await target.dispatchEvent('dragover', { dataTransfer: dt, clientX: p.x, clientY: p.y });
  await target.dispatchEvent('drop', { dataTransfer: dt, clientX: p.x, clientY: p.y });
  await eventually(async () => (await objects()).some((o) => o.type === 'image'), { message: 'picture inserted' });
  const img = (await objects()).find((o) => o.type === 'image');
  assert.equal(img.sourceUrl, url);
  assert.match(img.src, /^assets\/cat.*\.png$/);
  assert.ok(Math.abs(img.x - 200) < 3 && Math.abs(img.y - 150) < 3, `placed at ${img.x}, ${img.y}`);
  assert.equal((await objects()).filter((o) => o.type === 'text').length, 0, 'no pasted address');

  // A broken address is pasted as text instead.
  const bad = await ctx.page.evaluateHandle((u) => {
    const d = new DataTransfer();
    d.setData('text/uri-list', u);
    d.setData('text/plain', u);
    return d;
  }, `${origin}/missing.png`);
  await target.dispatchEvent('drop', { dataTransfer: bad, clientX: p.x, clientY: p.y });
  await eventually(async () => (await objects()).some((o) => o.type === 'text'), { message: 'address pasted as text' });
});

test('a new child slide goes after its siblings; the slide list marks hidden and parent slides', async () => {
  await newSlide();
  const parent = slide;
  await run('slide.newChild');
  const first = (await state()).current;
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${parent}"]`).click();
  await eventually(async () => (await state()).current === parent, { message: 'parent current' });
  await run('slide.newChild');
  const second = (await state()).current;
  const ids = (await doc()).slides.map((s) => s.id);
  assert.deepEqual(ids.slice(ids.indexOf(parent), ids.indexOf(parent) + 3), [parent, first, second]);

  const number = ids.indexOf(parent) + 1;
  const thumb = ctx.page.locator(`.sidebar .thumb[data-slide-id="${second}"]`);
  assert.equal((await thumb.locator('.thumb-parent').textContent()).trim(), `↳${number}`);
  await exec('slide.setHidden', { ids: [parent], hidden: true });
  const parentThumb = ctx.page.locator(`.sidebar .thumb[data-slide-id="${parent}"]`);
  await eventually(async () => (await parentThumb.locator('.thumb-badge').textContent()) === 'Hidden', { message: 'Hidden badge' });
});

test('Child Slide on a build step adds a sibling; Tab and Shift+Tab nest and lift steps (M24)', async () => {
  await newSlide();
  const parent = slide;
  await run('slide.newChild');
  const first = (await state()).current;
  // On the build step, Child Slide makes a second step of the same parent, at the end of the family.
  await run('slide.newChild');
  const second = (await state()).current;
  const parentOf = async (id) => (await doc()).slides.find((s) => s.id === id).parent;
  assert.equal(await parentOf(second), parent);
  let ids = (await doc()).slides.map((s) => s.id);
  assert.deepEqual(ids.slice(ids.indexOf(parent), ids.indexOf(parent) + 3), [parent, first, second]);
  // Tab in the slide list nests the second step under the first; Shift+Tab lifts it back.
  const thumb = ctx.page.locator(`.sidebar .thumb[data-slide-id="${second}"]`);
  await thumb.click();
  await ctx.page.keyboard.press('Tab');
  await eventually(async () => (await parentOf(second)) === first, { message: 'demoted under the first step' });
  const pad = async (id) => Number.parseFloat(await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).locator('..').evaluate((el) => getComputedStyle(el).paddingLeft));
  assert.ok((await pad(second)) > (await pad(first)), 'the nested step is indented further');
  await ctx.page.keyboard.press('Shift+Tab');
  await eventually(async () => (await parentOf(second)) === parent, { message: 'promoted back' });
  // Promoting the first step makes it the parent's sibling, after the parent's family.
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${first}"]`).click();
  await ctx.page.keyboard.press('Shift+Tab');
  await eventually(async () => (await parentOf(first)) === (await parentOf(parent)), { message: 'first step promoted' });
  ids = (await doc()).slides.map((s) => s.id);
  assert.deepEqual(ids.slice(ids.indexOf(parent), ids.indexOf(parent) + 3), [parent, second, first]);
});
