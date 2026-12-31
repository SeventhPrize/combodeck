#!/usr/bin/env node
/**
 * Take the screenshots the Markdown guides in `docs/guide/` show, so they match the app as it is.
 * Builds the guide decks (`guides/<name>/`) in a temp folder, opens each in the built app (run
 * `pnpm build` first) and saves PNGs to `docs/guide/images/`, and the README's picture of the window to
 * `docs/images/`.
 *
 *   node packages/app/scripts/guideShots.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eventually, launchOn } from '../e2e/helpers.mjs';

const repo = resolve(import.meta.dirname, '../../..');
const out = join(repo, 'docs', 'guide', 'images');
await mkdir(out, { recursive: true });
const work = await mkdtemp(join(tmpdir(), 'combodeck-guideshots-'));

/** Build a guide deck with `pnpm sandbox guide-<name>` into the temp folder; returns its path. */
function buildGuide(name, deckName) {
  const r = spawnSync(process.execPath, [join(repo, 'scripts', 'sandbox.mjs'), `guide-${name}`, '--no-launch'], {
    env: { ...process.env, COMBODECK_SANDBOX: work },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  if (r.status !== 0) throw new Error(`building the ${name} guide failed`);
  return join(work, `guide-${name}`, deckName);
}

/** The union of some element boxes, grown by `pad` pixels on every side. */
async function around(page, selectors, pad = 12) {
  const boxes = [];
  for (const s of selectors) {
    const b = await page.locator(s).first().boundingBox();
    if (!b) throw new Error(`nothing on screen for ${s}`);
    boxes.push(b);
  }
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  return { x, y, width: right - x, height: bottom - y };
}

async function shot(page, file, selectors, pad) {
  await page.screenshot({ path: join(out, file), clip: await around(page, selectors, pad) });
  console.log(`docs/guide/images/${file}`);
}

const ctx = { app: null };
try {
  const deck = buildGuide('equations', 'equations.combodeck');
  const { app, page } = await launchOn(deck);
  ctx.app = app;
  // A large window, so the slide is drawn near full size and the shots are sharp.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1600, 1000));
  await page.evaluate(() => window.__combodeckDebug.runAppCommand('view.zoomFit'));
  const slideIs = (id) => page.evaluate(() => window.__combodeckDebug.state().currentSlideId).then((s) => s === id);
  const goTo = async (id) => {
    for (let i = 0; i < 20 && !(await slideIs(id)); i++) await page.evaluate(() => window.__combodeckDebug.runAppCommand('slide.next'));
    await eventually(() => slideIs(id), { message: `slide ${id}` });
  };
  const leave = async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  };

  // The Insert tab's Math & Code group.
  await goTo('insert');
  await page.getByRole('tab', { name: 'Insert' }).click();
  const group = page.locator('[data-command="insert.equation"]').locator('xpath=ancestor::*[contains(@class, "rb-group")][1]');
  await page.screenshot({ path: join(out, 'equations-ribbon.png'), clip: await (async () => {
    const b = await group.boundingBox();
    return { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: b.height + 12 };
  })() });
  console.log('docs/guide/images/equations-ribbon.png');

  // A new equation, with the equation editor open.
  await page.locator('[data-command="insert.equation"]').click();
  const source = page.getByLabel('TeX source');
  await source.waitFor();
  await source.fill('e^{i\\pi} + 1 = 0');
  await page.locator('.math-preview mjx-container').waitFor();
  await shot(page, 'equations-editor.png', ['.math-popover'], 0);
  await source.press('Escape');
  await leave();

  // A numbered equation and a reference to it.
  await goTo('numbers');
  await shot(page, 'equations-numbered.png', ['[data-testid=slide-canvas] [data-object-id="numbers-ex"]'], 8);
  await app.close();
  ctx.app = null;

  // Getting Started: the whole window, with a shape selected so the Format panel shows its settings.
  {
    const started = await launchOn(buildGuide('getting-started', 'getting-started.combodeck'));
    ctx.app = started.app;
    const p = started.page;
    await started.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 860));
    await p.evaluate(() => window.__combodeckDebug.runAppCommand('view.zoomFit'));
    for (let i = 0; i < 20 && (await p.evaluate(() => window.__combodeckDebug.state().currentSlideId)) !== 'shapes'; i++) {
      await p.evaluate(() => window.__combodeckDebug.runAppCommand('slide.next'));
    }
    await p.locator('[data-testid=slide-canvas] [data-object-id="shapes-a"]').click();
    await eventually(() => p.evaluate(() => window.__combodeckDebug.state().selection.includes('shapes-a')), { message: 'the square selected' });
    await p.waitForTimeout(500);
    await p.screenshot({ path: join(out, 'getting-started-window.png') });
    console.log('docs/guide/images/getting-started-window.png');
    // The README: the same window on the Insert tab.
    await p.getByRole('tab', { name: 'Insert', exact: true }).click();
    await p.waitForTimeout(300);
    await mkdir(join(repo, 'docs', 'images'), { recursive: true });
    await p.screenshot({ path: join(repo, 'docs', 'images', 'readme-window.png') });
    console.log('docs/images/readme-window.png');
  }
} finally {
  await ctx.app?.close();
  await rm(work, { recursive: true, force: true });
}
