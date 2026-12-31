// M18 end-to-end: named styles and symbols (decision 0023). An object linked to a theme style takes
// its settings and follows edits of the theme; a new fill unlinks it; Save style adds a style from
// the selected object. Make Symbol turns objects into a symbol whose instances are placed from the
// Insert tab, carry their own text and update when the symbol is redefined.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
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
const state = () => ctx.page.evaluate(() => ({ selection: window.__combodeckDebug.state().selection, current: window.__combodeckDebug.state().currentSlideId, styles: Object.keys(window.__combodeckDebug.state().theme.styles) }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const slideOf = async (id) => (await doc()).slides.find((s) => s.id === id);
const objectOf = async (slide, id) => (await slideOf(slide)).objects.find((o) => o.id === id);
const readJson = async (path) => JSON.parse(await readFile(join(ctx.deck, path), 'utf8'));
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const click = async (slide, id) => {
  await ctx.page.getByTestId('slide-canvas').locator(`[data-object-id="${id}"]`).first().click({ position: { x: 3, y: 3 } });
  await eventually(async () => (await state()).selection.join() === id, { message: `${id} selected` });
};
const tab = (name) => ctx.page.getByRole('tab', { name }).click();

test('a named style restyles linked objects, follows the theme and unlinks on a direct edit', async () => {
  await exec('deck.setTheme', { theme: { styles: { callout: { fill: 'accent2', stroke: { color: 'accent1', width: 3 }, cornerRadius: 8 } } } });
  await eventually(async () => (await state()).styles.includes('callout'), { message: 'theme loaded' });
  await exec('slide.add', { id: 'st1' });
  await go('st1');
  await exec('object.add', { slide: 'st1', object: { type: 'rect', id: 'box1', x: 100, y: 100, width: 200, height: 100 } });
  await click('st1', 'box1');
  await ctx.page.getByLabel('Named style').selectOption('callout');
  await eventually(async () => (await readJson('slides/st1.json')).objects[0].namedStyle === 'callout', { message: 'style saved' });
  let box = await objectOf('st1', 'box1');
  assert.equal(box.fill, 'accent2');
  assert.equal(box.cornerRadius, 8);
  assert.equal(box.stroke.width, 3);
  // The theme's style changes: the linked rectangle follows, still linked.
  await exec('deck.setTheme', { theme: { styles: { callout: { fill: 'accent3', stroke: { color: 'accent1', width: 3 }, cornerRadius: 8 } } } });
  await eventually(async () => (await objectOf('st1', 'box1')).fill === 'accent3', { message: 'restyled from the theme' });
  assert.equal((await objectOf('st1', 'box1')).namedStyle, 'callout');
  // A direct fill unlinks it.
  await exec('object.update', { slide: 'st1', id: 'box1', props: { fill: 'accent4' } });
  box = await objectOf('st1', 'box1');
  assert.equal(box.namedStyle, undefined);
  assert.equal(await ctx.page.getByLabel('Named style').inputValue(), '');
  // Save style: the theme gets a new style with the rectangle's look, and the rectangle follows it.
  await ctx.page.getByLabel('New style name').fill('Key box');
  await ctx.page.getByRole('button', { name: 'Save style' }).click();
  await eventually(async () => (await readJson('deck.json')).theme?.styles?.['Key box']?.fill === 'accent4', { message: 'style in the deck theme' });
  await eventually(async () => (await objectOf('st1', 'box1')).namedStyle === 'Key box', { message: 'linked to the new style' });
  assert.equal(await ctx.page.getByLabel('Named style').inputValue(), 'Key box');
});

test('symbols: make, insert, re-text, redefine and detach', async () => {
  await exec('slide.add', { id: 'sy1' });
  await go('sy1');
  await exec('object.add', { slide: 'sy1', object: { type: 'rect', id: 'card', x: 100, y: 100, width: 200, height: 100 } });
  await exec('object.add', { slide: 'sy1', object: { type: 'text', id: 'label', x: 110, y: 110, width: 180, height: 30, content: 'Label' } });
  await ctx.page.keyboard.press('Control+A');
  await eventually(async () => (await state()).selection.length === 2, { message: 'both selected' });
  await tab('Insert');
  await ctx.page.locator('[data-command="symbol.make"]').click();
  await eventually(async () => (await readJson('deck.json')).symbols?.length === 1, { message: 'symbol saved' });
  const symbol = (await doc()).symbols[0].id;
  const [first] = (await slideOf('sy1')).objects;
  assert.equal(first.type, 'symbol');
  assert.deepEqual((await state()).selection, [first.id]);
  // The instance draws the symbol: its text shows on the canvas.
  const canvas = ctx.page.getByTestId('slide-canvas');
  await eventually(async () => (await canvas.locator(`[data-object-id="${first.id}"]`).evaluate((e) => e.textContent)).includes('Label'), { message: 'instance drawn' });
  // A second instance from the menu, with its own text.
  await ctx.page.locator('[data-command="symbol.insert"]').click();
  await ctx.page.locator(`.symbol-menu [data-symbol="${symbol}"]`).click();
  await eventually(async () => (await slideOf('sy1')).objects.length === 2, { message: 'second instance' });
  const second = (await slideOf('sy1')).objects[1];
  assert.deepEqual((await state()).selection, [second.id]);
  const field = ctx.page.getByLabel('Text of label');
  await field.fill('Second card');
  await field.press('Tab');
  await eventually(async () => (await objectOf('sy1', second.id)).text?.label !== undefined, { message: 'instance text saved' });
  await eventually(async () => (await canvas.locator(`[data-object-id="${second.id}"]`).evaluate((e) => e.textContent)).includes('Second card'), { message: 'instance text drawn' });
  // Detach the first instance, recolour it and redefine the symbol from it: the second instance follows.
  await canvas.locator(`[data-object-id="${first.id}"] [data-object-id="card"]`).click({ position: { x: 5, y: 5 } });
  await eventually(async () => (await state()).selection.join() === first.id, { message: 'first instance selected' });
  await ctx.page.locator('[data-command="symbol.detach"]').click();
  const group = (await state()).selection[0];
  assert.equal((await objectOf('sy1', group)).type, 'group');
  await exec('object.update', { slide: 'sy1', id: 'card', props: { fill: 'accent2' } });
  await ctx.page.locator('[data-command="symbol.redefine"]').click();
  await ctx.page.locator(`.symbol-menu [data-symbol="${symbol}"]`).click();
  await eventually(async () => (await readJson('deck.json')).symbols[0].objects[0].fill === 'accent2', { message: 'symbol redefined' });
  assert.equal((await objectOf('sy1', second.id)).text.label.type, 'doc');
  const rect = canvas.locator(`[data-object-id="${second.id}"] [data-object-id="card"] rect, [data-object-id="${second.id}"] [data-object-id="card"] path`).first();
  await eventually(async () => /#d55e00/i.test((await rect.getAttribute('fill')) ?? ''), { message: 'the other instance follows' });
});
