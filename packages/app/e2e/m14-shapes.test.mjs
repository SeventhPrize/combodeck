// M14 end-to-end: shapes and precision. A star's adjustment handle changes its inner radius; the
// pen draws Bézier points; Ctrl+D steps like PowerPoint and F4 repeats the last move; the Repeat
// dialog tiles a grid; double-clicking a group edits the objects inside it; the measure tool
// reads the distance between two snapped points.
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, isolated: s.isolated, tool: s.tool };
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
const rect = (x, y, width = 100, height = 60) => ({ type: 'rect', x, y, width, height, fill: '#4a90d9' });

/** Screen position of slide point (x, y) in points. */
async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}

async function click(x, y) {
  const p = await screen(x, y);
  await ctx.page.mouse.click(p.x, p.y);
}

async function drag(from, to, { steps = 8 } = {}) {
  const m = ctx.page.mouse;
  await m.move(from.x, from.y);
  await m.down();
  try {
    await m.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
    await m.move(to.x, to.y, { steps });
  } finally {
    await m.up();
  }
}

async function newSlide() {
  await tab('Home');
  await cmd('slide.new');
  slide = await canvas().getAttribute('data-slide-id');
  // The new slide's layout placeholders would catch clicks: start from an empty slide.
  for (const o of await objects()) await exec('object.delete', { slide, ids: [o.id] });
}

const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const PT_PER_UNIT = { pt: 1, in: 72, mm: 72 / 25.4, cm: 720 / 25.4, px: 0.75 };

test('a star is a preset shape whose handle sets its inner radius', async () => {
  await newSlide();
  await tab('Insert');
  await cmd('insert.star');
  await drag(await screen(100, 100), await screen(300, 300));
  const star = (await objects()).at(-1);
  assert.equal(star.type, 'shape');
  assert.equal(star.kind, 'star');
  const handle = canvas().locator('[data-handle="adjust:inner"]');
  const box = await handle.boundingBox();
  assert.ok(box, 'the inner radius handle shows');
  // Towards the centre of the star: a thinner star.
  const centre = await screen(200, 200);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await drag(from, { x: (from.x + centre.x) / 2, y: (from.y + centre.y) / 2 });
  await eventually(async () => ((await object(star.id)).inner ?? 0.5) < 0.4, { message: 'inner radius smaller' });
});

test('the pen draws corner and curved points', async () => {
  await newSlide();
  await tab('Insert');
  await cmd('insert.pen');
  assert.match(await ctx.page.getByTestId('tool-hint').innerText(), /Drag to add a curved point/);
  await click(100, 300);
  await drag(await screen(250, 250), await screen(300, 250));
  await click(400, 300);
  await ctx.page.keyboard.press('Enter');
  const path = (await objects()).at(-1);
  assert.equal(path.type, 'path');
  assert.equal(path.closed, false);
  assert.equal(path.points.length, 3);
  assert.equal(path.points[0].out, undefined);
  assert.ok(path.points[1].in && path.points[1].out, 'the dragged point is curved');
  assert.ok(near(path.points[1].out.x, 300, 2) && near(path.points[1].out.y, 250, 2), 'its handle follows the drag');
  assert.equal((await state()).tool, null);
});

test('Ctrl+D steps like the last duplicate and F4 repeats the last move', async () => {
  await newSlide();
  const a = await addObject(rect(100, 100));
  await click(150, 130);
  assert.deepEqual((await state()).selection, [a]);
  await ctx.page.keyboard.press('Control+D');
  let all = await objects();
  const b = all.at(-1);
  assert.ok(near(b.x, 110) && near(b.y, 110), 'a plain duplicate lands down and to the right');
  // Move the copy, then duplicate it: the next copy takes the same step from it.
  for (let i = 0; i < 5; i++) await ctx.page.keyboard.press('ArrowRight');
  assert.ok(near((await object(b.id)).x, 115));
  await ctx.page.keyboard.press('Control+D');
  all = await objects();
  const c = all.at(-1);
  assert.equal(all.length, 3);
  assert.ok(near(c.x, 130) && near(c.y, 120), `the next copy repeats the step (${c.x}, ${c.y})`);

  // F4: the last move (five nudges to the right) on another object.
  await click(103, 103);
  assert.deepEqual((await state()).selection, [a]);
  await ctx.page.keyboard.press('F4');
  await eventually(async () => near((await object(a)).x, 105), { message: 'F4 moved the first rectangle' });
});

test('the Repeat dialog copies the selection into a grid', async () => {
  await newSlide();
  const a = await addObject(rect(40, 40, 50, 30));
  await click(65, 55);
  await run('arrange.repeat');
  const dialog = ctx.page.getByRole('dialog', { name: 'Repeat' });
  await dialog.getByLabel('Rows').fill('2');
  await dialog.getByLabel('Columns').fill('3');
  const k = PT_PER_UNIT[(await doc()).units];
  await dialog.getByLabel('Gap across').fill(String(10 / k));
  await dialog.getByLabel('Gap down').fill(String(10 / k));
  await dialog.getByRole('button', { name: 'OK' }).click();
  const all = await objects();
  assert.equal(all.length, 6);
  assert.ok(all.some((o) => near(o.x, 40 + 2 * 60) && near(o.y, 40 + 40)), 'the bottom-right copy');
  assert.equal((await state()).selection.length, 6);
  assert.ok((await state()).selection.includes(a));
});

test('double-clicking a group edits the objects inside it', async () => {
  await newSlide();
  const a = await addObject(rect(100, 100));
  const b = await addObject(rect(300, 100));
  const g = (await exec('object.group', { slide, ids: [a, b] })).id;
  const p = await screen(150, 130);
  await ctx.page.mouse.dblclick(p.x, p.y);
  await eventually(async () => (await state()).isolated === g, { message: 'isolated' });
  await click(350, 130);
  assert.deepEqual((await state()).selection, [b]);
  // Moving a child keeps it in the group.
  await ctx.page.keyboard.press('ArrowDown');
  const group = await object(g);
  assert.equal(group.children.find((o) => o.id === b).y, 101);
  await ctx.page.keyboard.press('Escape');
  await ctx.page.keyboard.press('Escape');
  await eventually(async () => (await state()).isolated === null, { message: 'left the group' });
});

test('the measure tool reads the distance between snapped points', async () => {
  await newSlide();
  await addObject(rect(100, 100, 200, 100));
  await tab('View');
  await cmd('view.measure');
  assert.equal((await state()).tool, 'measure');
  // From near the top-left corner to near the bottom-right corner: both ends snap.
  await drag(await screen(101, 102), await screen(299, 198));
  const label = ctx.page.getByTestId('measure-label');
  const units = (await doc()).units;
  const length = String(Number((Math.hypot(200, 100) / PT_PER_UNIT[units]).toFixed(2)));
  const text = await label.innerText();
  assert.ok(text.includes(`${length} ${units}`), `the label reads ${length} ${units}: ${text}`);
  assert.match(text, /°/);
  await ctx.page.keyboard.press('Escape');
  assert.equal((await state()).tool, null);
  await eventually(async () => (await label.count()) === 0, { message: 'the measurement goes with the tool' });
});

test('the measure tool gives a clicked shape its area and perimeter, and a line its length (M24)', async () => {
  await newSlide();
  await addObject(rect(100, 100, 200, 100));
  await addObject({ type: 'line', x1: 100, y1: 300, x2: 400, y2: 300, stroke: { color: '#000000', width: 4 } });
  await tab('View');
  await cmd('view.measure');
  const units = (await doc()).units;
  const per = PT_PER_UNIT[units];
  const label = ctx.page.getByTestId('measure-label');
  await click(200, 150);
  const area = String(Number(((200 * 100) / (per * per)).toPrecision(6)));
  const perimeter = String(Number((600 / per).toFixed(2)));
  await eventually(async () => (await label.count()) === 1, { message: 'a readout for the rectangle' });
  const text = await label.innerText();
  assert.ok(text.includes(`Area ${area} ${units}²`), `the area reads ${area}: ${text}`);
  assert.ok(text.includes(`Perimeter ${perimeter} ${units}`), `the perimeter reads ${perimeter}: ${text}`);
  await click(250, 300);
  const length = String(Number((300 / per).toFixed(2)));
  await eventually(async () => (await label.innerText()).includes(`Length ${length} ${units}`), { message: `the line's length reads ${length}` });
  await ctx.page.keyboard.press('Escape');
});
