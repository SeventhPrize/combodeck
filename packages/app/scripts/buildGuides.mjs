#!/usr/bin/env node
/**
 * Build the guides that Help ▾ opens (decision 0054) into `out/guides/`:
 *
 * - `out/guides/<id>/<title>.cdh`: each guide's example slides, built from `guides/<id>/deck.mjs`,
 *   with the files the slides use beside it. Help › Example Slides copies this folder to a
 *   temporary one and opens the copy.
 * - `out/guides/docs/`: the pages, `docs/guide/` with its pictures, and the two pages they link to
 *   (`docs/user-guide.md`, `docs/format.md`).
 *
 * `pnpm build` runs it with `--force`. `pnpm dev` runs it without, which skips a guide whose
 * sources are unchanged since its last build (the page window reads `docs/` itself in development).
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDeck, combodeck } from '../../../scripts/deckBuilder.mjs';
import { GUIDES } from '../src/shared/guides.ts';

const app = dirname(dirname(fileURLToPath(import.meta.url)));
const repo = join(app, '..', '..');
const out = join(app, 'out', 'guides');
const force = process.argv.includes('--force');
const STAMP = '.sources';

/** Every file under `dir`, relative to it, sorted. */
async function walk(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(path, base)));
    else found.push(relative(base, path));
  }
  return found.sort();
}

/** A hash of what a guide's slides are built from: its folder, the shared guide kit and the deck builder. */
async function sourceHash(source) {
  const hash = createHash('sha256');
  for (const file of [join(repo, 'scripts', 'deckBuilder.mjs'), join(repo, 'guides', 'guideKit.mjs'), ...(await walk(source)).map((f) => join(source, f))]) {
    hash.update(relative(repo, file)).update('\0').update(await readFile(file)).update('\0');
  }
  return hash.digest('hex');
}

async function buildSlides(guide) {
  const source = join(repo, 'guides', guide.id);
  const target = join(out, guide.id);
  const hash = await sourceHash(source);
  if (!force && (await readFile(join(target, STAMP), 'utf8').catch(() => '')) === hash) return false;
  const mod = await import(pathToFileURL(join(source, 'deck.mjs')).href);
  const root = await mkdtemp(join(tmpdir(), `combodeck-guide-${guide.id}-`));
  try {
    const deck = join(root, `${guide.title}.combodeck`);
    await buildDeck({ mod, source, root, deck, title: guide.title, quiet: true });
    await rm(target, { recursive: true, force: true });
    await mkdir(target, { recursive: true });
    combodeck(true, 'pack', deck, join(target, `${guide.title}.cdh`));
    // The files the slides use (data, theme), beside the deck as in the guide's folder.
    for (const entry of await readdir(root)) {
      if (entry !== `${guide.title}.combodeck`) await cp(join(root, entry), join(target, entry), { recursive: true });
    }
    await writeFile(join(target, STAMP), hash);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  return true;
}

async function copyPages() {
  const docs = join(out, 'docs');
  await rm(docs, { recursive: true, force: true });
  await mkdir(docs, { recursive: true });
  await cp(join(repo, 'docs', 'guide'), join(docs, 'guide'), { recursive: true });
  for (const page of ['user-guide.md', 'format.md']) await cp(join(repo, 'docs', page), join(docs, page));
}

const started = Date.now();
const built = [];
for (const guide of GUIDES) {
  if (!guide.slides) continue;
  if (!existsSync(join(repo, 'guides', guide.id, 'deck.mjs'))) throw new Error(`guides/${guide.id}/deck.mjs is missing (named in src/shared/guides.ts)`);
  if (await buildSlides(guide)) built.push(guide.id);
}
for (const guide of GUIDES) {
  if (!existsSync(join(repo, 'docs', 'guide', `${guide.id}.md`))) throw new Error(`docs/guide/${guide.id}.md is missing (named in src/shared/guides.ts)`);
}
await copyPages();
console.log(`guides: ${built.length ? `built ${built.join(', ')}` : 'slides up to date'}, pages copied (${((Date.now() - started) / 1000).toFixed(1)} s)`);
