// M20 end-to-end: live data depth (decision 0025). Live values in text follow a JSON file; the
// Insert Value dialog writes their placeholders; live tables read JSON; a live script makes its
// picture at the box size (on Run script, and by itself once the deck is allowed); a LaTeX box
// shows a float of the project's paper, numbered as in the paper, and follows the paper.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

const hasTex = spawnSync('pdflatex', ['--version'], { timeout: 30000 }).status === 0 && spawnSync('pdftocairo', ['-v'], { timeout: 30000 }).status === 0;

const PAPER = String.raw`\documentclass{article}
\begin{document}
\begin{table}[t]\centering
\caption{Results}\label{tab:res}
\begin{tabular}{lr}SGD & 0.91\\ Adam & 0.95\end{tabular}
\end{table}
\end{document}
`;

// Writes ../fig.svg at the box size, and what it was told, for the test to read.
const PLOT = `const fs = require('fs');
const w = Number(process.env.COMBODECK_WIDTH_IN) * 72, h = Number(process.env.COMBODECK_HEIGHT_IN) * 72;
fs.writeFileSync(process.env.COMBODECK_OUTPUT, '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="' + w + '" height="' + h + '" fill="#36c"/></svg>');
fs.writeFileSync('told.txt', [process.env.COMBODECK_WIDTH_IN, process.env.COMBODECK_HEIGHT_IN, process.env.COMBODECK_OBJECT].join(' '));
`;

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await writeFile(join(deck, 'results.json'), JSON.stringify({ test: { acc: 0.9123, n: 10000 }, runs: [{ m: 'SGD', acc: 0.91 }, { m: 'Adam', acc: 0.95 }] }));
  await writeFile(join(tmp, 'plot.js'), PLOT);
  await writeFile(join(tmp, 'main.tex'), PAPER);
  await writeFile(join(tmp, 'main.aux'), '\\relax\n\\newlabel{tab:res}{{7}{1}}\n');
  await writeFile(join(tmp, 'project.toml'), 'tex_root = "main.tex"\n');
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
const objectOf = async (slide, id) => (await doc()).slides.find((s) => s.id === slide).objects.find((o) => o.id === id);
const readJson = async (path) => JSON.parse(await readFile(join(ctx.deck, path), 'utf8'));
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const canvasText = () => ctx.page.getByTestId('slide-canvas').evaluate((el) => el.textContent);
const click = async (id) => {
  await ctx.page.getByTestId('slide-canvas').locator(`[data-object-id="${id}"]`).first().click({ position: { x: 3, y: 3 } });
  await eventually(async () => (await state()).selection.join() === id, { message: `${id} selected` });
};

test('live values show numbers from a data file and follow it', async () => {
  await exec('slide.add', { id: 'v1' });
  await go('v1');
  await exec('object.add', { slide: 'v1', object: { type: 'text', id: 'acc', x: 60, y: 60, width: 600, height: 50, content: 'Accuracy {{results.json#/test/acc | .1%}} on {{results.json#/test/n | ,d}} images' } });
  await eventually(async () => (await canvasText()).includes('Accuracy 91.2% on 10,000 images'), { message: 'values shown' });
  await eventually(async () => (await readJson('deck.json')).values?.['results.json']?.['/test/acc'] === 0.9123, { message: 'snapshot saved' });
  await writeFile(join(ctx.deck, 'results.json'), JSON.stringify({ test: { acc: 0.95, n: 12000 }, runs: [{ m: 'SGD', acc: 0.91 }, { m: 'Adam', acc: 0.95 }] }));
  await eventually(async () => (await canvasText()).includes('Accuracy 95.0% on 12,000 images'), { message: 'values refreshed', timeout: 10000 });
  // The text itself keeps the placeholders.
  assert.match(JSON.stringify((await objectOf('v1', 'acc')).content), /\{\{results\.json#\/test\/acc \| \.1%\}\}/);

  // The Insert Value dialog writes a placeholder from a picked value and format.
  await exec('object.update', { slide: 'v1', id: 'acc', props: { x: 60 } }); // nothing selected for a new box
  await ctx.page.evaluate((p) => window.__combodeckDebug.openValueDialog(p), join(ctx.deck, 'results.json'));
  await ctx.page.getByLabel('Value', { exact: true }).selectOption('/runs/1/acc');
  await ctx.page.getByRole('textbox', { name: 'Format', exact: true }).fill('.0%');
  await eventually(async () => (await ctx.page.getByTestId('value-preview').textContent()) === 'The slide shows: 95%', { message: 'preview' });
  await ctx.page.getByRole('button', { name: 'Insert', exact: true }).click();
  await eventually(async () => (await doc()).slides.find((s) => s.id === 'v1').objects.length === 2, { message: 'inserted' });
  const box = (await doc()).slides.find((s) => s.id === 'v1').objects[1];
  assert.match(JSON.stringify(box.content), /\{\{results\.json#\/runs\/1\/acc \| \.0%\}\}/);
  await eventually(async () => (await canvasText()).includes('95%'), { message: 'new value shown' });
});

test('a live table reads a JSON file', async () => {
  await ctx.page.evaluate((p) => window.__combodeckDebug.insertLiveTable(p), join(ctx.deck, 'results.json'));
  const table = async () => (await doc()).slides.find((s) => s.id === 'v1').objects.find((o) => o.type === 'table');
  await eventually(async () => (await table()) !== undefined, { message: 'table added' });
  const id = (await table()).id;
  // results.json is not a table at its top: point at the runs.
  await exec('object.update', { slide: 'v1', id, props: { live: { ...(await table()).live, pointer: '/runs' } } });
  await eventually(async () => (await table()).rows.length === 3, { message: 'rows from JSON', timeout: 8000 });
  assert.match(JSON.stringify((await table()).rows[2]), /Adam/);
});

test('a live script makes its picture at the box size', async () => {
  await exec('slide.add', { id: 's1' });
  await go('s1');
  await exec('object.add', { slide: 's1', object: { type: 'image', id: 'fig', x: 100, y: 100, width: 288, height: 144, live: { path: '../fig.svg', script: { command: 'node plot.js' } } } });
  await click('fig');
  // The script fields fold under a summary line (panel review): open them.
  await ctx.page.locator('.script-details > summary').click();
  assert.equal(await ctx.page.getByTestId('script-status').textContent(), 'Not run since the deck was opened');
  await ctx.page.getByRole('button', { name: 'Run script' }).click();
  await eventually(async () => /^Finished/.test(await ctx.page.getByTestId('script-status').textContent()), { message: 'ran', timeout: 20000 });
  assert.equal(await readFile(join(tmp, 'told.txt'), 'utf8'), '4 2 fig');
  await eventually(async () => (await ctx.page.getByTestId('picture-status').textContent()) === 'Up to date', { message: 'picture shown', timeout: 10000 });
  // Resizing does not run it until the deck is allowed to; then a resize does.
  await exec('object.update', { slide: 's1', id: 'fig', props: { width: 360 } });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await readFile(join(tmp, 'told.txt'), 'utf8'), '4 2 fig');
  await ctx.page.getByRole('checkbox', { name: /Run this deck's scripts by themselves/ }).check();
  await exec('object.update', { slide: 's1', id: 'fig', props: { width: 432 } });
  await eventually(async () => (await readFile(join(tmp, 'told.txt'), 'utf8')) === '6 2 fig', { message: 'ran again at the new size', timeout: 20000 });
  await ctx.page.getByRole('checkbox', { name: /Run this deck's scripts by themselves/ }).uncheck();
  // A failing command shows what it printed.
  await exec('object.update', { slide: 's1', id: 'fig', props: { live: { path: '../fig.svg', script: { command: 'node -e "console.error(42); process.exit(1)"' } } } });
  await ctx.page.getByRole('button', { name: 'Run script' }).click();
  await eventually(async () => (await ctx.page.getByTestId('script-status').textContent()) === 'Failed', { message: 'failed', timeout: 20000 });
  assert.match(await ctx.page.getByTestId('script-output').textContent(), /42/);
});

test('a LaTeX box shows a float of the paper, numbered as in the paper', { skip: !hasTex && 'needs pdflatex and pdftocairo' }, async () => {
  await exec('slide.add', { id: 'f1' });
  await go('f1');
  await eventually(async () => ctx.page.evaluate(() => window.__combodeckDebug.state().project?.paper !== undefined), { message: 'paper loaded', timeout: 10000 });
  const id = await ctx.page.evaluate(() => window.__combodeckDebug.insertPaperFloat({ label: 'tab:res' }));
  await eventually(async () => (await ctx.page.evaluate((i) => window.__combodeckDebug.latexBoxes()[i]?.status, id)) === 'ok', { message: 'compiled', timeout: 60000 });
  await eventually(async () => (await objectOf('f1', id)).source.includes('SGD & 0.91'), { message: 'source kept in the deck' });
  await ctx.page.getByLabel('Float of the paper').waitFor();
  assert.equal(await ctx.page.getByLabel('Float of the paper').inputValue(), 'label:tab:res');
  // The paper changes: the box follows.
  await writeFile(join(tmp, 'main.tex'), PAPER.replace('0.95', '0.97'));
  await eventually(async () => (await objectOf('f1', id)).source.includes('Adam & 0.97'), { message: 'followed the paper', timeout: 60000 });
});
