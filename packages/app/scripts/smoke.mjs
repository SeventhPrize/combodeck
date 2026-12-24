// Launch the built app in smoke mode: it opens the window, checks the slide canvas,
// optionally writes a screenshot, prints COMBODECK_SMOKE_OK and exits.
// Usage: node scripts/smoke.mjs [screenshot.png]
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import electronPath from 'electron';

const screenshot = process.argv[2] ? resolve(process.argv[2]) : '';
const child = spawn(electronPath, ['.'], {
  cwd: resolve(import.meta.dirname, '..'),
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    COMBODECK_SMOKE: '1',
    ...(screenshot ? { COMBODECK_SMOKE_SCREENSHOT: screenshot } : {}),
  },
});

let output = '';
child.stdout.on('data', (chunk) => (output += chunk));
child.stderr.on('data', (chunk) => (output += chunk));

const timeout = setTimeout(() => {
  console.error('smoke: timed out after 60 s');
  child.kill();
  process.exit(1);
}, 60_000);

child.on('exit', (code) => {
  clearTimeout(timeout);
  const marker = output.split(/\r?\n/).find((line) => line.startsWith('COMBODECK_SMOKE_'));
  console.log(marker ?? output.trim());
  if (screenshot && code === 0) console.log(`smoke: screenshot written to ${screenshot}`);
  process.exit(code === 0 && marker?.startsWith('COMBODECK_SMOKE_OK') ? 0 : 1);
});
