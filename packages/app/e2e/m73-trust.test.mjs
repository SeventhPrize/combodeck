// v1 review end-to-end: Trusted Folders (decision 0051). A deck reads files outside its folder only
// from a trusted folder: until then the canvas shows a bar naming them, and trusting the folder it
// suggests reads them at once. File › Trusted Folders lists the folder and removes it.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  await mkdir(join(tmp, 'data'));
  await writeFile(join(tmp, 'data', 'results.json'), JSON.stringify({ test: { acc: 0.9123 } }));
  // A hidden folder beside the deck (like .ssh), and a project that asks for LuaLaTeX.
  await mkdir(join(tmp, '.secret'));
  await writeFile(join(tmp, '.secret', 'key.json'), JSON.stringify({ k: 'SECRET' }));
  // The deck's own project file, inside its folder (so it is read), asks for LuaLaTeX.
  await writeFile(join(deck, 'project.toml'), 'engine = "lualatex"\n');
  const deckJson = JSON.parse(await readFile(join(deck, 'deck.json'), 'utf8'));
  await writeFile(join(deck, 'deck.json'), JSON.stringify({ ...deckJson, project: 'project.toml' }, null, 2));
  // Nothing trusted: not the temp folder the other tests trust, and a fresh profile.
  const { app, page } = await launchOn(deck, { COMBODECK_TRUSTED_FOLDERS: '', COMBODECK_STATE_DIR: join(tmp, 'state') });
  ctx = { app, page, deck };
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const canvasText = () => ctx.page.getByTestId('slide-canvas').evaluate((el) => el.textContent);

test('a file outside the deck is read only once its folder is trusted', async () => {
  const slide = await ctx.page.evaluate(() => window.__combodeckDebug.state().currentSlideId);
  await exec('object.add', { slide, object: { type: 'text', id: 'acc', x: 60, y: 60, width: 600, height: 50, content: 'Accuracy {{../data/results.json#/test/acc | .1%}}' } });
  const bar = ctx.page.getByTestId('trust-bar');
  await bar.waitFor({ timeout: 10000 });
  assert.match(await bar.textContent(), /results\.json from outside its folder/);
  assert.ok(!(await canvasText()).includes('91.2%'), 'the value is not read');

  await bar.getByRole('button', { name: 'Trust Folder data' }).click();
  await eventually(async () => (await canvasText()).includes('Accuracy 91.2%'), { message: 'value read after trusting', timeout: 10000 });
  await eventually(async () => (await bar.count()) === 0, { message: 'bar gone' });

  // File › Trusted Folders lists the folder; Remove takes it off the list.
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('file.trustedFolders'));
  const list = ctx.page.getByTestId('trust-list');
  await eventually(async () => ((await list.textContent()) ?? '').includes(join(tmp, 'data')), { message: 'folder listed' });
  await list.getByRole('button', { name: 'Remove' }).click();
  await ctx.page.getByText('Nothing is trusted yet.').waitFor();
  await ctx.page.getByRole('dialog', { name: 'Trusted Folders' }).getByRole('button', { name: 'Close', exact: true }).click();
});

test('a hidden folder is never offered with one click (v1 review, second round)', async () => {
  const slide = await ctx.page.evaluate(() => window.__combodeckDebug.state().currentSlideId);
  await exec('object.add', { slide, object: { type: 'text', id: 'key', x: 60, y: 160, width: 600, height: 50, content: 'Key {{../.secret/key.json#/k}}' } });
  const bar = ctx.page.getByTestId('trust-bar');
  await bar.waitFor({ timeout: 10000 });
  // results.json (the folder trusted above was removed) and .secret/key.json: their shared folder
  // would let in .secret, so no folder is offered with one click.
  await eventually(async () => ((await bar.getAttribute('title')) ?? '').includes('key.json'), { message: 'key.json refused' });
  assert.equal(await bar.getByRole('button', { name: /^Trust Folder/ }).count(), 0, 'no one-click button for .secret');
  assert.ok(!(await canvasText()).includes('SECRET'));
  await bar.getByRole('button', { name: 'Close' }).click();
});

test('a deck outside the trusted folders cannot run LuaLaTeX (v1 review, second round)', async () => {
  const reply = await eventually(
    async () => {
      const r = await ctx.page.evaluate(() => window.combodeck.latex.render({ id: 'lua1', source: 'x' }));
      return !r.ok && /LuaLaTeX can read any file/.test(r.error.message) ? r : null;
    },
    { message: 'LuaLaTeX refused', timeout: 30000, interval: 500 },
  );
  assert.match(reply.error.message, /File › Trusted Folders/);
});

test('the window stays on ComboDeck: no navigation, no new windows (v1 review)', async () => {
  const before = ctx.page.url();
  // http (not https), so nothing opens in the user's browser either.
  await ctx.page.evaluate(() => {
    window.location.href = 'http://127.0.0.1:9/elsewhere';
  });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(ctx.page.url(), before);
  assert.equal(await ctx.page.evaluate(() => window.open('http://127.0.0.1:9/popup') === null), true);
  assert.equal(ctx.app.windows().length, 1);
  // The slide is still there and editable.
  // (Playwright would wait for the stopped navigation to finish, so the page is asked directly.)
  assert.equal(await ctx.page.evaluate(() => document.querySelector('[data-testid=slide-canvas]') !== null), true);
});
