// The full license texts of every package the app ships (decision 0048). The MIT, BSD, Apache and OFL
// licenses ask that their text travels with every copy, and Vite's bundling drops the packages' own
// LICENSE files, so the build collects them here: the app's runtime dependencies, those of the
// workspace packages it bundles, and theirs in turn. Development dependencies are not shipped and
// are left out; Electron's own notices ship with its binary (LICENSES.chromium.html).
//
// Run directly (`node scripts/thirdPartyLicenses.mjs out.txt`) to write the text to a file.
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** License, notice and copying files at the top of a package, in a stable order. */
const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

/** The copyright line inside the Source fonts themselves (their `name` table), which Fontsource's
 * license files replace with "Google Inc.". */
const adobeFont = (line) =>
  `The fonts are Adobe's. The font files carry this copyright notice: "${line.replace(/\.$/, '')}". The package's license file names Google Inc. in error; the license text itself is the SIL Open Font License 1.1, unchanged.`;

/** Facts about a package that its own files leave out (decision 0048). */
const EXTRA_NOTES = {
  '@mathjax/mathjax-newcm-font':
    'The font data is made from the New Computer Modern fonts, which their author distributes under the GUST Font License (https://www.gust.org.pl/projects/e-foundry/licenses).',
  citeproc: [
    'citeproc-js is offered under the Common Public Attribution License 1.0 (or any later version) or the GNU Affero General Public License 3.0 (or any later version); its package.json says "AGPL-1.0", but its LICENSE file says version 3. ComboDeck uses it under the CPAL.',
    'ComboDeck includes citeproc-js 2.5.0 unmodified, in executable form. Its Source Code is available under the terms of the CPAL from the npm registry (https://registry.npmjs.org/citeproc/-/citeproc-2.5.0.tgz) and from its repository (https://github.com/Juris-M/citeproc-js), and the ComboDeck source repository names that exact version in its lockfile.',
    "citeproc-js's license names no Exhibit B attribution information, so CPAL section 14 asks for no attribution display (section 14(c)). The full CPAL text is at the end of this file.",
  ].join('\n\n'),
  '@fontsource/source-sans-3': adobeFont('© 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’'),
  '@fontsource/source-serif-4': adobeFont('© 2014 - 2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name ‘Source’.'),
  '@fontsource/source-code-pro': adobeFont('© 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’'),
};

/** Packages whose license file is only a pointer to a license: the license's full text is added. */
const FULL_TEXT = { citeproc: 'CPAL-1.0' };

/** Licenses whose package.json metadata is wrong, as their license file states them. */
const LICENSE_CORRECTIONS = { citeproc: 'CPAL-1.0 OR AGPL-3.0-or-later (CPAL used)' };

/** The MIT License's standard text, for packages that name it but ship no license file. */
const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Standard texts for licenses named by packages that ship no license file. */
function standardText(spdx) {
  if (spdx === 'MIT') return MIT_TEXT;
  // ComboDeck's own LICENSE is the Apache License 2.0, unchanged (decision 0048).
  if (spdx === 'Apache-2.0') return readFileSync(resolve(APP_DIR, '../../LICENSE'), 'utf8').replace(/\r\n/g, '\n').replace(/^\s*\n/, '').trimEnd();
  // The CPAL text as SPDX publishes it (spdx/license-list-data, text/CPAL-1.0.txt).
  if (spdx === 'CPAL-1.0') return readFileSync(join(APP_DIR, 'scripts', 'licenses', 'CPAL-1.0.txt'), 'utf8').replace(/\r\n/g, '\n').trim();
  return null;
}

function authorOf(pkg) {
  if (typeof pkg.author === 'string') return pkg.author.replace(/\s*<[^>]*>/, '');
  if (pkg.author && typeof pkg.author.name === 'string') return pkg.author.name;
  return null;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Where `name` resolves from `fromDir`, by Node's rule: each ancestor's `node_modules` in turn. */
function findPackage(fromDir, name) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    if (basename(dir) !== 'node_modules') {
      const candidate = join(dir, 'node_modules', name);
      if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    }
    if (dirname(dir) === dir) return null;
  }
}

function isWorkspace(spec) {
  return typeof spec === 'string' && spec.startsWith('workspace:');
}

/**
 * Every package reachable through `dependencies` and `optionalDependencies` from the app and from the
 * `combodeck` CLI, which the installed app carries bundled (decision 0052), keyed by name and
 * version. Workspace packages are walked through but not listed: they are ComboDeck.
 */
export function shippedPackages(appDir = APP_DIR) {
  const found = new Map();
  const seen = new Set();
  const visit = (dir, isOwn) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    const pkg = readJson(join(dir, 'package.json'));
    if (!isOwn) found.set(`${pkg.name}@${pkg.version}`, { dir, pkg });
    const deps = { ...pkg.dependencies, ...pkg.optionalDependencies };
    for (const [name, spec] of Object.entries(deps)) {
      const at = findPackage(dir, name);
      // An optional dependency for another platform is not installed, and so not shipped.
      if (at) visit(at, isOwn && isWorkspace(spec));
    }
  };
  visit(realpathSync(appDir), true);
  visit(realpathSync(resolve(appDir, '../cli')), true);
  return [...found.values()].sort((a, b) => a.pkg.name.localeCompare(b.pkg.name) || a.pkg.version.localeCompare(b.pkg.version));
}

function licenseName(pkg) {
  if (LICENSE_CORRECTIONS[pkg.name]) return LICENSE_CORRECTIONS[pkg.name];
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type).join(' OR ');
  return 'not stated';
}

/** The text of the license files, one section per package, under a short header. */
export function thirdPartyLicenses(appDir = APP_DIR) {
  const rule = '-'.repeat(78);
  const parts = [
    'ComboDeck: third-party licenses',
    '',
    'ComboDeck includes the packages below. Each section gives the package, its version and license,',
    'and the license and notice files the package ships with, unchanged.',
  ];
  const missing = new Set();
  for (const { dir, pkg } of shippedPackages(appDir)) {
    const files = readdirSync(dir)
      .filter((f) => LICENSE_FILE.test(f))
      .sort();
    parts.push('', rule, `${pkg.name} ${pkg.version}`, `License: ${licenseName(pkg)}`);
    if (typeof pkg.homepage === 'string') parts.push(`Home page: ${pkg.homepage}`);
    parts.push(rule);
    if (files.length === 0) {
      const author = authorOf(pkg);
      parts.push('', `The package ships no license file. Its package.json names the ${licenseName(pkg)} license${author ? ` and ${author} as its author` : ''}; the license's standard text is at the end of this file.`);
      missing.add(licenseName(pkg));
    }
    if (EXTRA_NOTES[pkg.name]) parts.push('', EXTRA_NOTES[pkg.name]);
    if (FULL_TEXT[pkg.name]) missing.add(FULL_TEXT[pkg.name]);
    for (const f of files) {
      if (files.length > 1) parts.push('', `[${f}]`);
      parts.push('', readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim());
    }
  }
  for (const spdx of [...missing].sort()) {
    const text = standardText(spdx);
    if (!text) throw new Error(`No standard text for ${spdx}, which a package names without shipping the text`);
    parts.push('', rule, `Standard text: ${spdx}`, rule, '', text);
  }
  return parts.join('\n') + '\n';
}

/** Vite plugin: `virtual:third-party-licenses` exports the text, and the build also writes it as a file. */
export function thirdPartyLicensesPlugin() {
  const id = 'virtual:third-party-licenses';
  let text = null;
  const get = () => (text ??= thirdPartyLicenses());
  return {
    name: 'combodeck-third-party-licenses',
    resolveId: (source) => (source === id ? '\0' + id : null),
    load: (key) => (key === '\0' + id ? `export default ${JSON.stringify(get())};` : null),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'third-party-licenses.txt', source: get() });
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  const text = thirdPartyLicenses();
  if (out) writeFileSync(out, text);
  else process.stdout.write(text);
}
