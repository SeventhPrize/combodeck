// v1 installers end-to-end: storage housekeeping (decision 0052). A few seconds after it starts, the
// app removes `.cdh` working copies no running window owns and nobody touched for a week, and
// `combodeck-*` temp folders unchanged for a day. Copies a live window owns, and newer folders, stay.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

const DAY = 24 * 60 * 60 * 1000;
let tmp;
let app;

/** Make a folder and its files look last changed `ms` ago. */
async function age(dir, file, ms) {
  const when = new Date(Date.now() - ms);
  await utimes(join(dir, file), when, when);
  await utimes(dir, when, when);
}

const portable = (name) => join(tmp, 'state', 'electron', 'portable', name);
const temp = (name) => join(tmpdir(), name);

before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });

  // Working copies: an old abandoned one, an old one a live process owns (this test runner), a new one.
  for (const name of ['old', 'owned', 'recent']) {
    await mkdir(portable(name), { recursive: true });
    await writeFile(join(portable(name), 'unsaved'), '');
  }
  await writeFile(join(portable('owned'), 'owner'), `${process.pid}\n`);
  await age(portable('old'), 'unsaved', 8 * DAY);
  await age(portable('owned'), 'unsaved', 8 * DAY);

  // Temp folders: an old one, a new one, an old MCP configuration folder (kept a week).
  for (const name of ['combodeck-hk-old', 'combodeck-hk-new', 'combodeck-mcp-hk']) {
    await mkdir(temp(name), { recursive: true });
    await writeFile(join(temp(name), 'file'), '');
  }
  await age(temp('combodeck-hk-old'), 'file', 2 * DAY);
  await age(temp('combodeck-mcp-hk'), 'file', 2 * DAY);

  ({ app } = await launchOn(deck, { COMBODECK_STATE_DIR: join(tmp, 'state') }, { keepProfile: true }));
});

after(async () => {
  await app?.close();
  await rm(tmp, { recursive: true, force: true });
  for (const name of ['combodeck-hk-old', 'combodeck-hk-new', 'combodeck-mcp-hk']) await rm(temp(name), { recursive: true, force: true });
});

test('old working copies and temp folders are removed; owned and recent ones stay', async () => {
  await eventually(() => !existsSync(portable('old')) && !existsSync(temp('combodeck-hk-old')), {
    timeout: 20000,
    message: 'the old working copy and temp folder to be removed',
  });
  assert.ok(existsSync(portable('owned')), 'a copy a running process owns stays');
  assert.ok(existsSync(portable('recent')), 'a recent copy stays');
  assert.ok(existsSync(temp('combodeck-hk-new')), 'a recent temp folder stays');
  assert.ok(existsSync(temp('combodeck-mcp-hk')), 'an MCP configuration folder stays for a week');
});
