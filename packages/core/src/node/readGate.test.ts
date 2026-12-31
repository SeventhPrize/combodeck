// v1 safety review: the read gate (Trusted Folders, decision 0051) and the bundle-file check.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChangeFileSchema } from '../schema.ts';
import { applyBundleChanges, isInside, loadProject, loadTheme, mayRead, OutsideFileError, readSource, setReadGate } from './index.ts';
import { bibEntry, parseBib } from '../bib.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'combodeck-gate-'));
});
afterEach(async () => {
  setReadGate(null);
  await rm(root, { recursive: true, force: true });
});

describe('read gate', () => {
  it('refuses Windows device and long-path forms, even with no gate (second review)', () => {
    expect(mayRead('\\\\?\\C:\\Users\\x.txt')).toBe(false);
    expect(mayRead('\\\\.\\pipe\\x')).toBe(false);
    expect(mayRead('//?/C:/x.txt')).toBe(false);
  });

  it('keeps a refused project file off the watched files and so off TeX\'s search path (second review)', async () => {
    const deck = join(root, 'talk.combodeck');
    await mkdir(join(deck, 'slides'), { recursive: true });
    await mkdir(join(root, 'private'));
    await writeFile(join(root, 'private', 'macros.tex'), '\\newcommand{\\R}{\\mathbb{R}}');
    await writeFile(join(deck, 'project.toml'), 'preamble = ["../../private/macros.tex", "own.tex"]\n');
    await writeFile(join(deck, 'own.tex'), '');
    setReadGate((abs) => isInside(deck, abs));
    const loaded = await loadProject(deck, { project: 'project.toml' });
    expect(loaded.files.map((f) => resolve(f))).toEqual([resolve(deck, 'project.toml'), resolve(deck, 'own.tex')]);
    expect(loaded.preamble).not.toContain('mathbb');
  });

  it('reads anything with no gate, and only what the gate allows with one', async () => {
    const deck = join(root, 'talk.combodeck');
    await mkdir(deck);
    await writeFile(join(root, 'secret.txt'), 'private');
    await writeFile(join(deck, 'own.txt'), 'mine');
    expect(await readSource(join(root, 'secret.txt'), 'utf8')).toBe('private');

    const asked: string[] = [];
    setReadGate((abs) => {
      asked.push(abs);
      return isInside(deck, abs);
    });
    expect(mayRead(join(deck, 'own.txt'))).toBe(true);
    expect(await readSource(join(deck, 'own.txt'), 'utf8')).toBe('mine');
    await expect(readSource(join(root, 'secret.txt'), 'utf8')).rejects.toBeInstanceOf(OutsideFileError);
    // A path that climbs out is resolved before the gate sees it.
    expect(mayRead(join(deck, '..', 'secret.txt'))).toBe(false);
    expect(asked).toContain(resolve(root, 'secret.txt'));
  });

  it('does not read a theme outside the gate', async () => {
    const deck = join(root, 'talk.combodeck');
    await mkdir(deck);
    await writeFile(join(root, 'theme.json'), JSON.stringify({ name: 'Outside' }));
    setReadGate((abs) => isInside(deck, abs));
    const loaded = await loadTheme(deck, { theme: '../theme.json' });
    expect(loaded.status).not.toBe('ok');
  });
});

describe('bundle changes', () => {
  it('writes only the files of a deck bundle', async () => {
    await applyBundleChanges(root, [['slides/a.json', '{}'], ['deck.json', '{}']], []);
    for (const bad of ['../x.json', 'slides/../../x.json', 'theme.json', 'slides/.hidden.json', 'slides/a.txt', '/etc/x.json', 'C:/x.json']) {
      await expect(applyBundleChanges(root, [[bad, '{}']], [])).rejects.toThrow(/not a file of a deck bundle/);
      await expect(applyBundleChanges(root, [], [bad])).rejects.toThrow(/not a file of a deck bundle/);
    }
  });
});

describe('change records', () => {
  it('take only content hashes for file versions', () => {
    const hash = 'a'.repeat(64);
    expect(ChangeFileSchema.safeParse({ path: 'x.txt', before: hash, after: null }).success).toBe(true);
    expect(ChangeFileSchema.safeParse({ path: 'x.txt', before: '../../secret', after: null }).success).toBe(false);
  });
});

describe('bibliography keys (second review)', () => {
  it('finds only the bibliography\'s own entries', () => {
    const bib = parseBib('@article{lee, author = {Lee, A.}, title = {T}, year = {2020}}');
    expect(bibEntry(bib, 'lee')?.fields['author']).toBe('Lee, A.');
    expect(bibEntry(bib, 'constructor')).toBeUndefined();
    expect(bibEntry(bib, 'toString')).toBeUndefined();
    expect(bibEntry({ broken: {} } as never, 'broken')).toBeUndefined();
  });
});
