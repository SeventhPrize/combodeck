// M6 end-to-end (the milestone's done-check): with the app open, a script adds a slide with a
// live figure and an equation through `combodeck apply`, and a hand edit adds another by writing
// the bundle files; the open app shows both. Then the CLI renders PNGs and a PDF of the deck.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { APP_DIR, eventually, launchOnDemo } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';
import { decodePng, solidPng } from './png.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');
const exec = promisify(execFile);

/** Run the CLI as a separate process, as a script or an LLM agent would. */
async function combodeck(args, input) {
  const child = exec(process.execPath, [CLI, ...args], { env: { ...process.env, COMBODECK_DECK: '' } });
  if (input !== undefined) {
    child.child.stdin.end(input);
  }
  return child;
}

let ctx;
let page;

before(async () => {
  ctx = await launchOnDemo();
  page = ctx.page;
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await mkdir(join(ctx.deck, '..', 'figs'), { recursive: true });
  await writeFile(join(ctx.deck, '..', 'figs', 'loss.png'), solidPng(400, 300, [40, 90, 200]));
});
after(async () => {
  await ctx?.close();
});

const canvas = () => page.getByTestId('slide-canvas');
const thumbs = () => page.locator('.sidebar .thumb');

test('combodeck apply adds a slide with a live figure and an equation; the open app shows it', async () => {
  const script = [
    { command: 'slide.add', args: { id: 'results' } },
    {
      command: 'object.add',
      args: { slide: 'results', object: { type: 'text', id: 'results-title', x: 54, y: 30, width: 852, height: 50, style: { fontSize: 32, bold: true }, content: 'Results' } },
    },
    { command: 'object.add', args: { slide: 'results', object: { type: 'image', id: 'loss-fig', x: 54, y: 110, width: 420, live: { path: '../figs/loss.png' } } } },
    {
      command: 'object.add',
      args: { slide: 'results', object: { type: 'text', id: 'results-eq', x: 500, y: 140, width: 400, height: 80, content: 'Loss:\n$$L(\\theta) = \\frac{1}{n}\\sum_i \\ell_i(\\theta)$$' } },
    },
  ];
  const { stdout } = await combodeck(['apply', ctx.deck, '-'], JSON.stringify(script));
  assert.deepEqual(JSON.parse(stdout).snapshots, ['snapshots/loss-fig.png']);

  await eventually(async () => (await thumbs().count()) === 5, { message: 'new slide in the sidebar', timeout: 10_000 });
  await page.locator('.sidebar .thumb[data-slide-id=results]').click();
  const fig = canvas().locator('[data-object-id="loss-fig"] img');
  await eventually(() => fig.evaluate((el) => el.complete && el.naturalWidth === 400), { message: 'figure shown' });
  await eventually(async () => (await canvas().locator('[data-object-id="results-eq"] .cd-math:not(.pending) svg').count()) === 1, {
    message: 'equation typeset',
  });
  // The figure is live: a new plot shows up without any action.
  await writeFile(join(ctx.deck, '..', 'figs', 'loss.png'), solidPng(300, 300, [200, 60, 40]));
  await eventually(() => fig.evaluate((el) => el.complete && el.naturalWidth === 300), { message: 'figure updated', timeout: 10_000 });
});

test('a hand edit to the bundle files shows up too', async () => {
  const slide = {
    id: 'notes',
    objects: [{ type: 'text', id: 'notes-body', x: 54, y: 54, width: 600, height: 40, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Written by hand' }] }] } }],
  };
  await writeFile(join(ctx.deck, 'slides', 'notes.json'), `${JSON.stringify(slide, null, 2)}\n`);
  const deckJson = JSON.parse(await readFile(join(ctx.deck, 'deck.json'), 'utf8'));
  deckJson.slides.push('notes');
  await writeFile(join(ctx.deck, 'deck.json'), `${JSON.stringify(deckJson, null, 2)}\n`);
  await eventually(async () => (await thumbs().count()) === 6, { message: 'hand-written slide', timeout: 10_000 });
  await page.locator('.sidebar .thumb[data-slide-id=notes]').click();
  await canvas().getByText('Written by hand').waitFor();
});

test('combodeck check, render --png and export work on the deck the app has open', async () => {
  const { stdout: ok } = await combodeck(['check', ctx.deck]);
  assert.match(ok, /^ok: 6 slides/);

  const out = join(ctx.deck, '..', 'png');
  const { stdout } = await combodeck(['render', ctx.deck, '--png', '--dpi', '96', '--slides', 'results', '-o', out]);
  assert.deepEqual(stdout.trim().split('\n'), [join(out, 'results.png')]);
  const shot = decodePng(await readFile(join(out, 'results.png')));
  assert.equal(shot.width, 1280);
  assert.equal(shot.height, 720);
  // Inside the figure: the latest plot (red), from the snapshot the app keeps current.
  const [r, g, b] = shot.pixel(Math.round((54 + 210) * 4 / 3), Math.round((110 + 150) * 4 / 3));
  assert.ok(r > 150 && g < 100 && b < 100, `figure pixel ${r},${g},${b}`);

  const pdf = join(ctx.deck, '..', 'talk.pdf');
  await combodeck(['export', ctx.deck, '-o', pdf]);
  assert.equal((await measurePdf(pdf)).length, 6);
});
