// The About popup (decision 0048): the header's ComboDeck logo opens it, with the copyright from NOTICE,
// the license named from LICENSE, links to the source, license and notice on GitHub, the credits from
// THIRD_PARTY_NOTICES.md and the full license texts of the shipped packages. Escape closes it.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEMO, eventually, launchOn } from './helpers.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck);
  ctx = { app, page };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

test('the logo opens the About popup with copyright, license, repository and credits', async () => {
  const { page } = ctx;
  await page.locator('.ribbon .brand').click();
  const dialog = page.getByRole('dialog', { name: 'About ComboDeck' });
  await dialog.waitFor();
  const about = await dialog.textContent();
  assert.match(about, /© 2026 George Lyu/);
  assert.match(about, /released under the Apache License\u00a02\.0/);
  assert.match(about, /Slide editing with familiar presentation tools/);
  assert.match(about, /AI collaboration: a plain-text file format, a command line, a Python library and an MCP server/);
  const repo = 'https://github.com/SeventhPrize/combodeck';
  const href = (name) => dialog.getByRole('link', { name, exact: true }).getAttribute('href');
  assert.equal(await href('source code'), repo);
  assert.equal(await href('license'), `${repo}/blob/HEAD/LICENSE`);
  assert.equal(await href('notice'), `${repo}/blob/HEAD/NOTICE`);
  assert.deepEqual(await dialog.getByRole('tab').allTextContents(), ['About', 'Acknowledgements']);

  await dialog.getByRole('tab', { name: 'Acknowledgements' }).click();
  const headings = await dialog.locator('.about-credits h3').allTextContents();
  assert.deepEqual(headings, ['Packages', 'Fonts', 'Citation styles', 'Used to build and test']);
  assert.deepEqual(await dialog.locator('.about-credits').first().locator('th').allTextContents(), ['Package', 'License']);
  assert.equal(await dialog.locator('.about-credits a', { hasText: 'immer' }).getAttribute('href'), 'https://github.com/immerjs/immer');
  // Every work is linked in the first column, and no license is: the cells read alike.
  for (const row of await dialog.locator('.about-credits tbody tr').all()) {
    assert.ok((await row.locator('td').first().locator('a').count()) >= 1, `${await row.textContent()} links to the work`);
    assert.equal(await row.locator('td').nth(1).locator('a').count(), 0, `${await row.textContent()} has a plain license`);
  }
  await dialog.getByRole('button', { name: 'full license texts' }).click();
  const texts = dialog.locator('pre.about-texts');
  await texts.waitFor();
  const full = await texts.textContent();
  assert.match(full, /^ComboDeck: third-party licenses/);
  assert.match(full, /\nimmer 11\.\d+\.\d+\nLicense: MIT/);
  assert.match(full, /\n@fontsource\/source-sans-3 [\d.]+\nLicense: OFL-1\.1[\s\S]*SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(full, /The font files carry this copyright notice: "© 2023 Adobe/, 'Adobe credited for the Source fonts');
  assert.match(full, /\nciteproc 2\.5\.0\nLicense: CPAL-1\.0 OR AGPL-3\.0-or-later \(CPAL used\)/);
  assert.match(full, /Its Source Code is available under the terms of the CPAL from the npm registry/, 'the CPAL §3.6 notice');
  assert.match(full, /\nStandard text: CPAL-1\.0\n-+\n\nCommon Public Attribution License Version 1\.0 \(CPAL\)[\s\S]*EXHIBIT B\. Attribution Information/, 'the full CPAL text');
  await dialog.getByRole('button', { name: 'Back to the acknowledgements' }).click();
  await dialog.locator('.about-credits').first().waitFor();

  await page.keyboard.press('Escape');
  await eventually(async () => (await dialog.count()) === 0, { message: 'Escape closes the popup' });
});
