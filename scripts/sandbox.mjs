#!/usr/bin/env node
/**
 * Build a phase's test deck, or a guide deck, in a sandbox folder and open it in the app.
 *
 *   pnpm sandbox <phase> [--reset] [--no-launch]
 *   pnpm sandbox guide-<name> [--reset] [--no-launch]
 *
 * `testing/phase-<n>/` holds `deck.mjs` (the slides: objects to try and a panel of numbered checks)
 * and `files/` (the data, theme and TeX files the slides use). The deck is built once in
 * `~/combodeck-sandbox/phase-<n>/` (or under COMBODECK_SANDBOX) and then reused, so changes made
 * while testing stay; `--reset` deletes that folder and builds it again. The app opens it with the
 * dev server (`pnpm dev`). A guide deck (`guide-<name>`) comes from `guides/<name>/` instead, in
 * the same form, and is built in `~/combodeck-sandbox/guide-<name>/`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = join(repo, 'packages', 'cli', 'bin', 'combodeck.mjs');
const MARKER = '.combodeck-sandbox';

const args = process.argv.slice(2);
const phase = args.find((a) => !a.startsWith('--'));
const reset = args.includes('--reset');
const launch = !args.includes('--no-launch');
const guide = phase?.startsWith('guide-') ? phase.slice('guide-'.length) : null;
const source = !phase ? '' : guide ? join(repo, 'guides', guide) : join(repo, 'testing', `phase-${phase}`);
const folder = guide ? phase : `phase-${phase}`;
if (!phase || !existsSync(join(source, 'deck.mjs'))) {
  console.error('usage: pnpm sandbox <phase> [--reset] [--no-launch]   (a phase with a testing/phase-<n>/deck.mjs, or guide-<name> for guides/<name>/deck.mjs)');
  process.exit(2);
}

const mod = await import(pathToFileURL(join(source, 'deck.mjs')).href);
const root = join(process.env.COMBODECK_SANDBOX ?? join(homedir(), 'combodeck-sandbox'), folder);
const deck = join(root, mod.deckName ?? `${folder}.combodeck`);

if (reset && existsSync(root)) {
  // Only a folder this script made is deleted.
  if (!existsSync(join(root, MARKER))) {
    console.error(`${root} was not made by this script; delete it yourself or choose another COMBODECK_SANDBOX.`);
    process.exit(1);
  }
  await rm(root, { recursive: true, force: true });
}

/** Run the CLI; `quiet` hides its standard output (apply prints every step's result). */
function combodeck(quiet, ...cliArgs) {
  const r = spawnSync(process.execPath, [cli, ...cliArgs], { stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'inherit'] });
  if (r.status !== 0) {
    console.error(`combodeck ${cliArgs[0]} failed (exit ${r.status})`);
    process.exit(1);
  }
}

if (!existsSync(deck)) {
  console.log(`Building the ${guide ? `${guide} guide` : `phase ${phase} test deck`} in ${root}`);
  await mkdir(join(deck, 'slides'), { recursive: true });
  await mkdir(join(deck, 'assets'), { recursive: true });
  await writeFile(join(root, MARKER), 'Made by scripts/sandbox.mjs; `pnpm sandbox <phase> --reset` may delete this folder.\n');
  if (existsSync(join(source, 'files'))) await cp(join(source, 'files'), root, { recursive: true });
  const deckJson = {
    format: 'combodeck',
    version: 1,
    title: mod.title ?? `Phase ${phase} test deck`,
    units: 'in',
    slideSize: { width: 960, height: 540 },
    slides: [],
    ...(existsSync(join(root, 'theme.json')) ? { theme: '../theme.json' } : {}),
  };
  await writeFile(join(deck, 'deck.json'), `${JSON.stringify(deckJson, null, 2)}\n`);
  await mod.prepare?.({ root, deck });
  const script = join(tmpdir(), `combodeck-sandbox-${folder}-${process.pid}.json`);
  await writeFile(script, JSON.stringify(mod.steps({ root, deck }), null, 2));
  try {
    combodeck(true, 'apply', deck, script);
  } finally {
    await rm(script, { force: true });
  }
  // A deck may finish the files itself (review comments with fixed ids and authors, say).
  await mod.finish?.({ root, deck });
  combodeck(false, 'refresh', deck);
  combodeck(false, 'check', deck);
} else {
  console.log(`Using the existing test deck ${deck} (--reset builds a fresh one)`);
}

if (launch) {
  console.log('Opening it in the app (pnpm dev)…');
  const child = spawn('pnpm', ['dev'], { cwd: repo, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, COMBODECK_DECK: deck } });
  child.on('exit', (code) => process.exit(code ?? 0));
}
