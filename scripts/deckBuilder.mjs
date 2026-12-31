/**
 * Build a deck from a `deck.mjs` module: a phase's test deck (`testing/phase-<n>/`) or a guide's
 * example slides (`guides/<id>/`). Used by `scripts/sandbox.mjs` and by the app's build
 * (`packages/app/scripts/buildGuides.mjs`).
 *
 * The module exports `steps({ root, deck })`, the command script that fills the deck, and may export
 * `title`, `deckName`, `prepare({ root, deck })` and `finish({ root, deck })`. A `files/` folder beside
 * it (data, theme and TeX files the slides use) is copied into `root`, beside the deck.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = join(repo, 'packages', 'cli', 'bin', 'combodeck.mjs');

/** Run the `combodeck` CLI from source; `quiet` hides its standard output. Throws if it fails. */
export function combodeck(quiet, ...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error(`combodeck ${args[0]} failed (exit ${r.status})`);
}

/**
 * Build the deck folder `deck` (inside `root`) from `mod`, the imported `deck.mjs` in `source`.
 * `quiet` hides the CLI's reports of refresh and check too.
 */
export async function buildDeck({ mod, source, root, deck, title, quiet = false }) {
  await mkdir(join(deck, 'slides'), { recursive: true });
  await mkdir(join(deck, 'assets'), { recursive: true });
  if (existsSync(join(source, 'files'))) await cp(join(source, 'files'), root, { recursive: true });
  const deckJson = {
    format: 'combodeck',
    version: 1,
    title: mod.title ?? title,
    units: 'in',
    slideSize: { width: 960, height: 540 },
    slides: [],
    ...(existsSync(join(root, 'theme.json')) ? { theme: '../theme.json' } : {}),
  };
  await writeFile(join(deck, 'deck.json'), `${JSON.stringify(deckJson, null, 2)}\n`);
  await mod.prepare?.({ root, deck });
  const script = join(tmpdir(), `combodeck-deck-${process.pid}-${Date.now()}.json`);
  await writeFile(script, JSON.stringify(mod.steps({ root, deck }), null, 2));
  try {
    combodeck(true, 'apply', deck, script);
  } finally {
    await rm(script, { force: true });
  }
  // A deck may finish the files itself (review comments with fixed ids and authors, say).
  await mod.finish?.({ root, deck });
  combodeck(quiet, 'refresh', deck);
  combodeck(quiet, 'check', deck);
}
