// Checks a packaged app folder (electron-builder's `dist/win-unpacked` or `dist/linux-unpacked`)
// against the license checklist of decision 0048 and the layout of decision 0052, and exits 1 with
// the problems found. The release workflow runs it after building the installers.
//
//   node scripts/checkPackage.mjs [dist/win-unpacked]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(APP_DIR, '../..');

/**
 * The files in an asar archive, as /-separated paths from its root. The archive starts with its
 * index: a 16-byte header (Chromium pickles) whose last 4 bytes give the length of the JSON after it.
 */
export function asarFiles(file) {
  const bytes = readFileSync(file);
  const index = JSON.parse(bytes.toString('utf8', 16, 16 + bytes.readUInt32LE(12)));
  const out = [];
  const walk = (node, at) => {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      if (child.files) walk(child, `${at}/${name}`);
      else out.push(`${at}/${name}`);
    }
  };
  walk(index, '');
  return out;
}

/** The problems with the packaged app in `dir`, or an empty list. */
export function checkPackage(dir) {
  const problems = [];
  const has = (file) => existsSync(join(dir, file));
  const same = (file, source) => has(file) && readFileSync(join(dir, file), 'utf8') === readFileSync(source, 'utf8');

  // 1. ComboDeck's own license and notice, unchanged.
  if (!same('LICENSE.ComboDeck.txt', join(ROOT, 'LICENSE'))) problems.push('LICENSE.ComboDeck.txt is missing or differs from LICENSE');
  if (!same('NOTICE.ComboDeck.txt', join(ROOT, 'NOTICE'))) problems.push('NOTICE.ComboDeck.txt is missing or differs from NOTICE');
  // 2. Every shipped package's license, as this build wrote it.
  if (!same('third-party-licenses.txt', join(APP_DIR, 'out/renderer/third-party-licenses.txt'))) {
    problems.push('third-party-licenses.txt is missing or differs from out/renderer/third-party-licenses.txt');
  }
  // 3. Electron's own notices (electron-builder renames its LICENSE).
  if (!has('LICENSE.electron.txt') && !has('LICENSE')) problems.push("Electron's LICENSE is missing");
  if (!has('LICENSES.chromium.html')) problems.push('LICENSES.chromium.html is missing');

  // The app archive: the built app, and of node_modules only node-pty (everything else is bundled).
  const asarFile = join(dir, 'resources', 'app.asar');
  if (!existsSync(asarFile)) problems.push('resources/app.asar is missing');
  else {
    const files = asarFiles(asarFile);
    for (const want of ['/out/main/index.js', '/out/preload/index.js', '/out/renderer/index.html', '/resources/icon.png', '/package.json']) {
      if (!files.includes(want)) problems.push(`app.asar has no ${want}`);
    }
    const modules = new Set(files.filter((p) => p.startsWith('/node_modules/')).map((p) => p.split('/')[2]).filter(Boolean));
    const extra = [...modules].filter((m) => m !== 'node-pty');
    if (extra.length) problems.push(`app.asar holds node_modules it should not: ${extra.join(', ')}`);
    if (!modules.has('node-pty')) problems.push('app.asar has no node-pty');
    if (files.some((p) => p.endsWith('.map'))) problems.push('app.asar holds source maps');
  }
  // Unpacked beside the archive: node-pty's native part and the CLI the AI features run.
  const unpacked = join(dir, 'resources', 'app.asar.unpacked');
  if (!existsSync(join(unpacked, 'out/cli/combodeck.mjs'))) problems.push('the bundled CLI (app.asar.unpacked/out/cli/combodeck.mjs) is missing');
  if (!existsSync(join(unpacked, 'node_modules/node-pty/lib'))) problems.push('node-pty is not unpacked');
  if (!existsSync(join(unpacked, 'node_modules/node-pty/LICENSE'))) problems.push("node-pty's LICENSE is missing");
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = join(APP_DIR, 'dist');
  const dir = process.argv[2] ? resolve(process.argv[2]) : join(dist, readdirSync(dist).find((d) => d.endsWith('-unpacked')) ?? 'win-unpacked');
  const problems = checkPackage(dir);
  if (problems.length) {
    console.error(`${dir}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`ok: ${dir}`);
}
