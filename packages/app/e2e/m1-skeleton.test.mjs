// M1 end-to-end: the open app follows hand edits to the bundle, and its own edits are autosaved.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';

let ctx;
before(async () => {
  ctx = await launchOnDemo();
});
after(async () => {
  await ctx?.close();
});

const thumbs = () => ctx.page.locator('.sidebar .thumb').count();
const readJson = async (path) => JSON.parse(await readFile(join(ctx.deck, path), 'utf8'));
const deckSlides = async () => (await readJson('deck.json')).slides;

test('opens the deck given on the command line', async () => {
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck title' });
  assert.equal(await thumbs(), 4);
  assert.equal(await ctx.page.locator('[data-save-state=saved]').count(), 1);
});

test('a hand edit to a slide file updates the open slide', async () => {
  const slide = await readJson('slides/title.json');
  slide.objects[0].x = 72;
  slide.objects[0].fill = '#aa3333';
  await writeFile(join(ctx.deck, 'slides/title.json'), JSON.stringify(slide)); // terse, not canonical
  const banner = ctx.page.locator('[data-testid=slide-canvas] [data-object-id=banner]');
  await eventually(async () => (await banner.locator('rect').first().getAttribute('x')) === '72', { message: 'banner moved' });
  assert.equal(await banner.locator('rect').first().getAttribute('fill'), '#aa3333');
  // The app does not rewrite a file just because it was not in canonical form.
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(await readFile(join(ctx.deck, 'slides/title.json'), 'utf8'), JSON.stringify(slide));
});

test('adding a slide by hand (slide file, then deck.json) shows it', async () => {
  await writeFile(
    join(ctx.deck, 'slides/added.json'),
    JSON.stringify({ id: 'added', objects: [{ type: 'rect', id: 'hand', x: 10, y: 10, width: 50, height: 50 }] }),
  );
  const deck = await readJson('deck.json');
  deck.slides.splice(1, 0, 'added');
  await writeFile(join(ctx.deck, 'deck.json'), JSON.stringify(deck, null, 2));
  await eventually(async () => (await thumbs()) === 5, { message: '5 thumbnails' });
  assert.equal(await ctx.page.locator('.sidebar .thumb').nth(1).getAttribute('data-slide-id'), 'added');
});

test('a broken file keeps the last good deck and shows an error until fixed', async () => {
  const good = await readFile(join(ctx.deck, 'slides/shapes.json'), 'utf8');
  await writeFile(join(ctx.deck, 'slides/shapes.json'), '{ "id": "shapes", "objects": [ ');
  await ctx.page.locator('.badge-error').waitFor();
  assert.equal(await thumbs(), 5);
  await writeFile(join(ctx.deck, 'slides/shapes.json'), good);
  await ctx.page.locator('.badge-error').waitFor({ state: 'detached' });
});

test('ribbon commands autosave, and undo/redo write back', async () => {
  await ctx.page.locator('.sidebar .thumb').first().click();
  await ctx.page.locator('[data-command="slide.new"]').click();
  await eventually(async () => (await deckSlides()).length === 6, { message: 'new slide saved' });
  const added = (await deckSlides())[1];
  assert.ok(added && added !== 'added', 'new slide goes after the current one');
  await ctx.page.locator('.canvas').click({ position: { x: 5, y: 5 } });
  await ctx.page.keyboard.press('Control+Z');
  await eventually(async () => (await deckSlides()).length === 5, { message: 'undo saved' });
  await ctx.page.keyboard.press('Control+Y');
  await eventually(async () => (await deckSlides()).length === 6, { message: 'redo saved' });
  // Redo shows the slide it brought back.
  // The save can land before the canvas switches slides, so wait for the canvas too.
  await eventually(
    async () => (await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id')) === added,
    { message: 'redo shows the slide it brought back' },
  );
  // Our own writes are not reported back as external edits (which would be an undo step).
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(await ctx.page.evaluate(() => window.__combodeckDebug.session.undoLabel), 'New slide');
  await ctx.page.locator('[data-command="slide.delete"]').click();
  await eventually(async () => (await deckSlides()).length === 5, { message: 'delete saved' });
  assert.ok(!(await deckSlides()).includes(added));
});

test('click, shift-click, marquee and Delete select and remove objects', async () => {
  await ctx.page.locator('.sidebar .thumb[data-slide-id=shapes]').click();
  const canvas = ctx.page.locator('[data-testid=slide-canvas]');
  await canvas.locator('[data-object-id=box-a]').click();
  assert.deepEqual(await selected(), ['box-a']);
  // box-c has no fill: it is picked on its outline, not its empty middle.
  await canvas.locator('[data-object-id=box-c]').click({ modifiers: ['Shift'], position: { x: 4, y: 20 } });
  assert.deepEqual((await selected()).sort(), ['box-a', 'box-c']);
  // Marquee from the slide's top-left corner to its bottom-right selects everything.
  const box = await canvas.boundingBox();
  await ctx.page.mouse.move(box.x + 2, box.y + 2);
  await ctx.page.mouse.down();
  await ctx.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await ctx.page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, { steps: 4 });
  await ctx.page.mouse.up();
  assert.deepEqual((await selected()).sort(), ['box-a', 'box-b', 'box-c']);
  await canvas.locator('[data-object-id=box-b]').click();
  await ctx.page.keyboard.press('Delete');
  await eventually(async () => (await readJson('slides/shapes.json')).objects.length === 2, { message: 'delete saved' });
  await ctx.page.keyboard.press('Control+Z');
  await eventually(async () => (await readJson('slides/shapes.json')).objects.length === 3, { message: 'undo saved' });
});

test('the properties panel edits position in document units', async () => {
  const canvas = ctx.page.locator('[data-testid=slide-canvas]');
  await canvas.locator('[data-object-id=box-a]').click();
  const x = ctx.page.getByLabel('X', { exact: true });
  assert.equal(await x.inputValue(), '1.667'); // 120 pt in inches, shown to 3 decimals
  await x.fill('2');
  await x.press('Enter');
  await eventually(async () => (await readJson('slides/shapes.json')).objects[0].x === 144, { message: 'x saved' });
});

test('slides reorder by drag and drop', async () => {
  const first = ctx.page.locator('.sidebar .thumb').first();
  const last = ctx.page.locator('.sidebar .thumb').last();
  const before = await deckSlides();
  await first.dragTo(last, { targetPosition: { x: 20, y: 60 } });
  await eventually(async () => (await deckSlides()).at(-1) === before[0], { message: 'reorder saved' });
});

test('Ctrl+wheel zooms the canvas', async () => {
  const before = await ctx.page.getByTestId('zoom-value').textContent();
  const box = await ctx.page.locator('.canvas').boundingBox();
  await ctx.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await ctx.page.keyboard.down('Control');
  await ctx.page.mouse.wheel(0, -400);
  await ctx.page.keyboard.up('Control');
  await eventually(async () => (await ctx.page.getByTestId('zoom-value').textContent()) !== before, { message: 'zoom' });
  if (process.env.COMBODECK_E2E_SHOTS) {
    await ctx.page.locator('[data-command="view.zoomFit"], .zoom .fit').first().click();
    await ctx.page.screenshot({ path: join(process.env.COMBODECK_E2E_SHOTS, 'm1.png') });
  }
});

async function selected() {
  return ctx.page.locator('.selection-overlay [data-selected-id]').evaluateAll((els) => els.map((e) => e.dataset.selectedId));
}
