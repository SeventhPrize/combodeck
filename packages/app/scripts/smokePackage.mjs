// Smoke run of a packaged app (decision 0052): open a copy of the demo deck in the packaged
// executable, wait until the slide and its equations render, and run the bundled CLI with the same
// executable as Node, as the AI features do. Exits 1 if either fails.
//
//   node scripts/smokePackage.mjs [dist/win-unpacked/ComboDeck.exe | dist/linux-unpacked/combodeck]
import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = resolve(APP_DIR, '../../examples/demo.combodeck');
const exe = resolve(
  process.argv[2] ?? join(APP_DIR, 'dist', process.platform === 'win32' ? 'win-unpacked/ComboDeck.exe' : 'linux-unpacked/combodeck'),
);

const work = await mkdtemp(join(tmpdir(), 'combodeck-package-'));
const deck = join(work, 'demo.combodeck');
await cp(DEMO, deck, { recursive: true });
const env = { ...process.env, COMBODECK_STATE_DIR: join(work, 'state'), COMBODECK_TRUSTED_FOLDERS: '' };
delete env.ELECTRON_RUN_AS_NODE;
let failed = false;

// The app: smoke mode prints a COMBODECK_SMOKE_ line and exits.
const output = await new Promise((done) => {
  const child = spawn(exe, [deck], { env: { ...env, COMBODECK_SMOKE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stdout.on('data', (d) => (text += d));
  child.stderr.on('data', (d) => (text += d));
  const timer = setTimeout(() => child.kill(), 120_000);
  child.on('exit', (code) => {
    clearTimeout(timer);
    done({ code, text });
  });
});
const marker = output.text.split(/\r?\n/).find((line) => line.startsWith('COMBODECK_SMOKE_'));
console.log(marker ?? output.text.slice(-2000));
if (output.code !== 0 || !marker?.startsWith('COMBODECK_SMOKE_OK') || /math=0\b/.test(marker)) failed = true;

// The CLI, as the AI features start it.
const cli = join(dirname(exe), 'resources', 'app.asar.unpacked', 'out', 'cli', 'combodeck.mjs');
const check = spawnSync(exe, [cli, 'check', deck], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60_000 });
console.log(`combodeck check: ${(check.stdout || check.stderr).trim()}`);
if (check.status !== 0 || !check.stdout.startsWith('ok:')) failed = true;

await rm(work, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
