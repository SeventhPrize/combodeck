// M25: the keyboard scheme. New and child slides on Ctrl+T, slides stepped with Alt+arrows, Tab
// through objects, copy and paste look, 15° rotation, z-order keys, tool letters, Ctrl+drag copies,
// guides hidden with Ctrl+;, text keys while editing, the reference card and the command palette.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    return { selection: s.selection, editingId: s.editingId, tool: s.tool, current: s.currentSlideId, showGuides: s.showGuides, shortcutsDialog: s.shortcutsDialog, palette: s.palette };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const kb = () => ctx.page.keyboard;
const canvas = () => ctx.page.getByTestId('slide-canvas');
const objects = async () => (await doc()).slides.find((s) => s.id === slide).objects;
const object = async (id) => (await objects()).find((o) => o.id === id);
const select = (ids) => ctx.page.evaluate((i) => window.__combodeckDebug.select(i), ids);
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
let slide;

/** A fresh empty slide made with Ctrl+T, with the keyboard on the slide. */
async function newSlide() {
  await canvas().click({ position: { x: 5, y: 5 } });
  await kb().press('Escape');
  const before = (await doc()).slides.length;
  await kb().press('Control+T');
  await eventually(async () => (await doc()).slides.length === before + 1, { message: 'Ctrl+T adds a slide' });
  slide = (await state()).current;
  for (const o of await objects()) await exec('object.delete', { slide, ids: [o.id] });
}

const rect = (x, y, props = {}) => ({ type: 'rect', x, y, width: 100, height: 60, fill: '#4a90d9', ...props });

async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await ctx.page.evaluate(() => window.__combodeckDebug.state().zoom));
  return { x: box.x + x * k, y: box.y + y * k };
}

test('Ctrl+T and Ctrl+Shift+T add slides; Alt+arrows and Page keys step through them', async () => {
  await newSlide();
  const first = slide;
  await kb().press('Control+Shift+T');
  await eventually(async () => (await state()).current !== first, { message: 'a child slide' });
  const child = (await state()).current;
  assert.equal((await doc()).slides.find((s) => s.id === child).parent, first);
  await kb().press('Alt+ArrowLeft');
  assert.equal((await state()).current, first);
  await kb().press('Alt+ArrowRight');
  assert.equal((await state()).current, child);
  await kb().press('PageUp');
  assert.equal((await state()).current, first);
  await kb().press('PageDown');
  assert.equal((await state()).current, child);
});

test('Tab steps through the objects; Alt+> rotates; z-order keys restack', async () => {
  await newSlide();
  const a = (await exec('object.add', { slide, object: rect(100, 100) })).id;
  const b = (await exec('object.add', { slide, object: rect(300, 100) })).id;
  await select([]);
  await canvas().click({ position: { x: 5, y: 5 } });
  await kb().press('Tab');
  assert.deepEqual((await state()).selection, [a]);
  await kb().press('Tab');
  assert.deepEqual((await state()).selection, [b]);
  await kb().press('Tab');
  assert.deepEqual((await state()).selection, [a], 'wraps around');
  await kb().press('Shift+Tab');
  assert.deepEqual((await state()).selection, [b]);

  await kb().press('Alt+>');
  assert.ok(near((await object(b)).rotation, 15), 'Alt+> turns 15° clockwise');
  await kb().press('Alt+<');
  await kb().press('Alt+<');
  assert.ok(near(((await object(b)).rotation + 360) % 360, 345), 'Alt+< turns back');

  await kb().press('Control+Shift+[');
  assert.equal((await objects())[0].id, b, 'sent to the back');
  await kb().press('Control+]');
  assert.equal((await objects())[1].id, b, 'brought forward');
});

test('Ctrl+Alt+C and Ctrl+Alt+V copy and paste a look', async () => {
  await newSlide();
  const src = (await exec('object.add', { slide, object: rect(100, 100, { fill: '#ff0000', stroke: { color: '#00ff00', width: 6 }, cornerRadius: 9 }) })).id;
  const dst = (await exec('object.add', { slide, object: rect(300, 100) })).id;
  await canvas().click({ position: { x: 5, y: 5 } });
  await select([src]);
  await kb().press('Control+Alt+C');
  await select([dst]);
  await kb().press('Control+Alt+V');
  const d = await object(dst);
  assert.equal(d.fill, '#ff0000');
  assert.equal(d.stroke.color, '#00ff00');
  assert.equal(d.stroke.width, 6);
  assert.equal(d.cornerRadius, 9);
  assert.equal(d.x, 300, 'the position stays');
});

test('tool letters pick tools only when nothing is selected', async () => {
  await newSlide();
  const a = (await exec('object.add', { slide, object: { type: 'text', x: 100, y: 100, width: 200, height: 40, content: 'Hi' } })).id;
  await canvas().click({ position: { x: 5, y: 5 } });
  await select([]);
  await kb().press('r');
  assert.equal((await state()).tool, 'rect');
  await kb().press('v');
  assert.equal((await state()).tool, null);
  await kb().press('u');
  assert.equal((await state()).tool, 'measure');
  await kb().press('Escape');
  await select([a]);
  await kb().press('r');
  assert.equal((await state()).tool, null, 'with a selection the letter is typed instead');
  await eventually(async () => (await state()).editingId === a, { message: 'typing edits the text box' });
  await kb().press('Escape');
});

test('Ctrl+drag moves a copy; Ctrl+; hides the guides', async () => {
  await newSlide();
  const a = (await exec('object.add', { slide, object: rect(100, 100) })).id;
  await select([]);
  const from = await screen(150, 130);
  const to = await screen(350, 130);
  await kb().down('Control');
  const m = ctx.page.mouse;
  await m.move(from.x, from.y);
  await m.down();
  await m.move((from.x + to.x) / 2, from.y, { steps: 6 });
  await m.move(to.x, to.y, { steps: 6 });
  await m.up();
  await kb().up('Control');
  const all = await objects();
  assert.equal(all.length, 2, 'a copy was made');
  assert.ok(near((await object(a)).x, 100), 'the original stays');
  const copy = all.find((o) => o.id !== a);
  assert.ok(near(copy.x, 300, 3), `the copy moved: ${copy.x}`);
  assert.deepEqual((await state()).selection, [copy.id]);

  assert.equal((await state()).showGuides, true);
  await kb().press('Control+;');
  assert.equal((await state()).showGuides, false);
  await kb().press('Control+;');
  assert.equal((await state()).showGuides, true);
});

test('text keys: Ctrl+E centers, Ctrl+Shift+X strikes, Ctrl+Shift+4 starts an equation', async () => {
  await newSlide();
  const a = (await exec('object.add', { slide, object: { type: 'text', x: 100, y: 100, width: 300, height: 60, content: 'Hello' } })).id;
  await select([a]);
  await canvas().click({ position: { x: 5, y: 5 } });
  await select([a]);
  await kb().press('Enter');
  await eventually(async () => (await state()).editingId === a, { message: 'editing' });
  await kb().press('Control+E');
  await kb().press('Control+A');
  await kb().press('Control+Shift+X');
  await kb().press('End');
  await kb().press('Control+Shift+4');
  await ctx.page.waitForTimeout(200);
  await kb().type('x^2');
  await kb().press('ArrowRight'); // leave the TeX field, keeping what was typed
  await kb().press('Escape');
  await kb().press('Escape');
  await eventually(async () => (await state()).editingId === null, { message: 'done editing' });
  const json = JSON.stringify((await object(a)).content);
  assert.match(json, /"textAlign":"center"/, json);
  assert.match(json, /"strike"/, json);
  assert.match(json, /inlineMath/, json);
});

test('F1 opens the shortcut card; Ctrl+Shift+P runs a command by name', async () => {
  await newSlide();
  await kb().press('F1');
  const card = ctx.page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await card.waitFor();
  assert.ok((await card.locator('kbd').count()) > 50);
  await kb().press('Escape');
  await card.waitFor({ state: 'detached' });

  await kb().press('Control+Shift+P');
  const search = ctx.page.getByLabel('Search commands');
  await search.waitFor();
  await search.fill('show grid');
  await kb().press('Enter');
  await eventually(async () => (await doc()).grid?.show === true, { message: 'the palette ran Show Grid' });
  assert.equal((await state()).palette, false);
});

test('ribbon tooltips name the shortcut', async () => {
  await ctx.page.getByRole('tab', { name: 'Home', exact: true }).click();
  const title = await ctx.page.locator('[data-command="slide.new"]').first().getAttribute('title');
  assert.match(title, /\(Ctrl\+T\)$/);
});
