// `.cdh` is the deck file (decision 0044): Save As writes one, paths that leave the deck resolve from
// beside it, edits pack into it, another program's change comes in, a second window asks before
// opening it, and changes left unpacked by a crash can be recovered.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { APP_DIR, eventually, launchOn } from './helpers.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');

/** Run the combodeck command; returns its standard output. */
function cli(...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, `combodeck ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
function cliIn(input, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
  assert.equal(r.status, 0, `combodeck ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

/** deck.json inside a .cdh, read through `combodeck unpack`. */
async function packedDeck(file, scratch) {
  const out = join(scratch, `peek-${Date.now()}.combodeck`);
  cli('unpack', file, out);
  const deck = JSON.parse(await readFile(join(out, 'deck.json'), 'utf8'));
  await rm(out, { recursive: true, force: true });
  return deck;
}

const state = (page) => page.evaluate(() => {
  const s = window.__combodeckDebug.state();
  return { file: s.file, dir: s.dir, home: s.home, slides: s.deck.slides.map((x) => x.id), theme: s.themeInfo, save: s.save.state };
});

/** Answer message boxes (async ones, as the open questions use) with `response`, recording them. */
async function answerBoxes(app, response) {
  await app.evaluate(({ dialog }, r) => {
    globalThis.__boxes ??= [];
    dialog.showMessageBox = async (a, b) => {
      const options = b ?? a;
      globalThis.__boxes.push({ message: options.message, buttons: options.buttons });
      return { response: r, checkboxChecked: false };
    };
  }, response);
}
const boxes = (app) => app.evaluate(() => globalThis.__boxes ?? []);

/** Make File › Open choose `path`. */
async function openChooses(app, path) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
  }, path);
}

test('Save As writes a .cdh; a theme beside it is found; edits pack into it; the File menu shows it', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-cdh-'));
  const file = join(tmp, 'talk.cdh');
  cli('theme', '--init', join(tmp, 'theme.json'));
  const { app, page } = await launchOn(null);
  try {
    // The save dialog returns a name without the extension: .cdh is added.
    await app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
    }, join(tmp, 'talk'));
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.saveAs'));
    await eventually(async () => (await state(page)).file === file, { message: 'deck saved as talk.cdh' });
    const bytes = await readFile(file);
    assert.equal(bytes.subarray(30, 38).toString(), 'mimetype');
    assert.ok(existsSync(join(tmp, '.~lock.talk.cdh#')), 'lock file beside the deck');
    const s = await state(page);
    assert.notEqual(s.dir, null);
    assert.ok(!s.dir.startsWith(tmp), 'the app edits a working copy elsewhere');
    assert.equal(s.home, join(tmp, 'talk.combodeck'));

    // ../theme.json is beside the .cdh, not beside the working copy.
    await page.evaluate(() => window.__combodeckDebug.session.execute('deck.setTheme', { path: '../theme.json' }));
    await eventually(async () => (await state(page)).theme.status === 'ok', { message: 'theme file found' });
    assert.equal((await state(page)).theme.path, join(tmp, 'theme.json'));

    // An edit reaches the file shortly after.
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('slide.new'));
    await eventually(async () => (await packedDeck(file, tmp)).slides.length === 2, { timeout: 8000, message: 'edit packed into the .cdh' });
    assert.equal((await packedDeck(file, tmp)).theme, '../theme.json');

    // The File menu names the file, not the working copy.
    await page.click('button[aria-label=File]');
    assert.equal(await page.textContent('.menu-path code'), file);
    await page.keyboard.press('Escape');
  } finally {
    await app.close();
  }
  await eventually(() => !existsSync(join(tmp, '.~lock.talk.cdh#')), { message: 'lock removed on closing' });
  await rm(tmp, { recursive: true, force: true });
});

test('another program changing the open .cdh is taken in', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-cdh-'));
  const file = join(tmp, 'lecture.cdh');
  cli('new', file, '--title', 'Lecture');
  const { app, page } = await launchOn(file);
  try {
    assert.equal((await state(page)).file, file);
    cliIn(JSON.stringify([{ command: 'slide.add', args: { id: 'from-outside' } }]), 'apply', file, '-');
    await eventually(async () => (await state(page)).slides.includes('from-outside'), { timeout: 8000, message: 'outside change shown' });
  } finally {
    await app.close();
  }
  await rm(tmp, { recursive: true, force: true });
});

test('a .cdh open elsewhere asks before opening; Open Anyway leaves the other lock alone', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-cdh-'));
  const file = join(tmp, 'shared.cdh');
  cli('new', file);
  // Another live process on this computer has it open (this test runner stands in for it).
  const lock = JSON.stringify({ app: 'ComboDeck', host: hostname(), pid: process.pid, opened: new Date().toISOString() });
  await writeFile(join(tmp, '.~lock.shared.cdh#'), lock);
  const { app, page } = await launchOn(null);
  try {
    await openChooses(app, file);
    await answerBoxes(app, 0); // Cancel
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.open'));
    await eventually(async () => (await boxes(app)).length === 1, { message: 'open question' });
    const [asked] = await boxes(app);
    assert.match(asked.message, /shared\.cdh is already open in another ComboDeck window/);
    assert.deepEqual(asked.buttons, ['Cancel', 'Open Anyway']);
    assert.equal((await state(page)).file, null, 'Cancel opens nothing');

    await answerBoxes(app, 1); // Open Anyway
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.open'));
    await eventually(async () => (await state(page)).file === file, { message: 'opened anyway' });
    assert.equal(await readFile(join(tmp, '.~lock.shared.cdh#'), 'utf8'), lock, 'the other lock stays');
  } finally {
    await app.close();
  }
  assert.ok(existsSync(join(tmp, '.~lock.shared.cdh#')), 'closing leaves the other window\'s lock');
  await rm(tmp, { recursive: true, force: true });
});

test('changes not yet packed when the app stops are offered back the next time', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-cdh-'));
  const file = join(tmp, 'crash.cdh');
  cli('new', file);
  const before = await readFile(file);
  const first = await launchOn(file);
  // Stop packing (as if the app stopped before its timer ran), then edit.
  await first.app.evaluate(() => {
    globalThis.setTimeout = () => 0;
  });
  await first.page.evaluate(() => window.__combodeckDebug.runAppCommand('slide.new'));
  await eventually(async () => (await state(first.page)).slides.length === 2, { message: 'slide added' });
  await new Promise((r) => setTimeout(r, 1500)); // the write and the unsaved marker
  // Stop the app at once, as a crash would (the whole process tree: killing Playwright's handle is not enough on Windows).
  const pid = await first.app.evaluate(() => process.pid);
  if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]);
  else process.kill(pid, 'SIGKILL');
  await eventually(() => {
    try {
      process.kill(pid, 0);
      return false;
    } catch {
      return true;
    }
  }, { message: 'app stopped' });
  assert.ok((await readFile(file)).equals(before), 'the file was not packed');

  const { app, page } = await launchOn(null, {}, { keepProfile: true });
  try {
    await openChooses(app, file);
    await answerBoxes(app, 0); // Recover
    await page.evaluate(() => window.__combodeckDebug.runAppCommand('file.open'));
    await eventually(async () => (await state(page)).file === file, { message: 'reopened' });
    const asked = await boxes(app);
    // The stale lock of the stopped app is ignored; the only question is about recovering.
    assert.equal(asked.length, 1);
    assert.match(asked[0].message, /Recover unsaved changes to crash\.cdh/);
    assert.equal((await state(page)).slides.length, 2, 'recovered the new slide');
    await eventually(async () => (await packedDeck(file, tmp)).slides.length === 2, { timeout: 8000, message: 'recovered copy packed' });
  } finally {
    await app.close();
  }
  await rm(tmp, { recursive: true, force: true });
});
