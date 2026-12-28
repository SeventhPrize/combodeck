// Ribbon redesign (decision 0034): the tabs, the header's Save ▾ and Present ▾ menus, Align ▾, the
// Style group, star points, one Release for clips and masks, and the Slide Size dialog's presets.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';

let ctx;
let page;

before(async () => {
  ctx = await launchOnDemo();
  page = ctx.page;
});
after(async () => {
  await ctx?.close();
});

const exec = (id, args) => page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const deck = () => page.evaluate(() => window.__combodeckDebug.session.deck);
const slideId = () => page.evaluate(() => window.__combodeckDebug.state().currentSlideId);
const select = (ids) => page.evaluate((i) => window.__combodeckDebug.select(i), ids);
const objectsOn = async (id) => (await deck()).slides.find((s) => s.id === id).objects;
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();

const tabNames = () => page.locator('.ribbon-tabs').getByRole('tab').allTextContents();
const activeTab = () => page.locator('.ribbon-tabs [role=tab][aria-selected=true]').textContent();

test('the tabs are Home, Draw, Insert, Review and View; Table joins them for a table', async () => {
  assert.deepEqual(await tabNames(), ['Home', 'Draw', 'Insert', 'Review', 'View']);
  assert.equal(await page.locator('.ribbon [data-command="edit.cut"]').count(), 1, 'the clipboard is in the header only');
  // The native menu bar is gone.
  const menu = await ctx.app.evaluate(({ Menu }) => Menu.getApplicationMenu());
  assert.equal(menu, null);

  // A selected table adds the Table tab at the end; it goes when the table is deselected.
  const slide = await slideId();
  const { id } = await exec('object.add', { slide, object: { type: 'table', x: 40, y: 300, width: 200, data: [['a', 'b'], ['1', '2']] } });
  await select([id]);
  await eventually(async () => (await tabNames()).join() === 'Home,Draw,Insert,Review,View,Table', { message: 'Table tab shown' });
  await select([]);
  await eventually(async () => (await tabNames()).join() === 'Home,Draw,Insert,Review,View', { message: 'Table tab gone' });
  await exec('object.delete', { slide, ids: [id] });
});

test('Ctrl+Tab and Ctrl+Shift+Tab step through the tabs, wrapping at the ends', async () => {
  await tab('Home');
  await page.locator('main.canvas').focus();
  await page.keyboard.press('Control+Tab');
  await eventually(async () => (await activeTab()) === 'Draw', { message: 'next tab' });
  await page.keyboard.press('Control+Shift+Tab');
  await page.keyboard.press('Control+Shift+Tab');
  await eventually(async () => (await activeTab()) === 'View', { message: 'wrapped to the last tab' });
  await page.keyboard.press('Control+Tab');
  await eventually(async () => (await activeTab()) === 'Home', { message: 'wrapped to the first tab' });
});

test('File ▾ holds the file commands and Present ▾ the slide show ones', async () => {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'File' });
  const items = await menu.getByRole('menuitem').allTextContents();
  for (const name of ['Save As', 'Save as Folder', 'Save a Copy', 'New Window', 'Open', 'Show Deck Folder', 'Export PDF', 'Export Vector File', 'Export Print Sheet']) assert.ok(items.some((t) => t.startsWith(name)), `${name} in ${items}`);
  assert.ok(!items.some((t) => t.includes('…')), `no ellipses: ${items}`);
  assert.equal(await menu.getByRole('switch', { name: 'AutoSave' }).count(), 1);
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Slide show', exact: true }).click();
  const show = await page.getByRole('menu', { name: 'Slide show' }).getByRole('menuitem').allTextContents();
  assert.equal(show.length, 3);
  assert.ok(show[2].startsWith('Presenter View'), show.join());
  await page.keyboard.press('Escape');
});

test('Draw: Align ▾ aligns, and Style sets the fill and outline of the selection', async () => {
  const first = await slideId();
  await tab('Home');
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  await page.getByRole('menuitem', { name: 'Blank' }).click();
  await eventually(async () => (await slideId()) !== first, { message: 'new blank slide' });
  const slide = await slideId();
  await exec('object.add', { slide, object: { type: 'rect', x: 100, y: 100, width: 80, height: 60 } });
  await exec('object.add', { slide, object: { type: 'rect', x: 220, y: 160, width: 40, height: 40 } });
  const [a, b] = await objectsOn(slide);
  await select([a.id, b.id]);
  await tab('Draw');
  await page.locator('[data-command="align.menu"]').click();
  await page.getByRole('dialog', { name: 'Align and distribute' }).locator('[data-command="align.left"]').click();
  await eventually(async () => (await objectsOn(slide))[1].x === 100, { message: 'aligned left' });

  await page.locator('.rb-style').getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByRole('button', { name: 'No fill' }).click();
  await eventually(async () => (await objectsOn(slide)).every((o) => o.fill === 'none'), { message: 'no fill' });
  const weight = page.getByLabel('Outline weight', { exact: true });
  await weight.fill('3');
  await weight.press('Enter');
  await eventually(async () => (await objectsOn(slide)).every((o) => o.stroke?.width === 3), { message: 'outline weight 3' });
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await eventually(async () => (await objectsOn(slide)).every((o) => o.stroke?.width !== 3), { message: 'one undo step' });
});

test('Draw: a star takes the chosen number of points, and Release undoes a clip', async () => {
  const slide = await slideId();
  await tab('Draw');
  await page.getByLabel('Star points').selectOption('8');
  await page.locator('[data-command="insert.star"]').click();
  const box = await page.getByTestId('slide-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 4 });
  await page.mouse.up();
  await eventually(async () => (await objectsOn(slide)).some((o) => o.kind === 'star' && o.sides === 8), { message: 'eight-point star' });

  const ids = (await objectsOn(slide)).filter((o) => o.type === 'rect').map((o) => o.id);
  await select(ids);
  await page.locator('[data-command="arrange.clip"]').click();
  await eventually(async () => (await objectsOn(slide)).some((o) => o.type === 'group' && o.clip), { message: 'clipped' });
  const group = (await objectsOn(slide)).find((o) => o.type === 'group');
  await select([group.id]);
  await page.locator('[data-command="arrange.release"]').click();
  await eventually(async () => !(await objectsOn(slide)).some((o) => o.type === 'group' && o.clip), { message: 'released' });
});

test('Draw: Position & Size sets the size, and Flip ▾ mirrors the selection', async () => {
  const slide = await slideId();
  const { id } = await exec('object.add', { slide, object: { type: 'shape', kind: 'blockArrow', x: 300, y: 300, width: 120, height: 60 } });
  await select([id]);
  await tab('Draw');
  const group = page.locator('.ribbon [role=group][aria-label="Position & Size"]');
  const w = group.getByLabel('W', { exact: true });
  await w.fill('2');
  await w.press('Enter');
  await eventually(async () => Math.abs((await objectsOn(slide)).find((o) => o.id === id).width - 144) < 1e-9, { message: 'width 2 in' });
  // Flip is the first of the Transform icons; Flip Horizontal is a setting of the shape.
  const transform = page.locator('.ribbon [role=group][aria-label="Transform"]');
  assert.equal(await transform.locator('button').first().getAttribute('aria-label'), 'Flip');
  await transform.getByRole('button', { name: 'Flip', exact: true }).click();
  await page.getByRole('menu', { name: 'Flip' }).locator('[data-command="arrange.flipH"]').click();
  await eventually(async () => (await objectsOn(slide)).find((o) => o.id === id).flipH === true, { message: 'flipped' });
  // The Format panel's flip button shows it pressed; pressing it flips back.
  const panelFlip = page.locator('.properties').getByRole('button', { name: 'Flip Horizontal', exact: true });
  assert.equal(await panelFlip.getAttribute('aria-pressed'), 'true');
  await panelFlip.click();
  await eventually(async () => (await objectsOn(slide)).find((o) => o.id === id).flipH === undefined, { message: 'flipped back' });
  await exec('object.delete', { slide, ids: [id] });
});

test('Home: Slide Size names the current preset and offers a playing card', async () => {
  await tab('Home');
  await page.locator('[data-command="design.slideSize"]').click();
  const preset = page.getByLabel('Size preset');
  assert.equal(await preset.inputValue(), '16:9');
  await preset.selectOption('card');
  await page.getByRole('button', { name: 'OK' }).click();
  await eventually(async () => {
    const s = (await deck()).slideSize;
    return Math.abs(s.width - 180) < 1e-6 && Math.abs(s.height - 252) < 1e-6;
  }, { message: 'playing-card size' });
  await page.locator('[data-command="design.slideSize"]').click();
  assert.equal(await preset.inputValue(), 'card');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Slide size' }).waitFor({ state: 'detached' });
});
