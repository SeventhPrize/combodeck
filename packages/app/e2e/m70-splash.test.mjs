// Decision 0047 end-to-end: the loading page shows on the window's first paint, names the deck being
// opened, and goes away once the deck is on screen.
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { APP_DIR, DEMO, eventually } from './helpers.mjs';

test('the loading page names the deck, then gives way to it', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'lecture.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const app = await _electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: APP_DIR,
    env: { ...process.env, COMBODECK_STATE_DIR: join(tmp, 'state'), COMBODECK_DECK: deck, COMBODECK_WINDOW: 'normal' },
  });
  try {
    const page = await app.firstWindow();
    // The page is plain HTML, so its first paint already has the loading page and the deck's name.
    const first = await page.evaluate(() => ({
      splash: document.getElementById('splash') !== null,
      file: document.getElementById('splash-file')?.textContent ?? '',
    }));
    assert.ok(first.splash, 'the loading page is up when the window first shows');
    assert.equal(first.file, 'Opening lecture.combodeck');
    await page.waitForSelector('[data-testid=slide-canvas]');
    await eventually(async () => (await page.locator('#splash').count()) === 0, { timeout: 10000, message: 'the loading page goes away' });
    assert.equal(await page.title(), 'ComboDeck demo — ComboDeck');
  } finally {
    await app.close();
    await rm(tmp, { recursive: true, force: true });
  }
});
