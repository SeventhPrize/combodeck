// M4 end-to-end: a live picture follows its file (never showing a broken or half-written image),
// badges a missing source, freezes, converts to static, exports to PDF, and reopens from its
// snapshot when the source is gone.
import assert from 'node:assert/strict';
import { mkdir, open, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOn, launchOnDemo } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';
import { solidPng } from './png.mjs';

let ctx;
let page;
let fig;
let slide;
let picId;

before(async () => {
  ctx = await launchOnDemo();
  page = ctx.page;
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  fig = join(ctx.deck, '..', 'figs', 'loss.png');
  await mkdir(join(ctx.deck, '..', 'figs'), { recursive: true });
  // Count image decode failures anywhere in the page: a live picture must never show a broken one.
  await page.evaluate(() => {
    window.__brokenImages = 0;
    document.addEventListener('error', (e) => e.target instanceof HTMLImageElement && window.__brokenImages++, true);
  });
});
after(async () => {
  await ctx?.close();
});

const doc = () => page.evaluate(() => window.__combodeckDebug.session.deck);
const pic = async () => (await doc()).slides.find((s) => s.id === slide).objects.find((o) => o.id === picId);
const img = () => page.locator(`[data-testid=slide-canvas] [data-object-id="${picId}"] img`);
const shownWidth = () => img().evaluate((el) => (el.complete ? el.naturalWidth : -1)).catch(() => -2);
const badge = () => page.locator(`[data-testid=slide-canvas] [data-object-id="${picId}"] .cd-picture-badge`);

/** Write a file slowly, in two halves with a pause, like a plotting script mid-save. */
async function slowWrite(path, bytes, pauseMs = 400) {
  const f = await open(path, 'w');
  const half = Math.floor(bytes.length / 2);
  await f.write(bytes.subarray(0, half));
  await f.sync();
  await new Promise((r) => setTimeout(r, pauseMs));
  await f.write(bytes.subarray(half));
  await f.close();
}

test('inserts a live picture sized to the image, with a snapshot in the bundle', async () => {
  await writeFile(fig, solidPng(200, 100, [200, 30, 30]));
  await page.locator('[data-command="slide.new"]').click();
  slide = await page.getByTestId('slide-canvas').getAttribute('data-slide-id');
  picId = await page.evaluate((p) => window.__combodeckDebug.insertPicture(true, p), fig);
  assert.ok(picId);
  const o = await pic();
  assert.deepEqual(o.live, { path: '../figs/loss.png', frozen: false });
  assert.equal(o.width / o.height, 2);
  await eventually(async () => (await shownWidth()) === 200, { message: 'image shown' });
  assert.match(await img().getAttribute('src'), /^combodeck:\/\/live\//);
  await eventually(async () => {
    const snap = await readFile(join(ctx.deck, 'snapshots', `${picId}.png`)).catch(() => null);
    return snap?.equals(await readFile(fig));
  }, { message: 'snapshot written' });
  assert.equal(await page.getByTestId('picture-status').textContent(), 'Up to date');
});

test('follows rewrites of the file, including slow half-written ones', async () => {
  await slowWrite(fig, solidPng(300, 100, [30, 160, 60]));
  await eventually(async () => (await shownWidth()) === 300, { message: 'second version' });
  await slowWrite(fig, solidPng(320, 100, [30, 60, 160]), 600);
  await eventually(async () => (await shownWidth()) === 320, { message: 'third version' });
  assert.equal(await page.evaluate(() => window.__brokenImages), 0);
  // A refresh is not an undo step.
  assert.notEqual(await page.evaluate(() => window.__combodeckDebug.state().undoLabel), undefined);
});

test('badges a missing source and keeps the last good image', async () => {
  await rm(fig);
  await badge().waitFor();
  assert.equal(await badge().textContent(), 'Missing');
  assert.equal(await shownWidth(), 320);
  await writeFile(fig, solidPng(100, 100, [10, 10, 10]));
  await eventually(async () => (await shownWidth()) === 100, { message: 'back' });
  await badge().waitFor({ state: 'detached' });
});

test('freezes and resumes following the file', async () => {
  await page.locator('[data-command="picture.freeze"]').click();
  assert.equal((await pic()).live.frozen, true);
  await writeFile(fig, solidPng(50, 50, [250, 200, 0]));
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(await shownWidth(), 100, 'frozen picture did not change');
  await page.locator('[data-command="picture.unfreeze"]').click();
  await eventually(async () => (await shownWidth()) === 50, { message: 'resumed' });
});

test('exports the picture to PDF', async () => {
  const out = join(ctx.deck, '..', 'live.pdf');
  await page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const pages = await measurePdf(out);
  const index = (await doc()).slides.findIndex((s) => s.id === slide);
  assert.equal(pages[index].images, 1);
});

test('reopens from the snapshot when the source is gone', async () => {
  await rm(fig);
  await badge().waitFor();
  await ctx.app.close();
  const again = await launchOn(ctx.deck);
  ctx.app = again.app;
  page = again.page;
  await page.locator(`.sidebar button.thumb[data-slide-id="${slide}"]`).click();
  await eventually(async () => (await shownWidth()) === 50, { message: 'snapshot shown' });
  assert.match(await img().getAttribute('src'), /^combodeck:\/\/bundle\/snapshots\//);
  await badge().waitFor();
});

test('converts a live picture to a static one, and inserts static pictures', async () => {
  await page.locator(`[data-testid=slide-canvas] [data-object-id="${picId}"]`).click();
  await page.locator('[data-command="picture.makeStatic"]').click();
  await eventually(async () => (await pic()).src === `assets/${picId}.png`, { message: 'static' });
  assert.equal((await pic()).live, undefined);
  assert.ok((await readFile(join(ctx.deck, 'assets', `${picId}.png`))).length > 0);
  await eventually(async () => (await img().getAttribute('src'))?.startsWith('combodeck://bundle/assets/'), { message: 'static src' });
  assert.equal(await badge().count(), 0);

  await writeFile(fig, solidPng(40, 30, [0, 0, 0]));
  const id = await page.evaluate((p) => window.__combodeckDebug.insertPicture(false, p), fig);
  const o = (await doc()).slides.find((s) => s.id === slide).objects.find((x) => x.id === id);
  assert.equal(o.src, 'assets/loss.png');
  assert.ok((await readFile(join(ctx.deck, 'assets', 'loss.png'))).equals(await readFile(fig)));
});
