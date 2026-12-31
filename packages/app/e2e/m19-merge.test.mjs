// M19 end-to-end: data merge and print sheets (decision 0024). A template slide with `{{column}}`
// placeholders follows a CSV file in the deck folder: one merged slide per row, refreshed when the
// file changes, settings from the Slide panel. A print-sheet PDF lays the slides N-up on paper.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await writeFile(join(deck, 'people.csv'), 'name,role\nAda,Analyst\nAlan,Logician\n');
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () => ctx.page.evaluate(() => ({ current: window.__combodeckDebug.state().currentSlideId, undo: window.__combodeckDebug.session.undoLabel }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const merged = async () => (await doc()).slides.filter((s) => s.parent === 'card' && s.mergeRow).map((s) => s.id);
const readJson = async (path) => JSON.parse(await readFile(join(ctx.deck, path), 'utf8'));
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const canvasText = () => ctx.page.getByTestId('slide-canvas').evaluate((el) => el.textContent);

test('a template follows its CSV file: one slide per row, placeholders filled', async () => {
  await exec('slide.add', { id: 'card' });
  await exec('object.add', { slide: 'card', object: { type: 'text', id: 'who', x: 100, y: 100, width: 500, height: 60, content: '{{name}} the {{role}} ({{#}} of {{##}})' } });
  // Only the settings: the app reads the file and makes the slides.
  await exec('slide.merge', { id: 'card', source: 'people.csv', key: 'name' });
  await eventually(async () => (await merged()).join() === 'card-ada,card-alan', { message: 'merged slides made' });
  assert.equal((await doc()).slides.find((s) => s.id === 'card').hidden, true, 'the template is hidden');
  await eventually(async () => (await readJson('slides/card-alan.json')).mergeRow?.values.role === 'Logician', { message: 'saved' });
  await go('card-alan');
  await eventually(async () => (await canvasText()).includes('Alan the Logician (2 of 2)'), { message: 'placeholders filled' });
  await assert.doesNotReject(ctx.page.getByTestId('merge-row').waitFor());
  // The file changes: a new row adds a slide; the slides keep their ids.
  await writeFile(join(ctx.deck, 'people.csv'), 'name,role\nAda,Countess\nAlan,Logician\nGrace,Admiral\n');
  await eventually(async () => (await merged()).join() === 'card-ada,card-alan,card-grace', { message: 'refreshed', timeout: 10000 });
  assert.equal((await state()).undo, 'Refresh merge');
  await eventually(async () => (await canvasText()).includes('Alan the Logician (2 of 3)'), { message: 'count updated' });
});

test('the Slide panel shows the merge and changes its settings', async () => {
  // The template is hidden from the show but still listed in the sorter.
  await go('card');
  await eventually(async () => (await ctx.page.getByTestId('merge-status').textContent()) === 'Up to date', { message: 'status' });
  assert.equal(await ctx.page.getByTestId('merge-count').textContent(), '3');
  await ctx.page.getByLabel('Slide names from').selectOption('');
  await eventually(async () => (await merged()).join() === 'card-row1,card-row2,card-row3', { message: 'renamed by row' });
  await ctx.page.getByRole('button', { name: 'Remove merge' }).click();
  await eventually(async () => (await merged()).length === 0, { message: 'unmerged' });
  const card = (await doc()).slides.find((s) => s.id === 'card');
  assert.equal(card.merge, undefined);
  assert.equal(card.hidden, undefined);
  await ctx.page.evaluate(() => window.__combodeckDebug.session.undo());
  await eventually(async () => (await merged()).length === 3, { message: 'undo restores the merged slides' });
});

test('a print sheet lays the slides out N-up on paper with crop marks', async () => {
  // The dialog says when a slide does not fit (960 × 540 pt slides on US Letter).
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('file.exportSheet'));
  await eventually(async () => /too small to hold one slide/.test(await ctx.page.getByTestId('sheet-summary').textContent()), { message: 'too big for Letter' });
  await ctx.page.getByLabel('Paper').selectOption('a3');
  await ctx.page.getByRole('checkbox', { name: 'Landscape' }).check();
  // The demo deck is in inches.
  await ctx.page.getByLabel('Left and right margins').fill('0.25');
  await ctx.page.getByLabel('Top and bottom margins').fill('0.25');
  await eventually(async () => /holds one slide/.test(await ctx.page.getByTestId('sheet-summary').textContent()), { message: 'fits on A3' });
  await ctx.page.getByRole('button', { name: 'Cancel' }).click();

  const deck = await doc();
  const visible = deck.slides.filter((s) => !s.hidden);
  const out = join(ctx.deck, '..', 'm19-sheet.pdf');
  const sheet = { paper: { width: 2100, height: 1300 }, landscape: true, margin: 36, gap: 0, bleed: 9, marks: true };
  await ctx.page.evaluate(([p, s]) => window.__combodeckDebug.exportPdf(p, false, false, s), [out, sheet]);
  const pages = await measurePdf(out);
  // 978 × 558 pt cells (slide + bleed) inside 2028 × 1228 pt: 2 × 2 per sheet.
  assert.equal(pages.length, Math.ceil(visible.length / 4));
  for (const p of pages) {
    assert.ok(Math.abs(p.width - 2100) < 0.5 && Math.abs(p.height - 1300) < 0.5, `paper size ${p.width} × ${p.height}`);
  }
  const at = visible.findIndex((s) => s.id === 'card-row2');
  assert.match(pages[Math.floor(at / 4)].text, /Alan the Logician/);
  // Crop marks: 0.25 pt lines, all outside the grid of cells with their bleed (x 72…2028, y 92…1208).
  const marks = pages[0].strokes.filter((s) => Math.abs(s.lineWidth - 0.25) < 0.01);
  assert.ok(marks.length > 0, 'crop marks drawn');
  for (const m of marks) assert.ok(m.y + m.h <= 92.5 || m.y >= 1207.5 || m.x + m.w <= 72.5 || m.x >= 2027.5, `mark ${JSON.stringify(m)} outside the grid`);
});

test('theme: columns give each card its own colors, in the editor and the thumbnails (decision 0040)', async () => {
  await writeFile(join(ctx.deck, 'cards.csv'), 'name,theme:accent1,theme:background\nFire,#c0392b,#fdebd0\nWater,#2471a3,\n');
  await exec('slide.add', { id: 'tc' });
  await exec('object.add', { slide: 'tc', object: { type: 'rect', id: 'card-banner', x: 100, y: 100, width: 300, height: 80, fill: 'accent1' } });
  await exec('slide.merge', { id: 'tc', source: 'cards.csv', key: 'name' });
  const cards = async () => (await doc()).slides.filter((s) => s.parent === 'tc' && s.mergeRow).map((s) => s.id);
  await eventually(async () => (await cards()).join() === 'tc-fire,tc-water', { message: 'cards made' });

  const bannerFill = (root) => root.locator('[data-object-id="card-banner"] rect').first().getAttribute('fill');
  const background = (root) => root.locator('.cd-slide').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const canvas = ctx.page.getByTestId('slide-canvas');
  const thumb = (id) => ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`);

  await go('tc-fire');
  await eventually(async () => (await bannerFill(canvas)) === '#c0392b', { message: 'the Fire banner is red' });
  assert.equal(await background(canvas), 'rgb(253, 235, 208)', 'the Fire card background');
  assert.equal(await bannerFill(thumb('tc-fire')), '#c0392b', 'the thumbnail follows');
  await go('tc-water');
  await eventually(async () => (await bannerFill(canvas)) === '#2471a3', { message: 'the Water banner is blue' });
  // An empty cell keeps the theme's background; the template keeps the theme's colors.
  const themeBackground = await background(thumb('tc'));
  assert.equal(await background(canvas), themeBackground);
  assert.notEqual(await bannerFill(thumb('tc')), '#2471a3');

  // Editing the file recolors the cards.
  await writeFile(join(ctx.deck, 'cards.csv'), 'name,theme:accent1,theme:background\nFire,#1e8449,#fdebd0\nWater,#2471a3,\n');
  await go('tc-fire');
  await eventually(async () => (await bannerFill(canvas)) === '#1e8449', { message: 'recolored from the file', timeout: 10000 });
});
