// Golden images (PLAN §6): render decks with the CLI, exactly as `combodeck render --png` does, and
// compare every slide with a reviewed PNG in e2e/goldens/<platform>/. Fonts are bundled, but font
// hinting and anti-aliasing differ between Windows and Linux, so each platform keeps its own goldens.
// Within a platform, pixelmatch skips anti-aliased pixels and a tiny share of others may differ.
// A platform without goldens skips the comparison and leaves its renders in e2e/golden-failures/
// (CI uploads that folder), so they can be reviewed and checked in.
//
// Update the goldens deliberately, never blindly (CLAUDE.md):
//   COMBODECK_UPDATE_GOLDENS=1 node --test e2e/golden.test.mjs
// then look at every changed image in e2e/goldens/<platform>/ before committing it.
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pixelmatch from 'pixelmatch';
import { APP_DIR, DEMO } from './helpers.mjs';
import { decodePng, encodePng } from './png.mjs';

const GOLDENS = resolve(import.meta.dirname, 'goldens', process.platform);
const FAILURES = resolve(import.meta.dirname, 'golden-failures');
const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');
const UPDATE = process.env['COMBODECK_UPDATE_GOLDENS'] === '1';
/** Rendering resolution: small images, but text still distinct. */
const DPI = 48;
/** Share of pixels (not counting anti-aliasing) that may differ between platforms. */
const MAX_DIFF_SHARE = 0.002;

const DECKS = [
  { name: 'demo', deck: DEMO },
  { name: 'golden', deck: resolve(import.meta.dirname, 'fixtures/golden.combodeck') },
];

const tmp = await mkdtemp(join(tmpdir(), 'combodeck-golden-'));
after(() => rm(tmp, { recursive: true, force: true }));

/** Run the CLI (async, so the test runner stays responsive); resolves with its exit code and stderr. */
function runCli(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('error', fail);
    child.on('exit', (code) => done({ code, err }));
  });
}

describe('golden images', () => {
  for (const { name, deck } of DECKS) {
    it(`renders ${name} as reviewed`, async (t) => {
      // Render a copy, so nothing touches the checked-in deck.
      const copy = join(tmp, `${name}.combodeck`);
      await cp(deck, copy, { recursive: true });
      const out = join(tmp, `${name}-png`);
      await mkdir(out, { recursive: true });
      const r = await runCli(['render', copy, '--png', '-o', out, '--dpi', String(DPI), '--no-refresh']);
      assert.equal(r.code, 0, r.err);
      const rendered = (await readdir(out)).filter((f) => f.endsWith('.png')).sort();
      assert.ok(rendered.length > 0, 'no slides rendered');
      if (!UPDATE && !existsSync(GOLDENS)) {
        const keep = join(FAILURES, process.platform);
        await mkdir(keep, { recursive: true });
        for (const f of rendered) await cp(join(out, f), join(keep, `${name}-${f}`));
        t.skip(`no goldens for ${process.platform} yet: renders left in e2e/golden-failures/${process.platform}/`);
        return;
      }
      await mkdir(GOLDENS, { recursive: true });
      const expected = (await readdir(GOLDENS)).filter((f) => f.startsWith(`${name}-`)).sort();
      if (UPDATE) {
        for (const f of expected) await rm(join(GOLDENS, f));
        for (const f of rendered) await cp(join(out, f), join(GOLDENS, `${name}-${f}`));
        return;
      }
      assert.deepEqual(expected, rendered.map((f) => `${name}-${f}`), 'the slides rendered differ from the goldens (COMBODECK_UPDATE_GOLDENS=1 to update)');
      const failures = [];
      for (const f of rendered) {
        const a = decodePng(await readFile(join(out, f)));
        const b = decodePng(await readFile(join(GOLDENS, `${name}-${f}`)));
        if (a.width !== b.width || a.height !== b.height) {
          failures.push(`${f}: ${a.width}×${a.height}, golden ${b.width}×${b.height}`);
          continue;
        }
        const diff = new Uint8Array(a.width * a.height * 4);
        const changed = pixelmatch(a.data, b.data, diff, a.width, a.height, { threshold: 0.15 });
        if (changed > MAX_DIFF_SHARE * a.width * a.height) {
          const file = join(tmp, `${name}-${f.replace(/\.png$/, '')}-diff.png`);
          await writeFile(file, encodePng(a.width, a.height, diff));
          const keep = FAILURES;
          await mkdir(keep, { recursive: true });
          await cp(join(out, f), join(keep, `${name}-${f}`));
          await cp(file, join(keep, `${name}-${f.replace(/\.png$/, '')}-diff.png`));
          failures.push(`${f}: ${changed} pixels differ (diff and render in e2e/golden-failures/)`);
        }
      }
      assert.deepEqual(failures, []);
    });
  }
});

// Fail loudly rather than pass vacuously if the CLI is missing (it is built with the workspace).
assert.ok(existsSync(CLI), `the combodeck CLI is missing at ${CLI}`);
