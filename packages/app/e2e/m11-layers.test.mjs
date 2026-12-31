// M11 end-to-end: the layers panel lists the slide's objects front first; renaming, hiding,
// locking and reordering from it; locked objects are clicked through on the canvas and do not
// move; human-owned objects are refused to `combodeck apply` (an agent) but not to the user.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { APP_DIR, DEMO, eventually, launchOn } from './helpers.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');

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
const selection = () => ctx.page.evaluate(() => window.__combodeckDebug.state().selection);
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const canvas = () => ctx.page.getByTestId('slide-canvas');
const layers = () => ctx.page.getByTestId('layers');
const row = (id) => layers().locator(`[data-layer-id="${id}"]`);

let slide;
const objects = async () => (await doc()).slides.find((s) => s.id === slide).objects;
const object = async (id) => (await objects()).find((o) => o.id === id);

async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await ctx.page.evaluate(() => window.__combodeckDebug.state().zoom));
  return { x: box.x + x * k, y: box.y + y * k };
}

test('lists objects front first; renames, hides and reorders them', async () => {
  await ctx.page.getByRole('tab', { name: 'Home', exact: true }).click();
  await ctx.page.locator('[data-command="slide.new"]').click();
  slide = await canvas().getAttribute('data-slide-id');
  await exec('object.add', { slide, object: { type: 'rect', id: 'back', x: 100, y: 100, width: 300, height: 200, fill: '#cc3333' } });
  await exec('object.add', { slide, object: { type: 'ellipse', id: 'front', x: 150, y: 150, width: 100, height: 100, fill: '#33cc33' } });
  await ctx.page.getByRole('tab', { name: 'Layers' }).click();
  const ids = await layers().locator('.layer-list[aria-label="Layers"] > .layer-row').evaluateAll((els) => els.map((e) => e.dataset.layerId));
  assert.deepEqual(ids, ['front', 'back']);

  // Click selects; double-click renames.
  await row('back').locator('.layer-name').click();
  assert.deepEqual(await selection(), ['back']);
  await row('back').locator('.layer-name').dblclick();
  await layers().getByLabel('Layer name').fill('Backdrop');
  await layers().getByLabel('Layer name').press('Enter');
  assert.equal((await object('back')).name, 'Backdrop');
  assert.equal(await row('back').locator('.layer-name').textContent(), 'Backdrop');

  // Hide and show.
  await row('front').getByRole('button', { name: 'Hide' }).click();
  assert.equal((await object('front')).hidden, true);
  assert.equal(await canvas().locator('[data-object-id="front"]').count(), 0);
  await row('front').getByRole('button', { name: 'Show' }).click();
  assert.equal((await object('front')).hidden, undefined);
  assert.equal(await canvas().locator('[data-object-id="front"]').count(), 1);

  // Drag the back object above the front one.
  await row('back').dragTo(row('front'));
  await eventually(async () => (await objects()).map((o) => o.id).join() === 'front,back', { message: 'reordered' });
  // Undo puts it back.
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('edit.undo'));
  assert.deepEqual((await objects()).map((o) => o.id), ['back', 'front']);
});

test('a locked object is clicked through and does not move', async () => {
  await row('front').getByRole('button', { name: 'Lock' }).click();
  assert.equal((await object('front')).locked, true);
  // A click on the locked oval selects the rectangle behind it.
  const p = await screen(200, 200);
  await ctx.page.mouse.click(p.x, p.y);
  assert.deepEqual(await selection(), ['back']);
  // Select-all leaves it out.
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('edit.selectAll'));
  assert.deepEqual(await selection(), ['back']);
  // Selected from the panel it shows no handles, and the arrow keys leave it.
  await row('front').locator('.layer-name').click();
  assert.deepEqual(await selection(), ['front']);
  assert.equal(await ctx.page.locator('.selection-overlay [data-handle]').count(), 0);
  await canvas().focus();
  await ctx.page.keyboard.press('ArrowRight');
  assert.equal((await object('front')).x, 150);
  await row('front').getByRole('button', { name: 'Unlock' }).click();
  assert.equal((await object('front')).locked, undefined);
});

test('human-owned objects are read-only to agents, not to the user', async () => {
  await row('back').getByRole('button', { name: 'Mark human-owned' }).click();
  assert.equal((await object('back')).owner, 'human');
  // AutoSave writes it; an agent's script is then refused, all or nothing.
  await eventually(async () => (await readFile(join(ctx.deck, 'slides', `${slide}.json`), 'utf8')).includes('"owner": "human"'), { message: 'saved' });
  const script = join(tmp, 'script.json');
  await writeFile(
    script,
    JSON.stringify([
      { command: 'object.update', args: { slide, id: 'front', props: { fill: '#0000ff' } } },
      { command: 'object.update', args: { slide, id: 'back', props: { fill: '#0000ff' } } },
    ]),
  );
  const refused = spawnSync(process.execPath, [CLI, 'apply', ctx.deck, script], { encoding: 'utf8' });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /step 2.*"back" is human-owned/);
  // With --human (the user's own script) it applies.
  const allowed = spawnSync(process.execPath, [CLI, 'apply', ctx.deck, script, '--human'], { encoding: 'utf8' });
  assert.equal(allowed.status, 0, allowed.stderr);
  await eventually(async () => (await object('back')).fill === '#0000ff', { message: 'file change reached the app', timeout: 10000 });
  // The user in the app can still move it.
  await exec('object.move', { slide, ids: ['back'], dx: 10, dy: 0 });
  assert.equal((await object('back')).x, 110);
});
