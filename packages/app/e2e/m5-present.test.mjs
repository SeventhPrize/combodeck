// M5 end-to-end: the slide show (F5 / Shift+F5, keyboard and click navigation, counter, end
// screen, Esc, full screen, editing keys blocked) and PNG export at a chosen resolution.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';
import { decodePng } from './png.mjs';

let ctx;
let page;

before(async () => {
  ctx = await launchOnDemo();
  page = ctx.page;
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.close();
});

const show = () => page.getByTestId('presenter');
const index = async () => Number(await show().getAttribute('data-index'));
const fullScreen = () => ctx.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
const objectCount = () => page.evaluate(() => window.__combodeckDebug.session.deck.slides.reduce((n, s) => n + s.objects.length, 0));

test('F5 presents from the first slide, full screen, and the keys navigate', async () => {
  await page.locator('.sidebar .thumb').nth(2).click();
  await page.keyboard.press('F5');
  await show().waitFor();
  assert.equal(await index(), 0);
  await eventually(fullScreen, { message: 'full screen' });
  assert.equal(await show().getByTestId('presenter-counter').textContent(), '1 / 4');
  // The title slide's objects are drawn.
  assert.ok((await show().locator('[data-object-id]').count()) > 0);

  await page.keyboard.press('ArrowRight');
  assert.equal(await index(), 1);
  await page.keyboard.press('Space');
  assert.equal(await index(), 2);
  await page.keyboard.press('PageUp');
  assert.equal(await index(), 1);
  await show().click();
  assert.equal(await index(), 2);
  await page.keyboard.press('End'); // not a show key any more (M25)
  assert.equal(await index(), 2);
  await page.keyboard.press('N');
  assert.equal(await index(), 3);
  await page.keyboard.press('ArrowRight');
  assert.equal(await index(), 4);
  await assert.doesNotReject(show().getByText('End of slide show').waitFor());
  await page.keyboard.press('ArrowRight'); // stays on the end screen
  assert.equal(await index(), 4);
  await page.keyboard.press('Home'); // nor this
  assert.equal(await index(), 4);
  await page.keyboard.press('P');
  assert.equal(await index(), 3);

  // Editing keys do nothing while presenting.
  const before = await objectCount();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  assert.equal(await objectCount(), before);

  await page.keyboard.press('Escape');
  await show().waitFor({ state: 'detached' });
  await eventually(async () => !(await fullScreen()), { message: 'left full screen' });
});

test('Shift+F5 presents from the current slide', async () => {
  await page.locator('.sidebar .thumb').nth(2).click();
  await page.keyboard.press('Shift+F5');
  await show().waitFor();
  assert.equal(await index(), 2);
  assert.equal(await show().getByTestId('presenter-counter').textContent(), '3 / 4');
  await page.keyboard.press('Escape');
  await show().waitFor({ state: 'detached' });
});

test('Present ▾ starts the show from the beginning', async () => {
  await page.getByRole('button', { name: 'Slide show', exact: true }).click();
  await page.getByRole('menuitem', { name: /From Beginning/ }).click();
  await show().waitFor();
  assert.equal(await index(), 0);
  await page.keyboard.press('Escape');
  await show().waitFor({ state: 'detached' });
});

test('exports every slide as a PNG at the chosen resolution', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'combodeck-png-'));
  try {
    await page.evaluate(() => window.__combodeckDebug.setPngDpi(192));
    const files = await page.evaluate((d) => window.__combodeckDebug.exportPng(d), dir);
    assert.deepEqual(files.map((f) => basename(f)), [1, 2, 3, 4].map((i) => `ComboDeck demo-0${i}.png`));
    const shapes = decodePng(await readFile(files[2]));
    // 960 × 540 pt at 192 dpi: 2560 × 1440 px.
    assert.equal(shapes.width, 2560);
    assert.equal(shapes.height, 1440);
    // Not blank: more than one colour on the shapes slide.
    const colours = new Set();
    for (let y = 0; y < shapes.height; y += 40) for (let x = 0; x < shapes.width; x += 40) colours.add(shapes.pixel(x, y).join());
    assert.ok(colours.size > 3, `only ${colours.size} colours`);

    await page.evaluate(() => window.__combodeckDebug.setPngDpi(96));
    const small = await page.evaluate((d) => window.__combodeckDebug.exportPng(d), dir);
    const first = decodePng(await readFile(small[0]));
    assert.equal(first.width, 1280);
    assert.equal(first.height, 720);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

