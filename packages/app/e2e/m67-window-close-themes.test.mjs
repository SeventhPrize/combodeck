// The window opens maximized; closing an unsaved deck asks Save, Save As, Don't Save or Cancel, as
// PowerPoint does (decision 0043); Design › Theme offers the included Chalkboard theme (decision 0042).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, launchOn, launchOnDemo } from './helpers.mjs';

/** Answer the save question with button `answer` instead of showing it, and record what it asked. */
async function stubPrompt(app, answer) {
  await app.evaluate(({ dialog }, a) => {
    globalThis.__prompts ??= [];
    dialog.showMessageBoxSync = (_win, options) => {
      globalThis.__prompts.push({ message: options.message, detail: options.detail, buttons: options.buttons });
      return a;
    };
  }, answer);
}
const prompts = (app) => app.evaluate(() => globalThis.__prompts ?? []);
const isMaximized = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMaximized() ?? false);
const exited = (app) => new Promise((resolve) => app.process().once('exit', () => resolve(true)));

test('the window opens maximized (tests keep the set size)', async () => {
  const opened = await launchOnDemo();
  try {
    assert.equal(await isMaximized(opened.app), false, 'tests open at the set size');
  } finally {
    await opened.close();
  }
  // Without COMBODECK_WINDOW=normal (as a user starts it), the window is maximized. The new deck is
  // untouched, so closing it does not ask to save.
  // A bare X server (CI runs under xvfb) has no window manager to maximize a window.
  if (process.platform === 'linux' && !process.env.XDG_CURRENT_DESKTOP) return;
  const real = await launchOn(null, { COMBODECK_WINDOW: '' });
  try {
    await eventually(() => isMaximized(real.app), { message: 'window maximized' });
  } finally {
    await real.app.close();
  }
});

test('closing a new deck with changes asks Save, Don\'t Save or Cancel; Cancel keeps it open', async () => {
  const { app, page } = await launchOn(null);
  const done = exited(app);
  await stubPrompt(app, 2); // Cancel
  // An untouched new deck closes without asking.
  assert.deepEqual(await prompts(app), []);
  await page.evaluate(() => window.__combodeckDebug.runAppCommand('slide.new'));
  await eventually(() => page.evaluate(() => window.__combodeckDebug.state().deck.slides.length === 2), { message: 'slide added' });
  await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.close'));
  await eventually(async () => (await prompts(app)).length === 1, { message: 'save question' });
  const [asked] = await prompts(app);
  assert.deepEqual(asked.buttons, ['Save', "Don't Save", 'Cancel']);
  const title = await page.evaluate(() => window.__combodeckDebug.state().deck.title);
  assert.equal(asked.message, `Do you want to save changes to "${title}"?`);
  assert.match(asked.detail, /never been saved/);
  assert.equal(await page.evaluate(() => document.querySelector('[data-testid=slide-canvas]') !== null), true, 'still open after Cancel');

  // Don't Save closes without saving.
  await stubPrompt(app, 1);
  await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.close'));
  assert.equal(await done, true);
});

test('with AutoSave off, closing a saved deck with changes also offers Save As', async () => {
  const ctx = await launchOnDemo();
  const { app, page } = ctx;
  try {
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.toggleAutosave'));
    await eventually(() => page.evaluate(() => window.__combodeckDebug.state().autosave === false), { message: 'AutoSave off' });
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('slide.new'));
    await eventually(() => page.evaluate(() => window.__combodeckDebug.state().save.state === 'modified'), { message: 'modified' });
    await stubPrompt(app, 3); // Cancel
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.close'));
    await eventually(async () => (await prompts(app)).length === 1, { message: 'save question' });
    const [asked] = await prompts(app);
    assert.deepEqual(asked.buttons, ['Save', 'Save As', "Don't Save", 'Cancel']);
    assert.equal(asked.message, 'Do you want to save changes to "ComboDeck demo"?');
    assert.match(asked.detail, /AutoSave is off/);

    // Save writes the change, then the window closes.
    const done = exited(app);
    await stubPrompt(app, 0);
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.close'));
    assert.equal(await done, true);
  } finally {
    await ctx.close().catch(() => {});
  }
});

test('Design › Theme offers Chalkboard, kept inside the deck; ComboDeck goes back to the built-in theme', async () => {
  const ctx = await launchOnDemo();
  const { page } = ctx;
  try {
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('design.theme'));
    const group = page.getByRole('group', { name: 'Included themes' });
    assert.equal(await group.getByRole('button', { name: 'ComboDeck' }).getAttribute('aria-pressed'), 'true');
    await group.getByRole('button', { name: 'Chalkboard' }).click();
    await eventually(() => page.evaluate(() => window.__combodeckDebug.session.deck.theme?.name === 'Chalkboard'), { message: 'Chalkboard kept in the deck' });
    assert.equal(await page.evaluate(() => window.__combodeckDebug.state().theme.colors.background), '#2a2d2f');
    // The slide is drawn on the board.
    await eventually(
      () => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=slide-canvas] .cd-slide')).backgroundColor === 'rgb(42, 45, 47)'),
      { message: 'slate board' },
    );

    await page.evaluate(() => window.__combodeckDebug.runAppCommand('design.theme'));
    assert.equal(await group.getByRole('button', { name: 'Chalkboard' }).getAttribute('aria-pressed'), 'true');
    await group.getByRole('button', { name: 'ComboDeck' }).click();
    await eventually(() => page.evaluate(() => window.__combodeckDebug.session.deck.theme === undefined), { message: 'built-in theme' });
  } finally {
    await ctx.close();
  }
});
