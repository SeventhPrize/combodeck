// M10 end-to-end: polygon, freeform and scribble tools; editing a path's points and rounding a
// corner; a connector attached to two shapes follows when one moves; cropping a picture with its
// handles; a clipping mask; a PDF figure shown through its SVG snapshot; ruler guides, the grid
// and the nudge distance; a poster size preset.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { solidPng } from './png.mjs';

const hasPdftocairo = spawnSync('pdftocairo', ['-v'], { timeout: 30000 }).error === undefined;

/** A one-page PDF (200 × 100 pt) with a filled rectangle; offsets computed so the xref is exact. */
function tinyPdf() {
  const content = '0.8 0.1 0.1 rg 20 20 160 60 re f\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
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
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, tool: s.tool };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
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

async function click(x, y) {
  const p = await screen(x, y);
  await ctx.page.mouse.click(p.x, p.y);
}

async function newSlide() {
  await tab('Home');
  await cmd('slide.new');
  slide = await canvas().getAttribute('data-slide-id');
}

test('draws a regular polygon, a freeform path and a scribble', async () => {
  await newSlide();
  await tab('Insert');
  await ctx.page.getByLabel('Polygon sides').selectOption('5');
  await cmd('insert.polygon');
  await drag(await screen(100, 100), await screen(250, 250));
  let all = await objects();
  const poly = all.at(-1);
  assert.equal(poly.type, 'path');
  assert.equal(poly.points.length, 5);
  assert.equal(poly.closed, true);

  // Freeform: click points; a click on the first closes the shape.
  await cmd('insert.freeform');
  await click(400, 100);
  await click(550, 120);
  await click(480, 250);
  await click(400.5, 100.5);
  await eventually(async () => (await objects()).length === all.length + 1, { message: 'freeform added' });
  all = await objects();
  const free = all.at(-1);
  assert.equal(free.type, 'path');
  assert.equal(free.points.length, 3);
  assert.equal(free.closed, true);

  // Scribble: a freehand drag, simplified to an open path.
  await cmd('insert.scribble');
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push(await screen(600 + i * 10, 300 + 40 * Math.sin(i / 3)));
  const m = ctx.page.mouse;
  await m.move(pts[0].x, pts[0].y);
  await m.down();
  for (const p of pts.slice(1)) await m.move(p.x, p.y, { steps: 2 });
  await m.up();
  await eventually(async () => (await objects()).length === all.length + 1, { message: 'scribble added' });
  const scribble = (await objects()).at(-1);
  assert.equal(scribble.type, 'path');
  assert.equal(scribble.closed, false);
  assert.ok(scribble.points.length >= 3 && scribble.points.length < 21, `simplified: ${scribble.points.length} points`);
});

test('edits a path: drags a vertex, adds a point and rounds a corner', async () => {
  const id = await addObject({ type: 'path', points: [{ x: 100, y: 320 }, { x: 300, y: 320 }, { x: 300, y: 480 }, { x: 100, y: 480 }], fill: '#4a90d9' });
  // A closed path holds text on double-click; its points are edited from the panel.
  const p0 = await screen(200, 400);
  await ctx.page.mouse.click(p0.x, p0.y);
  await ctx.page.getByRole('button', { name: 'Edit points' }).click();
  await eventually(async () => (await state()).editingId === id, { message: 'points mode' });
  assert.equal(await ctx.page.getByTestId('path-points').locator('[data-handle^="v:"]').count(), 4);

  // Drag vertex 1 to the right.
  const h = await ctx.page.locator('[data-handle="v:1"]').boundingBox();
  await drag({ x: h.x + h.width / 2, y: h.y + h.height / 2 }, await screen(340, 320));
  let o = await object(id);
  assert.ok(Math.abs(o.points[1].x - 340) < 1, `moved to ${o.points[1].x}`);

  // Double-click the bottom edge: a new point there.
  const e = await screen(200, 479);
  await ctx.page.mouse.dblclick(e.x, e.y);
  await eventually(async () => (await object(id)).points.length === 5, { message: 'point added' });

  // Round the selected corner from the panel (the new point is selected).
  const corner = ctx.page.locator('.path-section input').last();
  await corner.fill('0.25');
  await corner.press('Enter');
  o = await object(id);
  assert.equal(o.points.filter((q) => q.r).length, 1);
  assert.ok(Math.abs(o.points.find((q) => q.r).r - 18) < 0.01, 'quarter inch radius');
  await ctx.page.keyboard.press('Escape');
});

test('a connector attaches to two shapes and follows when one moves', async () => {
  await newSlide();
  const a = await addObject({ type: 'rect', x: 100, y: 100, width: 120, height: 80 });
  const b = await addObject({ type: 'rect', x: 500, y: 300, width: 120, height: 80 });
  await tab('Insert');
  await cmd('insert.elbow');
  await drag(await screen(210, 140), await screen(510, 340));
  const c = (await objects()).at(-1);
  assert.equal(c.type, 'connector');
  assert.equal(c.routing, 'elbow');
  assert.equal(c.from?.object, a);
  assert.equal(c.to?.object, b);
  assert.ok(c.points.length >= 3, 'elbow route');
  await exec('object.move', { slide, ids: [b], dx: 0, dy: 100 });
  const moved = await object(c.id);
  const end = moved.points.at(-1);
  assert.ok(end.y >= 400 && end.y <= 480, `end follows the shape: ${JSON.stringify(end)}`);
});

test('crops a picture with its handles, keeping the image in place', async () => {
  await newSlide();
  const file = join(tmp, 'photo.png');
  await writeFile(file, solidPng(400, 200, [30, 120, 200]));
  const id = await ctx.page.evaluate((p) => window.__combodeckDebug.insertPicture(false, p), file);
  await exec('object.setFrame', { slide, id, x: 100, y: 100, width: 400, height: 200 });
  const c = await screen(300, 200);
  await ctx.page.mouse.dblclick(c.x, c.y);
  await eventually(async () => (await ctx.page.getByTestId('crop-frame').count()) === 1, { message: 'crop mode' });
  const h = await ctx.page.locator('[data-handle="crop:1,0.5"]').boundingBox();
  await drag({ x: h.x + h.width / 2, y: h.y + h.height / 2 }, await screen(300, 200));
  const o = await object(id);
  assert.ok(Math.abs(o.crop.right - 0.5) < 0.01, `crop ${JSON.stringify(o.crop)}`);
  assert.ok(Math.abs(o.width - 200) < 1 && Math.abs(o.x - 100) < 0.01, 'box trimmed on the right');
  // The image inside is drawn at twice the box width.
  const img = canvas().locator(`[data-object-id="${id}"] img`);
  const [ib, bb] = [await img.boundingBox(), await canvas().locator(`[data-object-id="${id}"]`).boundingBox()];
  assert.ok(Math.abs(ib.width / bb.width - 2) < 0.02, 'image keeps its scale');
  await ctx.page.keyboard.press('Escape');
  assert.equal((await state()).editingId, null);
  // The panel field un-crops it.
  await ctx.page.keyboard.press('Escape');
  await canvas().locator(`[data-object-id="${id}"]`).click();
  const right = ctx.page.getByLabel('Crop right');
  await right.fill('0');
  await right.press('Enter');
  const back = await object(id);
  assert.equal(back.crop, undefined);
  assert.ok(Math.abs(back.width - 400) < 0.5);
});

test('makes and releases a clipping mask', async () => {
  await newSlide();
  const a = await addObject({ type: 'rect', x: 100, y: 100, width: 400, height: 200, fill: '#cc3333' });
  const m = await addObject({ type: 'ellipse', x: 200, y: 100, width: 200, height: 200, fill: '#33cc33' });
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('edit.selectAll'));
  assert.deepEqual((await state()).selection.sort(), [a, m].sort());
  await tab('Home');
  await cmd('arrange.clip');
  const g = (await objects()).at(-1);
  assert.equal(g.type, 'group');
  assert.equal(g.clip, true);
  assert.equal(await canvas().locator(`[data-clip="${m}"]`).count(), 1);
  // The group's frame is the mask's.
  await eventually(async () => (await ctx.page.locator(`[data-selected-id="${g.id}"]`).count()) === 1, { message: 'group selected' });
  await cmd('arrange.releaseClip');
  assert.equal((await object(g.id)).clip, undefined);
  assert.equal(await canvas().locator('[data-clip]').count(), 0);
});

test('shows a PDF figure through an SVG snapshot', { skip: !hasPdftocairo && 'pdftocairo not installed' }, async () => {
  await newSlide();
  const file = join(tmp, 'figure.pdf');
  await writeFile(file, tinyPdf());
  const id = await ctx.page.evaluate((p) => window.__combodeckDebug.insertPicture(true, p), file);
  assert.ok(id);
  const o = await object(id);
  assert.equal(o.width / o.height, 2, 'sized from the page');
  await eventually(async () => (await readdir(join(ctx.deck, 'snapshots')).catch(() => [])).includes(`${id}.svg`), { message: 'svg snapshot', timeout: 15000 });
  await eventually(async () => ((await canvas().locator(`[data-object-id="${id}"] img`).getAttribute('src')) ?? '').startsWith('combodeck://live/'), {
    message: 'figure shown',
    timeout: 15000,
  });
  // A page that does not exist: the last good render stays, with a problem shown.
  await exec('object.update', { slide, id, props: { live: { path: o.live.path, frozen: false, page: 3 } } });
  await eventually(async () => (await ctx.page.getByTestId('picture-message').count()) === 1, { message: 'problem shown', timeout: 15000 });
  assert.ok(((await canvas().locator(`[data-object-id="${id}"] img`).getAttribute('src')) ?? '').length > 0, 'still showing the figure');
});

test('ruler guides and the grid snap moves; arrow keys nudge by the set distance', async () => {
  await newSlide();
  await tab('View');
  await cmd('view.guideV');
  assert.deepEqual((await doc()).guides, { x: [480], y: [] });
  // Away from the slide's centre line, so the snap below is the guide's.
  await exec('deck.setGuides', { x: [600] });
  await cmd('view.grid');
  assert.equal(await ctx.page.getByTestId('grid').count(), 1);

  // A shape dragged near the guide lines its left edge up with it.
  const r = await addObject({ type: 'rect', x: 300, y: 300, width: 80, height: 60 });
  await drag(await screen(340, 330), await screen(340 + 297, 330 + 40));
  let o = await object(r);
  assert.equal(o.x, 600, `snapped to the guide: ${o.x}`);

  // Drag the guide off the slide: it goes.
  const g = await ctx.page.locator('[data-guide="x:0"]').boundingBox();
  await drag({ x: g.x + g.width / 2, y: g.y + 20 }, { x: 2, y: g.y + 20 });
  assert.equal((await doc()).guides, undefined);

  // Snap to grid (0.5 in = 36 pt).
  await cmd('view.snapGrid');
  await drag(await screen(640, 380), await screen(640 - 63, 380 + 31));
  o = await object(r);
  assert.ok([o.x, o.x + 40, o.x + 80].some((v) => Math.abs(v % 36) < 1e-9), `on the grid: ${o.x}`);

  // Nudge distance 0.1 in = 7.2 pt.
  const nudge = ctx.page.getByLabel('Arrow keys move');
  await nudge.fill('0.1');
  await nudge.press('Enter');
  assert.equal((await doc()).nudge, 7.2);
  await canvas().locator(`[data-object-id="${r}"]`).click();
  const x0 = (await object(r)).x;
  await ctx.page.keyboard.press('ArrowRight');
  assert.ok(Math.abs((await object(r)).x - x0 - 7.2) < 1e-9);
});

test('poster presets set the slide size', async () => {
  await tab('Design');
  await cmd('design.customSize');
  await ctx.page.getByLabel('Size preset').selectOption('A0');
  await ctx.page.getByRole('button', { name: 'OK' }).click();
  const size = (await doc()).slideSize;
  assert.ok(Math.abs(size.width - (841 * 72) / 25.4) < 0.01 && Math.abs(size.height - (1189 * 72) / 25.4) < 0.01, JSON.stringify(size));
});
