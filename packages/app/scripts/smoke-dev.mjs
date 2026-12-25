// Smoke run against the dev server (`electron-vite dev`) instead of the build, on a temporary copy
// of the demo deck: catches problems that only show in development, such as Vite pre-bundling a
// second copy of a dependency (the MathJax font bug: \mathbb never rendered in `pnpm dev`).
// Usage: node scripts/smoke-dev.mjs [screenshot.png]
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const appDir = resolve(import.meta.dirname, '..');
const screenshot = process.argv[2] ? resolve(process.argv[2]) : '';
const work = await mkdtemp(join(tmpdir(), 'combodeck-smoke-dev-'));
const deck = join(work, 'demo.combodeck');
await cp(resolve(appDir, '../../examples/demo.combodeck'), deck, { recursive: true });

const child = spawn('pnpm exec electron-vite dev', {
  cwd: appDir,
  shell: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    COMBODECK_SMOKE: '1',
    COMBODECK_DECK: deck,
    ...(screenshot ? { COMBODECK_SMOKE_SCREENSHOT: screenshot } : {}),
  },
});

let output = '';
child.stdout.on('data', (chunk) => (output += chunk));
child.stderr.on('data', (chunk) => (output += chunk));

const finish = async (code) => {
  await rm(work, { recursive: true, force: true }).catch(() => undefined);
  process.exit(code);
};

const timeout = setTimeout(() => {
  console.error('smoke-dev: timed out after 120 s');
  console.error(output.split(/\r?\n/).slice(-20).join('\n'));
  child.kill();
  void finish(1);
}, 120_000);

child.on('exit', () => {
  clearTimeout(timeout);
  const marker = output.split(/\r?\n/).find((line) => line.startsWith('COMBODECK_SMOKE_'));
  console.log(marker ?? output.trim());
  if (screenshot && marker?.startsWith('COMBODECK_SMOKE_OK')) console.log(`smoke-dev: screenshot written to ${screenshot}`);
  void finish(marker?.startsWith('COMBODECK_SMOKE_OK') ? 0 : 1);
});
