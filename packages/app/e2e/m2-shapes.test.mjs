// M2 end-to-end: drawing, handles, the transform panel, arranging, and exact geometry in PDF.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

const MM = 72 / 25.4;
let ctx;
before(async () => {
  ctx = await launchOnDemo();
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.close();
});

const readSlide = async (id) => JSON.parse(await readFile(join(ctx.deck, 'slides', `${id}.json`), 'utf8'));
const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const selection = () => ctx.page.evaluate(() => window.__combodeckDebug.state().selection);
const canvasBox = () => ctx.page.getByTestId('slide-canvas').boundingBox();
const zoom = () => ctx.page.evaluate(() => window.__combodeckDebug.state().zoom);

/** Screen position of slide point (x, y) in points. */
async function screen(x, y) {
  const box = await canvasBox();
  const k = (96 / 72) * (await zoom());
  return { x: box.x + x * k, y: box.y + y * k };
}

async function drag(from, to, { steps = 8, shift = false } = {}) {
  const m = ctx.page.mouse;
  if (shift) await ctx.page.keyboard.down('Shift');
  await m.move(from.x, from.y);
  await m.down();
  await m.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps });
  await m.move(to.x, to.y, { steps });
  await m.up();
  if (shift) await ctx.page.keyboard.up('Shift');
}

async function newSlide() {
  await ctx.page.getByRole('tab', { name: 'Home' }).click();
  await ctx.page.locator('[data-command="slide.new"]').click();
  return ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id');
}

async function objectsOn(slideId) {
  return (await doc()).slides.find((s) => s.id === slideId).objects;
}

test('draws a rectangle, an ellipse and an arrow by dragging', async () => {
  const slide = await newSlide();
  await ctx.page.getByRole('tab', { name: 'Draw' }).click();
  await ctx.page.locator('[data-command="insert.rect"]').click();
  await drag(await screen(100, 100), await screen(300, 200));
  await ctx.page.locator('[data-command="insert.ellipse"]').click();
  await drag(await screen(400, 100), await screen(500, 160), { shift: true }); // shift: a circle
  await ctx.page.locator('[data-command="insert.arrow"]').click();
  await drag(await screen(100, 400), await screen(400, 410), { shift: true }); // shift: snaps to 0°
  const [rect, circle, arrow] = await objectsOn(slide);
  assert.equal(rect.type, 'rect');
  assert.ok(Math.abs(rect.width - 200) < 1.5 && Math.abs(rect.height - 100) < 1.5, JSON.stringify(rect));
  assert.equal(circle.type, 'ellipse');
  assert.ok(Math.abs(circle.width - circle.height) < 1e-9);
  assert.equal(arrow.type, 'line');
  assert.equal(arrow.endArrow, 'triangle');
  assert.ok(Math.abs(arrow.y2 - arrow.y1) < 1e-6, 'snapped horizontal');
  assert.deepEqual(await selection(), [arrow.id]);
  await eventually(async () => (await readSlide(slide)).objects.length === 3, { message: 'saved' });
});

test('moves, resizes and rotates with the mouse, one undo step each', async () => {
  const slide = await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id');
  const before = (await objectsOn(slide))[0];
  // Move the rectangle by (50, 20) pt.
  await drag(await screen(150, 150), await screen(200, 170));
  let rect = (await objectsOn(slide))[0];
  assert.ok(Math.abs(rect.x - before.x - 50) < 1 && Math.abs(rect.y - before.y - 20) < 1, JSON.stringify(rect));
  // Resize from the bottom-right handle: the top-left stays put.
  const br = ctx.page.locator('[data-handle="1,1"]');
  const hb = await br.boundingBox();
  const k = (96 / 72) * (await zoom());
  await drag({ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }, { x: hb.x + hb.width / 2 + 40 * k, y: hb.y + hb.height / 2 + 30 * k });
  const resized = (await objectsOn(slide))[0];
  assert.ok(Math.abs(resized.x - rect.x) < 1e-6 && Math.abs(resized.width - rect.width - 40) < 1, JSON.stringify(resized));
  // Rotate with Shift: snaps to a multiple of 15°.
  const knob = await ctx.page.locator('[data-handle="rotate"]').boundingBox();
  const c = await screen(resized.x + resized.width / 2, resized.y + resized.height / 2);
  await drag({ x: knob.x + knob.width / 2, y: knob.y + knob.height / 2 }, { x: c.x + 200, y: c.y - 120 }, { shift: true });
  rect = (await objectsOn(slide))[0];
  assert.ok(rect.rotation !== 0 && Math.abs(rect.rotation / 15 - Math.round(rect.rotation / 15)) < 1e-9, String(rect.rotation));
  // Undo walks back rotate, resize, move as single steps.
  await ctx.page.keyboard.press('Control+Z');
  assert.equal((await objectsOn(slide))[0].rotation, 0);
  await ctx.page.keyboard.press('Control+Z');
  assert.equal((await objectsOn(slide))[0].width, before.width);
  await ctx.page.keyboard.press('Control+Z');
  assert.equal((await objectsOn(slide))[0].x, before.x);
  await ctx.page.keyboard.press('Control+Y');
  await ctx.page.keyboard.press('Control+Y');
  await ctx.page.keyboard.press('Control+Y');
});

test('arrow keys nudge the selection', async () => {
  const slide = await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id');
  await ctx.page.getByTestId('slide-canvas').locator('[data-object-id]').first().click();
  const x0 = (await objectsOn(slide))[0].x;
  await ctx.page.keyboard.press('ArrowRight');
  await ctx.page.keyboard.press('Shift+ArrowRight');
  assert.ok(Math.abs((await objectsOn(slide))[0].x - x0 - 11) < 1e-9);
});

test('groups, aligns and ungroups from the ribbon', async () => {
  const slide = await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id');
  await ctx.page.keyboard.press('Control+A');
  await ctx.page.getByRole('tab', { name: 'Draw' }).click();
  await ctx.page.locator('[data-command="align.menu"]').click();
  await ctx.page.locator('[data-command="align.left"]').click();
  const objs = await objectsOn(slide);
  const lefts = objs.map((o) => (o.type === 'line' ? Math.min(o.x1, o.x2) : o.x));
  // The rectangle is rotated, so its visual left is its rotated bounds; the others align exactly.
  assert.ok(Math.abs(lefts[1] - lefts[2]) < 1e-9, JSON.stringify(lefts));
  await ctx.page.locator('[data-command="arrange.group"]').click();
  let after = await objectsOn(slide);
  assert.equal(after.length, 1);
  assert.equal(after[0].type, 'group');
  await ctx.page.locator('[data-command="arrange.ungroup"]').click();
  after = await objectsOn(slide);
  assert.deepEqual(after.map((o) => o.type), ['rect', 'ellipse', 'line']);
  assert.equal((await selection()).length, 3);
});

test('builds a 25.4 × 10 mm rectangle with a 0.1 mm stroke that measures exactly in PDF', async () => {
  const slide = await newSlide();
  await ctx.page.getByRole('tab', { name: 'View', exact: true }).click();
  await ctx.page.locator('.ribbon [role=group][aria-label="Units"] select').selectOption('mm');
  await ctx.page.getByRole('tab', { name: 'Draw' }).click();
  await ctx.page.locator('[data-command="insert.rect"]').click();
  await drag(await screen(100, 100), await screen(200, 150));
  // The Format panel's Position and size, top-left reference point, values in mm (the ribbon has the same fields).
  const panel = ctx.page.locator('.properties');
  await panel.getByLabel('Reference 0,0', { exact: true }).click();
  const set = async (label, value) => {
    const f = panel.getByLabel(label, { exact: true });
    await f.fill(String(value));
    await f.press('Enter');
  };
  await set('X', 30);
  await set('Y', 40);
  await set('W', 25.4);
  await set('H', 10);
  await ctx.page.getByRole('button', { name: 'Fill color', exact: true }).click();
  await ctx.page.getByRole('button', { name: 'No fill' }).click();
  await ctx.page.getByLabel('Stroke unit').selectOption('mm');
  await set('Width', 0.1);
  const [rect] = await objectsOn(slide);
  assert.ok(Math.abs(rect.x - 30 * MM) < 1e-9 && Math.abs(rect.width - 25.4 * MM) < 1e-9, JSON.stringify(rect));
  assert.ok(Math.abs(rect.stroke.width - 0.1 * MM) < 1e-9);

  const out = join(ctx.deck, '..', 'm2.pdf');
  const written = await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  assert.equal(written, out);
  const pages = await measurePdf(out);
  const deck = await doc();
  assert.equal(pages.length, deck.slides.length);
  const index = deck.slides.findIndex((s) => s.id === slide);
  const page = pages[index];
  assert.ok(Math.abs(page.width - 960) < 1e-3 && Math.abs(page.height - 540) < 1e-3, `${page.width}×${page.height}`);
  const found = page.strokes.find((s) => Math.abs(s.w - 25.4 * MM) < 0.5 && Math.abs(s.h - 10 * MM) < 0.5);
  assert.ok(found, JSON.stringify(page.strokes));
  const report = JSON.stringify({ found, strokes: page.strokes, rect });
  const tol = 0.01 * MM; // 0.01 mm
  for (const [got, want] of [
    [found.x, 30 * MM],
    [found.y, 40 * MM],
    [found.w, 25.4 * MM],
    [found.h, 10 * MM],
    [found.lineWidth, 0.1 * MM],
  ]) {
    assert.ok(Math.abs(got - want) <= tol, `got ${got / MM} mm, want ${want / MM} mm\n${report}`);
  }
  assert.equal(page.images, 0, 'vector, no raster images');
});

test('a custom slide size is exact in PDF', async () => {
  await ctx.page.getByRole('tab', { name: 'Home' }).click();
  await ctx.page.locator('[data-command="design.slideSize"]').click();
  await ctx.page.getByLabel('Slide width').fill('841');
  await ctx.page.getByLabel('Slide height').fill('1189');
  await ctx.page.getByRole('button', { name: 'OK' }).click();
  const out = join(ctx.deck, '..', 'a0.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const [page] = await measurePdf(out);
  assert.ok(Math.abs(page.width - 841 * MM) < 0.01 * MM && Math.abs(page.height - 1189 * MM) < 0.01 * MM, `${page.width / MM}×${page.height / MM} mm`);
  if (process.env.COMBODECK_E2E_SHOTS) {
    await ctx.page.keyboard.press('Control+Z');
    await ctx.page.screenshot({ path: join(process.env.COMBODECK_E2E_SHOTS, 'm2.png') });
  }
});
