// v1 safety review: the read gate (Trusted Folders, decision 0051) and the bundle-file check.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChangeFileSchema } from '../schema.ts';
import { applyBundleChanges, isInside, loadTheme, mayRead, OutsideFileError, readSource, setReadGate } from './index.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'combodeck-gate-'));
});
afterEach(async () => {
  setReadGate(null);
  await rm(root, { recursive: true, force: true });
});

describe('read gate', () => {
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
