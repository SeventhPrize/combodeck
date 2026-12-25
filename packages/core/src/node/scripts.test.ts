import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runLiveScript } from './scripts.ts';
import type { ImageObject, LiveScript } from '../schema.ts';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'combodeck-scripts-'));
  await mkdir(join(root, 'talk.combodeck'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

const picture = (command: string, timeout?: number) =>
  ({ type: 'image', id: 'fig', x: 0, y: 0, width: 288, height: 144, live: { path: '../fig.txt', frozen: false, script: { command, ...(timeout ? { timeout } : {}) } } }) as unknown as ImageObject & { live: { script: LiveScript } };

describe('live scripts (decision 0025)', () => {
  it('runs in the folder the deck is in, with the box size in its environment', async () => {
    const write = `node -e "require('fs').writeFileSync(process.env.COMBODECK_OUTPUT, [process.env.COMBODECK_WIDTH_IN, process.env.COMBODECK_HEIGHT_IN, process.env.COMBODECK_SLIDE, require('path').basename(process.cwd())].join(' '))"`;
    const r = await runLiveScript(join(root, 'talk.combodeck'), 's1', picture(write));
    expect(r.ok, r.output).toBe(true);
    expect(await readFile(join(root, 'fig.txt'), 'utf8')).toBe(`4 2 s1 ${root.split(/[\\/]/).pop()}`);
  });

  it('reports failures and stops commands that run too long', async () => {
    const bad = await runLiveScript(join(root, 'talk.combodeck'), 's1', picture(`node -e "console.error('no data'); process.exit(3)"`));
    expect(bad).toMatchObject({ ok: false, code: 3 });
    expect(bad.output).toContain('no data');
    const slow = await runLiveScript(join(root, 'talk.combodeck'), 's1', picture(`node -e "setTimeout(() => {}, 60000)"`, 1));
    expect(slow.ok).toBe(false);
    expect(slow.output).toMatch(/stopped after 1 s/);
  }, 20000);
});
