// M26 end-to-end: the presenting tools (pen, laser, highlight box, arrow, erase all ink) and
// presenter view (Alt+F5): the current and next slide, the notes with math, the timer and an
// audience window (COMBODECK_AUDIENCE=window opens it on the same screen, as without a second one).
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

let ctx;
let page;
let tmp;

before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  ctx = await launchOn(deck, { COMBODECK_AUDIENCE: 'window' });
  page = ctx.page;
  await page.evaluate(() => {
    const d = window.__combodeckDebug;
    const first = d.session.deck.slides.find((s) => !s.hidden).id;
    d.session.execute('slide.setNotes', { id: first, notes: 'Open with the estimate $\\hat\\theta = \\bar X$.' });
  });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const show = () => page.getByTestId('presenter');
const ink = () => show().getByTestId('show-ink');
const marks = (kind) => ink().locator(`[data-ink="${kind}"]`).count();

/** Drag across the slide from (x0, y0) to (x1, y1), as fractions of the slide's size. */
async function drag(x0, y0, x1, y1, target = ink()) {
  const box = await target.boundingBox();
  await page.mouse.move(box.x + x0 * box.width, box.y + y0 * box.height);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + (x0 + ((x1 - x0) * i) / 6) * box.width, box.y + (y0 + ((y1 - y0) * i) / 6) * box.height);
  await page.mouse.up();
}

test('the pen draws, the highlight box marks, E erases, and the arrow clicks to the next slide', async () => {
  await page.keyboard.press('F5');
  await show().waitFor();
  assert.equal(await show().getAttribute('data-tool'), 'arrow');

  await page.keyboard.press('Control+P');
  assert.equal(await show().getAttribute('data-tool'), 'pen');
  await drag(0.2, 0.3, 0.6, 0.5);
  assert.equal(await marks('pen'), 1);
  // Drawing does not change slides.
  assert.equal(await show().getAttribute('data-index'), '0');

  await page.keyboard.press('H');
  assert.equal(await show().getAttribute('data-tool'), 'highlight');
  await drag(0.1, 0.1, 0.4, 0.25);
  assert.equal(await marks('box'), 1);
  const rect = ink().locator('[data-ink="box"]');
  assert.ok(Number(await rect.getAttribute('width')) > 100, 'the box spans the drag');

  // Ink belongs to its slide: the next slide is clean and the first keeps its ink.
  await page.keyboard.press('ArrowRight');
  assert.equal(await marks('pen') + (await marks('box')), 0);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await marks('pen'), 1);
  assert.equal(await marks('box'), 1);

  await page.keyboard.press('E');
  assert.equal(await marks('pen') + (await marks('box')), 0);

  // The arrow (Ctrl+A) clicks through again; with the pen a click does not.
  await page.keyboard.press('Control+P');
  await show().click({ position: { x: 20, y: 20 } });
  assert.equal(await show().getAttribute('data-index'), '0');
  await page.keyboard.press('Control+A');
  assert.equal(await show().getAttribute('data-tool'), 'arrow');
  await show().click({ position: { x: 20, y: 20 } });
  assert.equal(await show().getAttribute('data-index'), '1');
  await page.keyboard.press('Escape');
  await show().waitFor({ state: 'detached' });
});

test('the laser pointer follows the mouse and leaves no ink', async () => {
  await page.keyboard.press('F5');
  await show().waitFor();
  await page.keyboard.press('Control+L');
  assert.equal(await show().getAttribute('data-tool'), 'laser');
  const box = await ink().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 5);
  await ink().getByTestId('laser').waitFor();
  assert.equal(await marks('pen') + (await marks('box')), 0);
  // Ctrl+L again goes back to the arrow and the dot goes away.
  await page.keyboard.press('Control+L');
  assert.equal(await show().getAttribute('data-tool'), 'arrow');
  assert.equal(await ink().getByTestId('laser').count(), 0);
  await page.keyboard.press('Escape');
  await show().waitFor({ state: 'detached' });
});

test('presenter view shows the slide, the next one, the notes and a timer, with an audience window', async () => {
  await page.keyboard.press('Alt+F5');
  const pv = page.getByTestId('presenter-view');
  await pv.waitFor();
  assert.equal(await pv.getAttribute('data-index'), '0');
  // Notes are drawn as rich text, math included.
  const notes = pv.getByTestId('pv-notes');
  await notes.getByText('Open with the estimate').waitFor();
  assert.ok((await notes.locator('svg').count()) > 0, 'the notes math is drawn');
  // The timer runs.
  const t0 = await pv.getByTestId('pv-timer').textContent();
  assert.match(t0, /^\d\d:\d\d$/);
  await eventually(async () => (await pv.getByTestId('pv-timer').textContent()) !== t0, { timeout: 4000, message: 'timer ticks' });

  // The audience window shows the same slide and follows the presenter.
  const audience = await eventually(() => ctx.app.windows().find((w) => w !== page), { message: 'audience window' });
  await audience.getByTestId('audience').waitFor();
  assert.equal(await audience.getByTestId('audience').getAttribute('data-index'), '0');
  assert.ok((await audience.locator('[data-object-id]').count()) > 0, 'the audience sees the slide');
  await page.keyboard.press('ArrowRight');
  assert.equal(await pv.getAttribute('data-index'), '1');
  await eventually(async () => (await audience.getByTestId('audience').getAttribute('data-index')) === '1', { message: 'audience follows' });
  assert.ok(await pv.getByText('This slide has no notes.').isVisible());

  // Ink drawn in presenter view shows on the audience screen.
  await pv.getByRole('button', { name: 'Pen' }).click();
  await drag(0.2, 0.3, 0.6, 0.5, pv.locator('.pv-current').getByTestId('show-ink'));
  await eventually(async () => (await audience.locator('[data-ink="pen"]').count()) === 1, { message: 'ink on the audience screen' });
  await pv.getByRole('button', { name: 'Erase ink' }).click();
  assert.equal(await audience.locator('[data-ink="pen"]').count(), 0);

  await page.keyboard.press('Escape');
  await pv.waitFor({ state: 'detached' });
  await eventually(() => ctx.app.windows().length === 1, { message: 'audience window closed' });
});
