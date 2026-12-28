// THIRD_PARTY_NOTICES.md is kept by hand, and the About popup shows its tables as the credits; the
// full license texts come from the installed packages (decision 0048). These tests keep the two in
// step: every package the workspace depends on is listed, at its installed version and with its
// license, and every package the app ships has a license text. Run by `pnpm test`.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { shippedPackages, thirdPartyLicenses } from './thirdPartyLicenses.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const PACKAGES = ['core', 'render', 'app', 'cli'];
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** The tables of the notices file: each row's cells by column name, under its section heading. */
function noticeRows() {
  const rows = [];
  let section = '';
  let header = null;
  for (const line of readFileSync(join(REPO, 'THIRD_PARTY_NOTICES.md'), 'utf8').split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      section = line.slice(3).trim();
      header = null;
      continue;
    }
    if (!line.trimStart().startsWith('|')) {
      header = null;
      continue;
    }
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    if (!header) header = cells;
    else rows.push({ section, line, cell: Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])) });
  }
  return rows;
}

/** The row that names a package, as a link's text or in backticks. */
const rowNaming = (rows, name) => rows.find((r) => r.line.includes(`[${name}]`) || r.line.includes(`\`${name}\``));

/** The workspace's own dependencies (not each other), with whether any package ships them. */
function directDependencies() {
  const deps = new Map();
  const add = (dir, pkg) => {
    for (const [kind, runtime] of [['dependencies', true], ['devDependencies', false]]) {
      for (const [name, spec] of Object.entries(pkg[kind] ?? {})) {
        if (spec.startsWith('workspace:')) continue;
        const d = deps.get(name) ?? { name, runtime: false, from: dir };
        d.runtime ||= runtime;
        deps.set(name, d);
      }
    }
  };
  add(REPO, readJson(join(REPO, 'package.json')));
  for (const p of PACKAGES) add(join(REPO, 'packages', p), readJson(join(REPO, 'packages', p, 'package.json')));
  return [...deps.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The installed version of a dependency, as the package that declares it resolves it. */
function installedVersion(dep) {
  const file = join(dep.from, 'node_modules', dep.name, 'package.json');
  return existsSync(file) ? readJson(file).version : null;
}

/** SPDX ids in the notices' own words, where they write the license out. */
const LICENSE_WORDS = { 'OFL-1.1': 'SIL Open Font License 1.1' };

test('every package the workspace depends on is in THIRD_PARTY_NOTICES.md', () => {
  const rows = noticeRows();
  const missing = [];
  for (const dep of directDependencies()) {
    const row = rowNaming(rows, dep.name);
    if (!row) missing.push(dep.name);
    else if (dep.runtime) assert.ok(['Packages', 'Fonts'].includes(row.section), `${dep.name} ships with ComboDeck but is listed under "${row.section}"`);
  }
  assert.deepEqual(missing, [], 'add these to THIRD_PARTY_NOTICES.md (CLAUDE.md, Conventions)');
});

test('the notices give each package its installed version', () => {
  const rows = noticeRows();
  for (const dep of directDependencies()) {
    const version = installedVersion(dep);
    const row = rowNaming(rows, dep.name);
    if (!version || !row) continue;
    assert.ok(row.line.includes(version), `${dep.name} is ${version} now, but THIRD_PARTY_NOTICES.md says otherwise: ${row.cell['Version'] ?? row.line}`);
  }
});

test("the notices give each shipped package its own license", () => {
  const rows = noticeRows();
  const shipped = new Map(shippedPackages().map(({ pkg }) => [pkg.name, pkg]));
  for (const dep of directDependencies()) {
    const pkg = shipped.get(dep.name);
    const row = rowNaming(rows, dep.name);
    if (!pkg || !row || typeof pkg.license !== 'string') continue;
    // The first license of an expression such as "CPAL-1.0 OR AGPL-1.0" is the one a row must name.
    const first = pkg.license.replace(/^\(/, '').split(/\s+(?:OR|AND)\s+/)[0];
    const words = LICENSE_WORDS[first] ?? first;
    assert.ok(row.cell['License']?.includes(words), `${dep.name} is ${pkg.license}, but its row reads: ${row.cell['License']}`);
  }
});

test('every package the app ships has a license text, with its name and version', () => {
  const text = thirdPartyLicenses();
  const shipped = shippedPackages();
  assert.ok(shipped.length > 0);
  for (const { pkg } of shipped) assert.ok(text.includes(`\n${pkg.name} ${pkg.version}\nLicense: `), `${pkg.name} ${pkg.version} has a section`);
  assert.doesNotMatch(text, /\nLicense: not stated\n/, 'every shipped package names its license');
});

test('ComboDeck itself is Apache-2.0 everywhere it says', () => {
  const manifests = [join(REPO, 'package.json'), ...PACKAGES.map((p) => join(REPO, 'packages', p, 'package.json'))];
  for (const file of manifests) assert.equal(readJson(file).license, 'Apache-2.0', file);
  assert.match(readFileSync(join(REPO, 'python', 'pyproject.toml'), 'utf8'), /^license = "Apache-2\.0"$/m, 'python/pyproject.toml');
  assert.match(readFileSync(join(REPO, 'LICENSE'), 'utf8'), /^\s*Apache License\s*\n\s*Version 2\.0/, 'LICENSE');
});
