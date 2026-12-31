// Help ▾ (decision 0054): the menu lists every guide, User Guides opens a page in the guide window,
// and a practice copy of example slides shows its bar, refuses AI features and is deleted with its
// window. Example Slides starts a second app process, which
// Playwright cannot follow, so the practice copy is launched here the way that process is started:
// with COMBODECK_PRACTICE naming a temporary folder that holds a copy of a built guide.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_DIR, eventually, launchOn } from './helpers.mjs';

const BUILT = join(APP_DIR, 'out', 'guides');
const GUIDE_TITLES = ['Getting Started', 'Text', 'Equations', 'Shapes and Drawing', 'Layouts and Themes', 'Figures, Tables and Code', 'Presenting', 'Review and AI', 'Files and Sharing'];

let ctx;
let practice;
before(async () => {
  practice = await mkdtemp(join(tmpdir(), 'combodeck-practice-'));
  await cp(join(BUILT, 'text'), practice, { recursive: true, filter: (from) => !from.endsWith('.sources') });
  const { app, page } = await launchOn(join(practice, 'Text.cdh'), { COMBODECK_PRACTICE: practice });
  ctx = { app, page };
});
after(async () => {
  await ctx?.app.close().catch(() => {});
  await rm(practice, { recursive: true, force: true });
});

test('every guide in the manifest is built, with slides where it has them', async () => {
  const pages = await readdir(join(BUILT, 'docs', 'guide'));
  for (const id of ['getting-started', 'text', 'equations', 'drawing', 'layouts', 'figures', 'presenting', 'review', 'files']) {
    assert.ok(pages.includes(`${id}.md`), `${id}.md is copied`);
  }
  for (const [id, title] of [['drawing', 'Shapes and Drawing'], ['review', 'Review and AI']]) {
    assert.ok(existsSync(join(BUILT, id, `${title}.cdh`)), `${title} slides are built`);
  }
  assert.ok(!existsSync(join(BUILT, 'files')), 'Files and Sharing has no slides');
});

test('a practice copy shows its bar and refuses AI features', async () => {
  const { page } = ctx;
  const bar = page.getByTestId('practice-bar');
  await bar.waitFor();
  assert.match(await bar.textContent(), /This is a practice copy\. Use Save As to keep it\./);
  await assert.rejects(page.evaluate(() => window.combodeck.ai.setEnabled(true)), /practice copy/i);
  await bar.getByRole('button', { name: 'Close' }).click();
  await bar.waitFor({ state: 'detached' });
});

test('Help lists the guides, and User Guides opens a page in the guide window', async () => {
  const { app, page } = ctx;
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Help', exact: true });
  await menu.getByRole('menuitem', { name: 'Example Slides', exact: true }).hover();
  const examples = page.getByRole('menu', { name: 'Example Slides' });
  assert.deepEqual(await examples.getByRole('menuitem').allTextContents(), GUIDE_TITLES.filter((t) => t !== 'Files and Sharing'));
  await menu.getByRole('menuitem', { name: 'User Guides', exact: true }).hover();
  const guides = page.getByRole('menu', { name: 'User Guides' });
  assert.deepEqual(await guides.getByRole('menuitem').allTextContents(), GUIDE_TITLES);

  const opened = app.waitForEvent('window');
  await guides.getByRole('menuitem', { name: 'Shapes and Drawing' }).click();
  const guide = await opened;
  await guide.waitForSelector('h1');
  assert.equal(await guide.locator('h1').textContent(), 'Shapes and Drawing');
  assert.equal(await guide.getByRole('link', { name: 'Open the Example Slides' }).count(), 1);
  // Headings get GitHub's anchors, so links between pages land on their section.
  assert.equal(await guide.locator('h2#draw-a-shape').count(), 1);

  await guide.getByRole('link', { name: 'All Guides' }).click();
  await eventually(async () => (await guide.locator('h1').textContent()) === 'ComboDeck user guide', { message: 'the list of guides' });
  await guide.getByRole('link', { name: 'Files and Sharing' }).click();
  await eventually(async () => (await guide.locator('h1').textContent()) === 'Files and Sharing', { message: 'Files and Sharing page' });
  assert.equal(await guide.getByRole('link', { name: 'Open the Example Slides' }).count(), 0, 'a page-only guide has no slides to open');
  await guide.close();
});

test('the practice folder is deleted when its window closes', async () => {
  await ctx.app.close();
  ctx = undefined;
  await eventually(async () => !existsSync(practice), { message: 'practice folder removed' });
});
