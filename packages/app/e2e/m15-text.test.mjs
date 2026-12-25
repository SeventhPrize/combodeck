// M15 end-to-end: text and math. Fitted text shrinks or grows to its box; an equation alone in its
// paragraph shows as display math (in the slide and while editing); Markdown pasted into a text box
// becomes rich text; a theme kept inside the deck colours it; a picture can cover its box.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { encodePng } from './png.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await mkdir(join(deck, 'assets'), { recursive: true });
  // A wide picture: 80 × 20, left half dark, right half light.
  const px = new Uint8Array(80 * 20 * 4);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 80; x++) px.set(x < 40 ? [20, 20, 20, 255] : [230, 230, 230, 255], (y * 80 + x) * 4);
  await writeFile(join(deck, 'assets', 'wide.png'), encodePng(80, 20, px));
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
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, theme: s.theme, themeInfo: s.themeInfo };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const canvas = () => ctx.page.getByTestId('slide-canvas');
const tab = (name) => ctx.page.getByRole('tab', { name, exact: true }).click();
const cmd = (id) => ctx.page.locator(`[data-command="${id}"]`).first().click();

let slide;
const objects = async () => (await doc()).slides.find((s) => s.id === slide).objects;
const object = async (id) => (await objects()).find((o) => o.id === id);
const addObject = async (o) => (await exec('object.add', { slide, object: o })).id;

async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}

async function newSlide() {
  await tab('Home');
  await cmd('slide.new');
  slide = await canvas().getAttribute('data-slide-id');
  for (const o of await objects()) await exec('object.delete', { slide, ids: [o.id] });
}

/** How far the text of a box reaches past the box's bottom edge, in screen pixels. */
const overflow = (id) =>
  ctx.page.evaluate((i) => {
    const frame = document.querySelector(`.cd-textbox[data-object-id="${i}"]`);
    const kids = [...frame.querySelector('.cd-text').children];
    return Math.max(...kids.map((k) => k.getBoundingClientRect().bottom)) - frame.getBoundingClientRect().bottom;
  }, id);

test('fitted text shrinks to its box, or grows to fill it', async () => {
  await newSlide();
  const long = 'The quick brown fox jumps over the lazy dog. '.repeat(12);
  const id = await addObject({ type: 'text', x: 100, y: 100, width: 240, height: 80, autoHeight: false, autofit: 'shrink', content: long });
  await eventually(async () => ((await object(id)).fontScale ?? 1) < 0.9, { message: 'the text shrinks' });
  assert.ok((await overflow(id)) <= 1.5, 'the shrunk text stays inside the box');

  const short = await addObject({ type: 'text', x: 100, y: 300, width: 300, height: 150, autoHeight: false, autofit: 'fit', content: 'Big' });
  await eventually(async () => ((await object(short)).fontScale ?? 1) > 1.5, { message: 'the text grows' });
  assert.ok((await overflow(short)) <= 1.5, 'the grown text stays inside the box');

  // The panel shows and changes the fit.
  const p = await screen(150, 120);
  await ctx.page.mouse.click(p.x, p.y);
  const select = ctx.page.getByLabel('Fit', { exact: true });
  assert.equal(await select.inputValue(), 'shrink');
  await select.selectOption('none');
  await eventually(async () => (await object(id)).autofit === undefined, { message: 'fit turned off' });
});

test('an equation alone in its paragraph shows as display math', async () => {
  await newSlide();
  const id = await addObject({ type: 'text', x: 100, y: 100, width: 400, height: 40, content: '$\\sum_{i=1}^n x_i$\nwith $x$ inline' });
  await eventually(async () => (await canvas().locator(`[data-object-id="${id}"] p.cd-auto-display`).count()) === 1, { message: 'auto display' });

  // While editing: typed as $…$ on a line of its own.
  const p = await screen(300, 300);
  await tab('Insert');
  await cmd('insert.text');
  await ctx.page.mouse.click(p.x, p.y);
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();
  await ctx.page.keyboard.type('$a+b$');
  await eventually(async () => (await ctx.page.locator('.ProseMirror p.cd-auto-display [data-type="inline-math"]').count()) === 1, { message: 'auto display while editing' });
  await ctx.page.keyboard.press('Escape');
});

test('Markdown pasted into a text box becomes rich text', async () => {
  await newSlide();
  const id = await addObject({ type: 'text', x: 100, y: 100, width: 400, height: 40, content: 'Start' });
  const p = await screen(150, 115);
  await ctx.page.mouse.dblclick(p.x, p.y);
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();
  await ctx.page.keyboard.press('End');
  await ctx.page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', ' and **bold** with $x^2$\n- first\n- second');
    document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await ctx.page.keyboard.press('Escape');
  await eventually(async () => JSON.stringify((await object(id)).content).includes('bulletList'), { message: 'the list arrived' });
  const json = JSON.stringify((await object(id)).content);
  assert.match(json, /"text":"Start and "/);
  assert.match(json, /"type":"bold"/);
  assert.match(json, /"latex":"x\^2"/);
});

test('a theme kept inside the deck colours the slide', async () => {
  await newSlide();
  const id = await addObject({ type: 'rect', x: 100, y: 100, width: 100, height: 60, fill: 'accent1' });
  await exec('deck.setTheme', { theme: { colors: { accent1: '#123456' } } });
  await eventually(async () => (await state()).themeInfo.status === 'embedded', { message: 'embedded theme' });
  await eventually(
    async () => (await canvas().locator(`[data-object-id="${id}"] [fill="#123456"]`).count()) > 0,
    { message: 'the rectangle takes the embedded accent' },
  );
  await exec('deck.setTheme', { path: null });
  await eventually(async () => (await state()).themeInfo.status === 'default', { message: 'built-in theme' });
});

test('a picture covers its box', async () => {
  await newSlide();
  const id = await addObject({ type: 'image', x: 100, y: 100, width: 100, height: 100, src: 'assets/wide.png', fit: 'cover', focus: { x: 0, y: 0.5 } });
  const img = canvas().locator(`[data-object-id="${id}"] img`);
  await img.waitFor();
  const style = await img.evaluate((el) => ({ fit: getComputedStyle(el).objectFit, position: getComputedStyle(el).objectPosition }));
  assert.equal(style.fit, 'cover');
  assert.equal(style.position, '0% 50%');
});
