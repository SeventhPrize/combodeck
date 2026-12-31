// Decisions 0041, 0046 and 0049 end-to-end: copying writes the objects in ComboDeck's own clipboard
// type, and for other apps only text, HTML, a lone picture or the signpost to Copy as PNG; Copy as PNG,
// SVG, Text and JSON, the canvas's right-click menu, and objects shown past the slide's edge. Also
// open arcs on ovals (decision 0037).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eventually, launchOnDemo } from './helpers.mjs';
import { decodePng, encodePng } from './png.mjs';

let ctx;
before(async () => {
  ctx = await launchOnDemo();
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await ctx.page.locator('.sidebar .thumb').nth(2).click(); // the "shapes" slide
  await eventually(async () => (await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id')) === 'shapes');
});
after(async () => ctx?.close());

const SLIDE = 'shapes';
const objects = () => ctx.page.evaluate((id) => window.__combodeckDebug.session.deck.slides.find((s) => s.id === id).objects, SLIDE);
const selection = () => ctx.page.evaluate(() => window.__combodeckDebug.state().selection);
const run = (id) => ctx.page.evaluate((c) => window.__combodeckDebug.runAppCommand(c), id);
const select = (ids) => ctx.page.evaluate((x) => window.__combodeckDebug.select(x), ids);
const canvas = () => ctx.page.getByTestId('slide-canvas');
const kb = () => ctx.page.keyboard;

async function screen(x, y) {
  const box = await canvas().boundingBox();
  const zoom = await ctx.page.evaluate(() => window.__combodeckDebug.state().zoom);
  const k = (96 / 72) * zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}
async function clickAt(x, y, options) {
  const p = await screen(x, y);
  await ctx.page.mouse.click(p.x, p.y, options);
}
const clickEmpty = () => clickAt(20, 520);

const readText = () => ctx.app.evaluate(({ clipboard }) => clipboard.readText());
const readHtml = () =>
  ctx.app.evaluate(async ({ clipboard }) => {
    for (const item of await clipboard.read()) if (item.types.includes('text/html')) return await (await item.getType('text/html')).text();
    return '';
  });
/** The MIME types on the clipboard. */
const clipboardTypes = () => ctx.app.evaluate(async ({ clipboard }) => (await clipboard.read()).flatMap((i) => i.types));
const OBJECTS = 'web application/x-combodeck';
const readPng = () =>
  ctx.app.evaluate(async ({ clipboard }) => {
    for (const item of await clipboard.read()) if (item.types.includes('image/png')) return [...new Uint8Array(await (await item.getType('image/png')).arrayBuffer())];
    return null;
  });

/** Whether the system clipboard can be used (another program may hold it; Windows then refuses). */
async function clipboardWorks() {
  const probe = `combodeck-probe-${Date.now()}`;
  await ctx.app.evaluate(({ clipboard }, p) => clipboard.writeText(p), probe);
  return (await readText()) === probe;
}

/** Add a text box to the slide; returns its id. */
async function addText(content, x = 600, y = 420) {
  const r = await ctx.page.evaluate(
    ([slide, object]) => window.__combodeckDebug.session.execute('object.add', { slide, object }),
    [SLIDE, { type: 'text', x, y, width: 240, height: 40, content }],
  );
  return r.id;
}

test('Copy writes the text and formatted HTML for other apps; pasting gives the objects back', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  const id = await addText('Hello **world** with $x^2$');
  await select([id]);
  await run('edit.copy');
  const text = await eventually(async () => {
    const s = await readText();
    return s.startsWith('Hello') && s;
  }, { message: 'copied' });
  assert.equal(text, 'Hello world with $x^2$');
  const html = await readHtml();
  assert.match(html, /<b>world<\/b>/);
  assert.doesNotMatch(html, /combodeck/, 'the HTML carries no objects');
  assert.ok((await clipboardTypes()).includes(OBJECTS), 'the objects are in ComboDeck\'s own type');

  const before = (await objects()).length;
  await run('edit.paste');
  await eventually(async () => (await objects()).length === before + 1, { message: 'pasted' });
  const pasted = (await objects()).at(-1);
  assert.equal(pasted.type, 'text', 'the object itself comes back, not a new text box of its text');
  assert.equal(pasted.x, 610);
  await select([pasted.id, id]);
  await run('edit.delete');
  await eventually(async () => (await objects()).length === before - 1);
});

const SIGNPOST = 'Copied ComboDeck objects. To paste as a picture, right-click the objects in ComboDeck and choose Copy as PNG, or press Ctrl+Shift+C.';

test('copying a shape without text gives other apps the signpost; it still pastes in ComboDeck, and a text box ignores it', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  const textId = await addText('Keep');
  await select(['box-a']);
  await run('edit.copy');
  await eventually(async () => (await clipboardTypes()).includes(OBJECTS), { message: 'copied' });
  assert.equal(await readText(), SIGNPOST, 'other apps get the signpost as plain text');
  const types = await clipboardTypes();
  for (const t of ['text/html', 'image/png']) assert.ok(!types.includes(t), `no ${t} for other apps`);
  const before = (await objects()).length;
  await run('edit.paste');
  await eventually(async () => (await objects()).length === before + 1, { message: 'pasted' });
  assert.equal((await objects()).at(-1).type, 'rect', 'the shape comes back, not a text box of the signpost');
  await kb().press('Control+Z');
  await eventually(async () => (await objects()).length === before);

  // Pasting while editing a text box inserts nothing.
  const mid = await screen(720, 440);
  await ctx.page.mouse.dblclick(mid.x, mid.y);
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();
  await kb().press('End');
  await kb().press('Control+V');
  await kb().type('!');
  await kb().press('Escape');
  await kb().press('Escape');
  const box = await eventually(async () => {
    const o = (await objects()).find((x) => x.id === textId);
    return JSON.stringify(o.content).includes('Keep!') && o;
  }, { message: 'text edited' });
  assert.doesNotMatch(JSON.stringify(box.content), /Copied ComboDeck/, 'the signpost is not inserted');
  await select([textId]);
  await run('edit.delete');
  await eventually(async () => (await objects()).length === before - 1);
});

test('the signpost pastes nowhere in ComboDeck: no text box on the slide, nothing in a field', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  const writeText = (s) => ctx.app.evaluate(({ clipboard }, x) => clipboard.writeText(x), s);
  // Only the signpost on the clipboard, as when it comes back from another app.
  await writeText(SIGNPOST);
  await clickEmpty();
  const before = (await objects()).length;
  await run('edit.paste');
  await ctx.page.waitForTimeout(300);
  assert.equal((await objects()).length, before, 'Paste on the slide makes no text box of the signpost');

  // A field of the app (the Find box): the signpost is dropped, other text still pastes.
  const find = ctx.page.getByRole('textbox', { name: 'Find' });
  await run('edit.find');
  await find.waitFor();
  await find.click();
  await kb().press('Control+V');
  await kb().type('x');
  assert.equal(await find.inputValue(), 'x', 'the signpost is not pasted into the field');
  await find.fill('');
  await writeText('plain words');
  await kb().press('Control+V');
  assert.equal(await find.inputValue(), 'plain words', 'ordinary text still pastes');
  await kb().press('Escape');
  await find.waitFor({ state: 'detached' });
});

test('copying a lone picture gives other apps its image, cropped', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  // A 40 × 20 picture, red on the left half and blue on the right; the crop keeps the right half.
  const rgba = new Uint8Array(40 * 20 * 4);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) rgba.set(x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * 40 + x) * 4);
  await mkdir(join(ctx.deck, 'assets'), { recursive: true });
  await writeFile(join(ctx.deck, 'assets', 'halves.png'), encodePng(40, 20, rgba));
  const { id } = await ctx.page.evaluate(
    ([slide, object]) => window.__combodeckDebug.session.execute('object.add', { slide, object }),
    [SLIDE, { type: 'image', x: 600, y: 300, width: 40, height: 40, src: 'assets/halves.png', crop: { left: 0.5 } }],
  );
  await select([id]);
  await run('edit.copy');
  const bytes = await eventually(() => readPng(), { message: 'picture copied' });
  const png = decodePng(bytes);
  assert.equal(png.width, 20);
  assert.equal(png.height, 20);
  assert.deepEqual([...png.data.slice(0, 4)], [0, 0, 255, 255], 'only the blue half is left');
  assert.ok(!(await clipboardTypes()).includes('text/plain'), 'a picture has no text');
  const before = (await objects()).length;
  await run('edit.paste');
  await eventually(async () => (await objects()).length === before + 1, { message: 'pasted as the picture object' });
  assert.equal((await objects()).at(-1).type, 'image');
  await select([id, (await objects()).at(-1).id]);
  await run('edit.delete');
});

test('Copy as Text and Copy as JSON; JSON text still pastes as objects', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  const id = await addText('Only *these* words');
  await select([id]);
  await run('edit.copyAsText');
  await eventually(async () => (await readText()) === 'Only these words', { message: 'text copied' });

  await select(['box-a']);
  await run('edit.copyAsJson');
  const json = await eventually(async () => {
    const s = await readText();
    return s.includes('combodeck-objects') && s;
  }, { message: 'JSON copied' });
  assert.equal(JSON.parse(json).objects[0].id, 'box-a');
  const before = (await objects()).length;
  await run('edit.paste');
  await eventually(async () => (await objects()).length === before + 1, { message: 'JSON pasted' });
  assert.equal((await objects()).at(-1).type, 'rect');
  await kb().press('Control+Z');
  await eventually(async () => (await objects()).length === before);
  await select([id]);
  await run('edit.delete');
});

test('Copy as PNG: a picture of the selection, cropped, with a transparent background', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  // box-a covers 120–336 × 150–294 (outline 2 pt); box-b, turned 30°, about 391–609 × 161–379.
  await select(['box-a', 'box-b']);
  await kb().press('Control+Shift+C');
  const bytes = await eventually(() => readPng(), { timeout: 20000, message: 'picture copied' });
  const png = decodePng(bytes);
  const k = 192 / 72;
  assert.ok(Math.abs(png.width - 491.3 * k) < 6, `width ${png.width}`);
  assert.ok(Math.abs(png.height - 231.3 * k) < 6, `height ${png.height}`);
  const alpha = (x, y) => png.data[(Math.round((y - 149) * k) * png.width + Math.round((x - 119) * k)) * 4 + 3];
  assert.equal(alpha(370, 160), 0, 'between the shapes the picture is transparent');
  assert.equal(alpha(228, 222), 255, 'the shape is opaque');
});

test('Copy as SVG: the outlines, cropped to the selection', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  await select(['box-a']);
  await run('edit.copyAsSvg');
  const svg = await eventually(async () => {
    const s = await readText();
    return s.startsWith('<?xml') && s;
  }, { timeout: 20000, message: 'SVG copied' });
  assert.match(svg, /viewBox="11\d(\.\d+)? 14\d(\.\d+)? 21\d(\.\d+)? 14\d(\.\d+)?"/);
  assert.match(svg, /data-object="box-a"/);
});

test('right-clicking an object selects it and opens its menu', async () => {
  await clickEmpty();
  const p = await screen(228, 222); // box-a
  await ctx.page.mouse.click(p.x, p.y, { button: 'right' });
  const menu = ctx.page.getByRole('menu', { name: 'Object' });
  await menu.waitFor();
  assert.deepEqual(await selection(), ['box-a']);
  assert.equal(await menu.getByRole('menuitem', { name: /^Copy as Object/ }).count(), 1);
  assert.equal(await menu.getByRole('menuitem', { name: 'Copy as PNG' }).count(), 1, 'Copy as PNG is in the menu itself');
  assert.match(await menu.getByRole('menuitem', { name: 'Copy as PNG' }).innerText(), /Ctrl\+Shift\+C/, 'with its shortcut');
  assert.equal(await menu.getByRole('menuitem', { name: /^Group/ }).count(), 0, 'Group needs two objects');
  assert.equal(await menu.getByRole('menuitem', { name: 'Flip' }).count(), 1);
  assert.equal(await menu.getByRole('menuitem', { name: /^Paste(?! Look)/ }).count(), 0, 'Paste is on the slide menu only');
  assert.equal(await menu.getByRole('menuitem', { name: /Rotate/ }).count(), 0, 'turning is done with the handle or the panel');
  await menu.getByRole('menuitem', { name: 'Copy as', exact: true }).hover();
  const copyAs = ctx.page.getByRole('menu', { name: 'Copy as', exact: true });
  await copyAs.waitFor();
  for (const name of ['Copy as SVG', 'Copy as Text', 'Copy as JSON']) assert.equal(await copyAs.getByRole('menuitem', { name }).count(), 1, name);
  assert.equal(await copyAs.getByRole('menuitem', { name: 'Copy as PNG' }).count(), 0, 'not twice');
  await menu.getByRole('menuitem', { name: 'Order' }).hover();
  await ctx.page.getByRole('menu', { name: 'Order' }).getByRole('menuitem', { name: 'Bring to Front' }).click();
  await eventually(async () => (await objects()).filter((o) => o.id.startsWith('box-')).at(-1).id === 'box-a', { message: 'brought to front' });
  assert.equal(await menu.count(), 0, 'the menu closes');
  await kb().press('Control+Z');
});

test('right-clicking the empty slide opens the slide menu; Shift+F10 opens the object menu', async () => {
  const p = await screen(20, 520);
  await ctx.page.mouse.click(p.x, p.y, { button: 'right' });
  const slideMenu = ctx.page.getByRole('menu', { name: 'Slide' });
  await slideMenu.waitFor();
  assert.deepEqual(await selection(), []);
  assert.equal(await slideMenu.getByRole('menuitem', { name: 'Paste' }).count(), 1);
  await kb().press('Escape');
  await eventually(async () => (await slideMenu.count()) === 0, { message: 'closed' });

  await clickAt(500, 270); // box-b
  await kb().press('Shift+F10');
  const menu = ctx.page.getByRole('menu', { name: 'Object' });
  await menu.waitFor();
  const focused = () => ctx.page.evaluate(() => document.activeElement?.querySelector('.menu-label')?.textContent);
  assert.equal(await focused(), 'Cut', 'the first item has the focus');
  await kb().press('ArrowDown');
  assert.equal(await focused(), 'Copy as Object');
  await kb().press('Escape');
  await eventually(async () => (await menu.count()) === 0, { message: 'closed' });
  assert.deepEqual(await selection(), ['box-b'], 'the arrow keys moved the focus, not the object');
  assert.equal((await objects()).find((o) => o.id === 'box-b').y, 190);
});

test('the editor shows objects past the slide edge; the slide show cuts them', async () => {
  const move = (dx) => ctx.page.evaluate(([slide, d]) => window.__combodeckDebug.session.execute('object.move', { slide, ids: ['box-c'], dx: d, dy: 0 }), [SLIDE, dx]);
  await move(200); // 660–840 becomes 860–1040, past the slide's 960
  await eventually(async () => (await objects()).find((o) => o.id === 'box-c').x === 860, { message: 'moved' });
  const shown = await ctx.page.evaluate(() => {
    const slide = document.querySelector('.canvas-page .cd-slide');
    const box = document.querySelector('.canvas-page [data-object-id="box-c"]').getBoundingClientRect();
    return { overflow: getComputedStyle(slide).overflow, past: box.right - slide.getBoundingClientRect().right };
  });
  assert.equal(shown.overflow, 'visible', 'the part past the edge shows on the pasteboard');
  assert.ok(shown.past > 50, `box-c runs ${shown.past}px past the slide`);
  const thumbClip = await ctx.page.evaluate(() => getComputedStyle(document.querySelector('.sidebar .thumb .cd-slide')).overflow);
  assert.equal(thumbClip, 'clip', 'thumbnails (like the show and exports) still cut at the edge');
  await move(-200);
});

test('Open arc turns an oval into its outline alone, with round ends', async () => {
  await ctx.page.evaluate((slide) => window.__combodeckDebug.session.execute('object.add', { slide, object: { type: 'ellipse', id: 'arc-1', x: 380, y: 380, width: 120, height: 120, startAngle: -60, endAngle: 60 } }), SLIDE);
  await select(['arc-1']);
  const panel = ctx.page.locator('.oval-section');
  assert.equal(await panel.getByLabel('Hole').count(), 1);
  await panel.getByRole('checkbox', { name: /Open arc/ }).check();
  const arc = await eventually(async () => {
    const o = (await objects()).find((x) => x.id === 'arc-1');
    return o.arc === true && o;
  }, { message: 'open arc set' });
  assert.equal(arc.stroke.cap, 'round', 'an oval with no outline gets one, with round ends');
  assert.equal(await panel.getByLabel('Hole').count(), 0, 'an open arc has no hole');
  assert.equal(await ctx.page.locator('[data-handle="oval:hole"]').count(), 0);
  assert.equal(await ctx.page.locator('[data-handle="oval:start"]').count(), 1);
  const d = await ctx.page.locator('.canvas-page [data-object-id="arc-1"] path[fill="none"]').first().getAttribute('d');
  assert.doesNotMatch(d, /Z/i, 'drawn open');
  await run('edit.delete');
});

test('the panel steps an outline width by 1 pt, as Draw › Style does', async () => {
  await select(['box-a']); // outline 2 pt
  const width = () => objects().then((list) => list.find((o) => o.id === 'box-a').stroke.width);
  await ctx.page.locator('.stroke-width').first().getByRole('button', { name: 'Increase the width' }).click();
  await eventually(async () => (await width()) === 3, { message: 'panel: 2 to 3 pt' });
  await ctx.page.getByRole('tab', { name: 'Draw' }).click();
  await ctx.page.getByRole('button', { name: 'Decrease the outline weight' }).click();
  await eventually(async () => (await width()) === 2, { message: 'Draw › Style: 3 to 2 pt' });
  await ctx.page.getByRole('tab', { name: 'Home' }).click();
});
