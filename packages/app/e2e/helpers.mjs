// Shared helpers for end-to-end tests: launch the built app with Playwright on a copy of a deck.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import electronPath from 'electron';
import { _electron } from 'playwright-core';

export const APP_DIR = resolve(import.meta.dirname, '..');
export const DEMO = resolve(APP_DIR, '../../examples/demo.combodeck');

/** Copy the demo deck to a temp folder, launch the app on it, wait for the canvas. */
export async function launchOnDemo() {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck);
  return {
    app,
    page,
    deck,
    /** Close the app (the current one, if a test relaunched it) and delete the copy. */
    async close() {
      await this.app.close();
      await rm(tmp, { recursive: true, force: true });
    },
  };
}

/**
 * Launch the app on a deck folder (or, with `deck` null, on a new untitled deck) and wait for the
 * canvas. The local API's discovery files go to a temp folder unless `env` names one. The
 * speaker-notes pane starts hidden (most tests measure the canvas at the zoom it had before the
 * pane existed) unless `notes` is true. Each launch starts with a fresh browser profile in the
 * state folder, so no window layout or recent colors carry over; `keepProfile` keeps the last one
 * (and the working copies of `.cdh` decks in it).
 */
export async function launchOn(deck, env = {}, { notes = false, keepProfile = false } = {}) {
  const stateDir = env.COMBODECK_STATE_DIR ?? join(tmpdir(), 'combodeck-e2e-state');
  if (!keepProfile) await rm(join(stateDir, 'electron'), { recursive: true, force: true });
  const app = await _electron.launch({
    executablePath: electronPath,
    args: deck === null ? ['.', '--combodeck-blank'] : ['.'],
    cwd: APP_DIR,
    // COMBODECK_WINDOW=normal: the window keeps its set size instead of opening maximized.
    // Decks and their files live in temp folders, which are trusted (decision 0051) unless `env` says otherwise.
    env: { ...process.env, COMBODECK_STATE_DIR: stateDir, COMBODECK_DECK: deck ?? '', COMBODECK_WINDOW: 'normal', COMBODECK_TRUSTED_FOLDERS: tmpdir(), ...env },
  });
  const page = await app.firstWindow();
  await page.waitForSelector('[data-testid=slide-canvas]');
  // The loading page (decision 0047) covers the window until the deck is open; clicks wait for it to go.
  await page.waitForSelector('#splash', { state: 'detached' });
  // Notes start hidden (M24); a test that needs them asks for `notes: true`.
  await page.evaluate((want) => {
    const d = window.__combodeckDebug;
    if (d.state().showNotes !== want) d.runAppCommand('view.notes');
  }, Boolean(notes));
  await page.waitForSelector('[data-testid=notes-pane]', { state: notes ? 'attached' : 'detached' });
  return { app, page };
}

/** Poll `fn` until it returns a truthy value or time runs out. */
export async function eventually(fn, { timeout = 5000, interval = 50, message = 'condition' } = {}) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`timed out waiting for ${message} (last: ${String(last)})`);
    await new Promise((r) => setTimeout(r, interval));
  }
}
