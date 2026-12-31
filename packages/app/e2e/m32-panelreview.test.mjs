// M32 end-to-end: what the panel review added (decision 0039). Slide names, Enter into a slide,
// Home › Fit text, opacity rows that stay shown, the outline type, font opacity, the parent slide's
// block in Layers, and the Cell section of a table.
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
const state = () => ctx.page.evaluate(() => ({ current: window.__combodeckDebug.state().currentSlideId, selection: window.__combodeckDebug.state().selection }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const select = (ids) => ctx.page.evaluate((s) => window.__combodeckDebug.select(s), ids);
const slideOf = async (id) => (await doc()).slides.find((s) => s.id === id);
const object = async (slide, id) => (await slideOf(slide)).objects.find((o) => o.id === id);
const panel = () => ctx.page.locator('aside.properties');
const canvas = () => ctx.page.getByTestId('slide-canvas');
const thumb = (id) => ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`);

async function show(slide) {
  await thumb(slide).click();
  await eventually(async () => (await state()).current === slide, { message: `slide ${slide} shown` });
}
async function formatPane() {
  await panel().getByRole('tab', { name: 'Format' }).click();
}
const text = (s) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: s }] }] });

test('a slide is named in the Slide panel and from the slide list menu; Enter goes into the slide', async () => {
  await exec('slide.add', { id: 'named' });
  await show('named');
  await select([]);
  await formatPane();
  const name = panel().getByLabel('Name', { exact: true });
  await name.fill('Results');
  await name.press('Enter');
  await eventually(async () => (await slideOf('named')).name === 'Results', { message: 'named in the panel' });

  await thumb('named').click({ button: 'right' });
  const menu = ctx.page.getByRole('menu', { name: 'Slide' });
  await menu.getByRole('menuitem', { name: 'Rename' }).click();
  await menu.getByLabel('Slide name').fill('  Main result  ');
  await menu.getByLabel('Slide name').press('Enter');
  await eventually(async () => (await slideOf('named')).name === 'Main result', { message: 'renamed from the menu, trimmed' });
  assert.equal(await menu.count(), 0, 'the menu closes');

  // Emptying the name removes it.
  await name.fill('');
  await name.press('Enter');
  await eventually(async () => (await slideOf('named')).name === undefined, { message: 'the name is removed' });

  // Enter on a thumbnail gives the canvas the keyboard.
  await thumb('named').focus();
  await ctx.page.keyboard.press('Enter');
  await eventually(() => ctx.page.evaluate(() => document.activeElement?.matches('main.canvas') ?? false), { message: 'the canvas has focus' });
});

test('Home › Fit text sets how the text fits, and offers Resize only for text boxes', async () => {
  await exec('slide.add', { id: 'fit' });
  await show('fit');
  await exec('object.add', { slide: 'fit', object: { type: 'text', id: 'box', x: 50, y: 50, width: 200, height: 60, content: text('Fit me') } });
  await exec('object.add', { slide: 'fit', object: { type: 'rect', id: 'shape', x: 300, y: 50, width: 200, height: 100, fill: '#88aacc' } });
  await ctx.page.getByRole('tab', { name: 'Home', exact: true }).click();
  const button = ctx.page.locator('[data-command="format.fit"]');

  await select(['box']);
  await button.click();
  let menu = ctx.page.getByRole('menu', { name: 'Fit text' });
  assert.equal(await menu.getByRole('menuitemradio').count(), 4);
  await menu.getByRole('menuitemradio', { name: 'Shrink the text when it overflows' }).click();
  await eventually(async () => (await object('fit', 'box')).autofit === 'shrink', { message: 'shrinks' });
  await button.click();
  menu = ctx.page.getByRole('menu', { name: 'Fit text' });
  assert.equal(await menu.getByRole('menuitemradio', { name: 'Shrink the text when it overflows' }).getAttribute('aria-checked'), 'true');
  await menu.getByRole('menuitemradio', { name: 'Resize the box to fit the text' }).click();
  await eventually(async () => (await object('fit', 'box')).autoHeight === true, { message: 'grows' });

  await select(['shape']);
  await button.click();
  menu = ctx.page.getByRole('menu', { name: 'Fit text' });
  assert.equal(await menu.getByRole('menuitemradio').count(), 3, 'a shape cannot resize to its text');
  await menu.getByRole('menuitemradio', { name: 'Size the text to fill the box' }).click();
  await eventually(async () => (await object('fit', 'shape')).text?.autofit === 'fit', { message: 'the shape text fills its box' });
});

test('fill and outline opacity are set in the Style section, the outline opacity kept with no outline', async () => {
  await exec('slide.add', { id: 'paint' });
  await show('paint');
  await exec('object.add', { slide: 'paint', object: { type: 'rect', id: 'r', x: 50, y: 50, width: 200, height: 100, fill: '#cc3333', stroke: { color: '#000000', width: 2 } } });
  await select(['r']);
  await formatPane();
  const fill = panel().getByLabel('Fill opacity (percent)');
  await fill.fill('40');
  await fill.press('Enter');
  await eventually(async () => (await object('paint', 'r')).fillOpacity === 0.4, { message: 'fill opacity' });
  await eventually(async () => (await canvas().locator('[data-object-id="r"] rect[fill-opacity="0.4"]').count()) === 1, { message: 'drawn faded' });

  // No outline: the panel drops the opacity row, and the opacity comes back with the outline.
  const outline = panel().getByLabel('Outline opacity (percent)');
  await outline.fill('30');
  await outline.press('Enter');
  await eventually(async () => (await object('paint', 'r')).stroke?.opacity === 0.3, { message: 'outline opacity' });
  await panel().getByLabel('Outline type').selectOption('none');
  await eventually(async () => (await object('paint', 'r')).stroke === null, { message: 'no outline' });
  await eventually(async () => (await outline.count()) === 0, { message: 'no outline opacity row in the panel' });
  // Draw › Style › Outline settings always shows it.
  await ctx.page.getByRole('tab', { name: 'Draw', exact: true }).click();
  await ctx.page.getByRole('button', { name: 'Outline settings' }).click();
  const pop = ctx.page.getByRole('dialog', { name: 'Outline settings' });
  assert.equal(await pop.getByLabel('Outline opacity (percent)').count(), 1, 'the popover keeps the opacity row');
  await ctx.page.keyboard.press('Escape');
  await panel().getByLabel('Outline type').selectOption('solid');
  await eventually(async () => (await object('paint', 'r')).stroke?.opacity === 0.3, { message: 'the outline returns at 30%' });

  // No fill: no fill opacity row either.
  await panel().getByLabel('Fill type').selectOption('none');
  await eventually(async () => (await object('paint', 'r')).fill === 'none', { message: 'no fill' });
  await eventually(async () => (await fill.count()) === 0, { message: 'no fill opacity row in the panel' });

  // A gradient outline.
  await panel().getByLabel('Outline type').selectOption('linear');
  await eventually(async () => (await object('paint', 'r')).stroke?.gradient?.kind === 'linear', { message: 'gradient outline' });
  await eventually(async () => (await canvas().locator('[data-object-id="r"] [stroke^="url(#cd-sgrad"]').count()) === 1, { message: 'drawn with the gradient' });
});

test('the Font color picker sets the text opacity', async () => {
  await exec('slide.add', { id: 'font' });
  await show('font');
  await exec('object.add', { slide: 'font', object: { type: 'text', id: 't', x: 50, y: 50, width: 300, height: 60, content: text('Faded words') } });
  await select(['t']);
  await ctx.page.getByRole('tab', { name: 'Home', exact: true }).click();
  await ctx.page.locator('.ribbon').getByRole('button', { name: 'Font color', exact: true }).click();
  const dialog = ctx.page.getByRole('dialog', { name: 'Font color' });
  const pct = dialog.getByLabel('Font color opacity (percent)');
  await pct.fill('50');
  await pct.press('Enter');
  await eventually(async () => (await object('font', 't')).style.colorOpacity === 0.5, { message: 'text opacity' });
  await ctx.page.keyboard.press('Escape');
});

test('Layers shows the parent slide: its looks, and a layer dragged behind it', async () => {
  await exec('slide.add', { id: 'base' });
  await exec('object.add', { slide: 'base', object: { type: 'text', id: 'point', x: 50, y: 50, width: 300, height: 60, content: text('First point') } });
  await exec('slide.add', { id: 'step', parent: 'base' });
  await exec('object.add', { slide: 'step', object: { type: 'rect', id: 'backdrop', x: 0, y: 0, width: 400, height: 300, fill: '#eeeeee' } });
  await show('step');
  await panel().getByRole('tab', { name: 'Layers' }).click();
  const block = ctx.page.getByTestId('parent-layers');
  await eventually(async () => (await block.locator('[data-layer-id="point"]').count()) === 1, { message: 'the parent object is listed' });

  const look = block.getByRole('button', { name: 'Look of First point on this slide' });
  assert.doesNotMatch((await look.getAttribute('class')) ?? '', /changed/);
  await look.click();
  await ctx.page.getByRole('menu', { name: 'Look of First point' }).getByRole('menuitemradio', { name: 'Dimmed' }).click();
  await eventually(async () => (await slideOf('step')).restyle?.point?.opacity !== undefined, { message: 'dimmed on this slide' });
  await eventually(async () => /changed/.test((await look.getAttribute('class')) ?? ''), { message: 'the look button shows the change' });

  // Hide and show the inherited object.
  await block.locator('[data-layer-id="point"]').getByRole('button', { name: 'Hide on this slide' }).click();
  await eventually(async () => (await slideOf('step')).hide?.includes('point') === true, { message: 'hidden here' });
  await block.locator('[data-layer-id="point"]').getByRole('button', { name: 'Show on this slide' }).click();
  await eventually(async () => !(await slideOf('step')).hide?.includes('point'), { message: 'shown again' });

  // Drag an own layer onto the block: it is drawn behind the parent's objects.
  await ctx.page.getByTestId('layers').locator('.layer-list[aria-label="Layers"] [data-layer-id="backdrop"]').dragTo(block);
  await eventually(async () => (await object('step', 'backdrop')).behindParent === true, { message: 'behind the parent' });
  await eventually(async () => (await ctx.page.locator('.layer-list[aria-label="Behind the parent slide"] [data-layer-id="backdrop"]').count()) === 1, { message: 'listed below the block' });
  const order = await canvas().locator('[data-object-id]').evaluateAll((els) => els.map((e) => e.dataset.objectId));
  assert.ok(order.indexOf('backdrop') < order.indexOf('point'), `drawn first: ${order.join(', ')}`);
});

test('the Cell section formats the selected cells over the table style', async () => {
  await exec('slide.add', { id: 'cells' });
  await show('cells');
  await exec('object.add', { slide: 'cells', object: { type: 'table', id: 'tb', x: 50, y: 50, data: [['Name', 'Score'], ['Ada', '9']] } });
  await select(['tb']);
  await formatPane();
  const section = panel().locator('.cell-section');
  assert.match(await section.getByTestId('cell-where').textContent(), /Row 1, column 1/);
  const cell = async () => (await object('cells', 'tb')).rows[0].cells[0];

  // The header cell is bold by the table style: Bold turns it off for this cell.
  assert.equal(await section.getByRole('button', { name: 'Bold cells' }).getAttribute('aria-pressed'), 'true');
  await section.getByRole('button', { name: 'Bold cells' }).click();
  await eventually(async () => (await cell()).bold === false, { message: 'not bold' });
  await section.getByRole('button', { name: 'Bold cells' }).click();
  await eventually(async () => (await cell()).bold === undefined, { message: 'back to the table style' });

  await section.getByRole('button', { name: 'Italic cells' }).click();
  await eventually(async () => (await cell()).italic === true, { message: 'italic' });
  const size = section.getByLabel('Size', { exact: true });
  await size.fill('28');
  await size.press('Enter');
  await eventually(async () => (await cell()).fontSize === 28, { message: 'type size' });
  await eventually(async () => /font-size:\s*28pt/.test((await canvas().locator('[data-object-id="tb"] td[data-row="0"][data-col="0"]').getAttribute('style')) ?? ''), { message: 'drawn at 28pt' });
  assert.equal((await object('cells', 'tb')).style.borders, 'all', 'a new table has all borders');
});
