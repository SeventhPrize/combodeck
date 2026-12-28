// M6.5 end-to-end: copy/paste/duplicate, pasting text, text in shapes, type-to-edit, the corner
// radius handle, smart guides, font size steps, the AutoSave switch and a shared theme file.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';

let ctx;
before(async () => {
  ctx = await launchOnDemo();
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await ctx.page.locator('.sidebar .thumb').nth(2).click(); // the "shapes" slide
  await eventually(async () => (await ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id')) === 'shapes');
});
after(async () => {
  // AutoSave is remembered between sessions: leave it on (which also saves, so closing does not ask).
  // The switch is in the File ▾ menu.
  if (ctx && !(await ctx.page.evaluate(() => window.__combodeckDebug.state().autosave).catch(() => true))) {
    await ctx.page.getByRole('button', { name: 'File', exact: true }).click().catch(() => {});
    await ctx.page.getByRole('switch', { name: 'AutoSave' }).check({ timeout: 2000 }).catch(() => {});
  }
  await ctx?.close();
});

const SLIDE = 'shapes';
const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, save: s.save.state };
  });
const objects = async () => (await doc()).slides.find((s) => s.id === SLIDE).objects;
const byId = async (id) => (await objects()).find((o) => o.id === id);
const readSlide = async () => JSON.parse(await readFile(join(ctx.deck, 'slides', `${SLIDE}.json`), 'utf8'));
const canvas = () => ctx.page.getByTestId('slide-canvas');
const kb = () => ctx.page.keyboard;

/** Screen point of slide point (x, y). */
async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}
const pxPerPt = async () => (96 / 72) * (await state()).zoom;

async function clickAt(x, y, options) {
  const p = await screen(x, y);
  await ctx.page.mouse.click(p.x, p.y, options);
}
/** Click an empty spot of the slide: nothing selected, the canvas has the focus. */
const clickEmpty = () => clickAt(20, 520);

/** Whether the system clipboard can be used (another program may hold it; Windows then refuses). */
async function clipboardWorks() {
  const probe = `combodeck-probe-${Date.now()}`;
  await ctx.app.evaluate(({ clipboard }, p) => clipboard.writeText(p), probe);
  return (await ctx.app.evaluate(({ clipboard }) => clipboard.readText())) === probe;
}

/** The clipboard's HTML, or ''. */
const clipboardHtml = () =>
  ctx.app.evaluate(async ({ clipboard }) => {
    for (const item of await clipboard.read()) if (item.types.includes('text/html')) return await (await item.getType('text/html')).text();
    return '';
  });

test('copies, pastes (offset) and duplicates objects; the clipboard holds them in HTML', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  await clickAt(150, 180); // box-a
  assert.deepEqual((await state()).selection, ['box-a']);
  await kb().press('Control+C');
  // The system clipboard is shared with other programs, and writing it is asynchronous.
  const html = await eventually(async () => {
    const h = await clipboardHtml();
    return h.includes('data-combodeck-objects') && h;
  }, { message: 'copied' });
  const payload = JSON.parse(/data-combodeck-objects="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  assert.equal(payload.format, 'combodeck-objects');
  assert.equal(payload.objects[0].id, 'box-a');

  await kb().press('Control+V');
  await eventually(async () => (await objects()).length === 4, { message: 'pasted' });
  const pasted = (await objects())[3];
  assert.notEqual(pasted.id, 'box-a');
  assert.equal(pasted.x, 130);
  assert.equal(pasted.y, 160);
  assert.deepEqual((await state()).selection, [pasted.id]);
  await kb().press('Control+V');
  await eventually(async () => (await objects()).length === 5, { message: 'pasted again' });
  assert.equal((await objects())[4].x, 140);

  await kb().press('Control+D');
  await eventually(async () => (await objects()).length === 6, { message: 'duplicated' });
  assert.equal((await objects())[5].x, 150);
  // Each paste or duplicate is one undo step.
  for (const n of [5, 4, 3]) {
    await kb().press('Control+Z');
    await eventually(async () => (await objects()).length === n, { message: `undo to ${n}` });
  }
});

test('duplicates without the clipboard', async () => {
  await clickEmpty();
  await clickAt(150, 180);
  await kb().press('Control+D');
  await eventually(async () => (await objects()).length === 4, { message: 'duplicated' });
  const copy = (await objects())[3];
  assert.equal(copy.x, 130);
  assert.deepEqual((await state()).selection, [copy.id]);
  await kb().press('Control+Z');
  await eventually(async () => (await objects()).length === 3);
});

test('pasting text makes a text box; $…$ becomes math', async (t) => {
  if (!(await clipboardWorks())) return t.skip('the system clipboard is not available');
  await clickEmpty();
  await eventually(async () => {
    await ctx.app.evaluate(({ clipboard }) => clipboard.writeText('Pasted with $x^2$'));
    return (await ctx.app.evaluate(({ clipboard }) => clipboard.readText())) === 'Pasted with $x^2$';
  }, { message: 'clipboard written' });
  await kb().press('Control+V');
  await eventually(async () => (await objects()).length === 4, { message: 'text box pasted' });
  const box = (await objects())[3];
  assert.equal(box.type, 'text');
  const para = box.content.content[0].content;
  assert.equal(para[0].text, 'Pasted with ');
  assert.equal(para[1].type, 'inlineMath');
  assert.equal(para[1].attrs.latex, 'x^2');

  // Ctrl+Shift+> and < step the font size through the size list.
  await kb().press('Control+>');
  await eventually(async () => (await byId(box.id)).style.fontSize === 24, { message: 'font 24' });
  await kb().press('Control+<');
  await kb().press('Control+<');
  await eventually(async () => (await byId(box.id)).style.fontSize === 18, { message: 'font 18' });
  await kb().press('Delete');
  await eventually(async () => (await objects()).length === 3);
});

test('a rectangle holds text: double-click to edit, typing replaces it', async () => {
  await clickEmpty();
  const p = await screen(228, 222);
  await ctx.page.mouse.dblclick(p.x, p.y);
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();
  assert.equal((await state()).editingId, 'box-a');
  await kb().type('Label');
  await kb().press('Escape');
  await eventually(async () => (await byId('box-a')).text?.content.content[0].content[0].text === 'Label', { message: 'shape text' });
  const a = await byId('box-a');
  assert.equal(a.text.verticalAlign, 'middle');
  assert.equal(a.text.style.align, 'center');
  assert.equal(await canvas().locator('[data-text-of="box-a"]').innerText(), 'Label');

  // With the shape selected, typing starts editing and replaces its text (as in PowerPoint).
  assert.deepEqual((await state()).selection, ['box-a']);
  await kb().type('New');
  await kb().press('Escape');
  await eventually(async () => (await byId('box-a')).text?.content.content[0].content[0].text === 'New', { message: 'replaced' });
  await eventually(async () => (await readSlide()).objects[0].text?.content.content[0].content[0].text === 'New', { message: 'saved' });

  // Emptied text is removed from the shape.
  assert.deepEqual(await state(), { ...(await state()), selection: ['box-a'], editingId: null });
  await kb().press('Enter');
  await eventually(async () => (await state()).editingId === 'box-a' && JSON.stringify(await state()), { message: 'editing on Enter' });
  await ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor({ timeout: 5000 });
  await kb().press('Control+A');
  await kb().press('Delete');
  await kb().press('Escape');
  await eventually(async () => (await byId('box-a')).text === undefined, { message: 'text removed' });
});

test('the yellow handle rounds the corners of a rectangle', async () => {
  await clickEmpty();
  await clickAt(150, 180);
  const handle = canvas().locator('[data-handle="radius"]');
  const b = await handle.boundingBox();
  const k = await pxPerPt();
  await ctx.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await ctx.page.mouse.down();
  await ctx.page.mouse.move(b.x + b.width / 2 + 10, b.y + b.height / 2, { steps: 3 });
  await ctx.page.mouse.move(b.x + b.width / 2 + 20, b.y + b.height / 2, { steps: 3 });
  await ctx.page.mouse.up();
  const r = (await byId('box-a')).cornerRadius;
  assert.ok(Math.abs(r - 34 / k) < 1, `radius ${r}, expected about ${34 / k}`);
  await kb().press('Control+Z');
  await eventually(async () => (await byId('box-a')).cornerRadius === 0, { message: 'one undo step' });
});

test('smart guides snap a dragged object to the slide centre (Alt turns them off)', async () => {
  await clickEmpty();
  const k = await pxPerPt();
  const from = await screen(150, 180);
  // box-a's centre is at x = 228; the slide's at 480. Aim 3 px short: it snaps.
  const dx = (480 - 228) * k - 3;
  await ctx.page.mouse.move(from.x, from.y);
  await ctx.page.mouse.down();
  await ctx.page.mouse.move(from.x + dx / 2, from.y, { steps: 4 });
  await ctx.page.mouse.move(from.x + dx, from.y, { steps: 4 });
  assert.ok((await ctx.page.locator('.selection-overlay line.guide').count()) > 0, 'guide shown');
  await ctx.page.mouse.up();
  assert.equal(await ctx.page.locator('.selection-overlay line.guide').count(), 0);
  const a = await byId('box-a');
  await kb().press('Control+Z');
  assert.equal(a.x + a.width / 2, 480);
  await eventually(async () => (await byId('box-a')).x === 120);

  await ctx.page.keyboard.down('Alt');
  await ctx.page.mouse.move(from.x, from.y);
  await ctx.page.mouse.down();
  await ctx.page.mouse.move(from.x + dx, from.y, { steps: 6 });
  await ctx.page.mouse.up();
  await ctx.page.keyboard.up('Alt');
  const free = await byId('box-a');
  await kb().press('Control+Z');
  await eventually(async () => (await byId('box-a')).x === 120);
  assert.ok(Math.abs(free.x + free.width / 2 - 480 + 3 / k) < 0.05, `unsnapped ${free.x}`);
  assert.equal(free.y, 150);
});

test('with AutoSave off, changes wait for Save', async () => {
  // The switch is in the header's File ▾ menu; the button opens and closes it.
  const menu = ctx.page.getByRole('button', { name: 'File', exact: true });
  const autosave = ctx.page.getByRole('switch', { name: 'AutoSave' });
  await menu.click();
  await autosave.uncheck();
  await menu.click();
  try {
  await clickAt(150, 180);
  assert.deepEqual((await state()).selection, ['box-a']);
  await kb().press('ArrowRight');
  await eventually(async () => (await byId('box-a')).x === 121, { message: 'nudged' });
  await eventually(async () => (await state()).save === 'modified', { message: 'modified' });
  assert.equal(await ctx.page.locator('[data-save-state]').getAttribute('data-save-state'), 'modified');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal((await readSlide()).objects[0].x, 120, 'not written yet');
  await kb().press('Control+S');
  await eventually(async () => (await readSlide()).objects[0].x === 121, { message: 'saved by Ctrl+S' });
  await eventually(async () => (await state()).save === 'saved');
  } finally {
    if (!(await autosave.isVisible())) await menu.click();
    await autosave.check();
    await menu.click();
  }
  await ctx.page.locator('main.canvas').focus();
  await kb().press('ArrowLeft');
  await eventually(async () => (await readSlide()).objects[0].x === 120, { message: 'autosaved again' });
});

test('a shared theme file colours objects by name and is followed', async () => {
  const themePath = join(ctx.deck, '..', 'theme.json');
  await writeFile(themePath, JSON.stringify({ name: 'Lab', colors: { accent1: '#112233' } }, null, 2));
  await ctx.page.evaluate(() => window.__combodeckDebug.session.execute('deck.setTheme', { path: '../theme.json' }));
  await eventually(async () => JSON.parse(await readFile(join(ctx.deck, 'deck.json'), 'utf8')).theme === '../theme.json', {
    message: 'deck names the theme',
  });
  await eventually(() => existsSync(join(ctx.deck, 'snapshots', 'theme.json')), { message: 'bundle keeps a copy' });

  await clickAt(150, 180);
  await ctx.page.getByRole('button', { name: 'Fill color', exact: true }).click();
  await ctx.page.locator('.color-popover [data-color="accent1"]').click();
  await eventually(async () => (await byId('box-a')).fill === 'accent1', { message: 'fill by name' });
  const shape = canvas().locator('[data-object-id="box-a"] rect').first();
  await eventually(async () => (await shape.getAttribute('fill')) === '#112233', { message: 'drawn in the theme colour' });

  // Edit the theme file (as a figure script's project would): the slide follows.
  await writeFile(themePath, JSON.stringify({ name: 'Lab', colors: { accent1: '#445566' } }, null, 2));
  await eventually(async () => (await shape.getAttribute('fill')) === '#445566', { message: 'theme followed' });

  // New shapes take the theme's defaults (named colours, so they follow the theme too).
  await ctx.page.getByRole('tab', { name: 'Draw' }).click();
  await ctx.page.locator('[data-command="insert.rect"]').click();
  await clickAt(500, 460);
  const added = (await objects()).at(-1);
  assert.equal(added.fill, 'light');
  assert.equal(added.stroke.color, 'accent1');
});
