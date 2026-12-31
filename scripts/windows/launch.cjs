// ComboDeck launcher for Windows (until the Phase 3.5 installers; decision 0036). The desktop and
// Start-menu shortcuts and a double-clicked .cdh run it with Electron itself:
//   electron.exe launch.cjs [deck]   (a .combodeck folder or a .cdh file)
// It rebuilds the app when a source file is newer than the build, starts the app on the deck as a
// process of its own, and exits. Electron is a windowed program, so nothing flashes on screen, and
// no PowerShell, cmd or Node process is started or left running beside the app.
const { app, dialog } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const { openSync, readdirSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { homedir, tmpdir } = require('node:os');

const repo = resolve(__dirname, '..', '..');
const appDir = join(repo, 'packages', 'app');
const built = join(appDir, 'out', 'main', 'index.js');
const log = join(tmpdir(), 'combodeck-launch.log');

/** Whether any file under `dir` changed after `since` (ms); stops at the first one. */
function newerIn(dir, since) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const e of entries) {
    const path = join(dir, e.name);
    if (e.isDirectory() ? newerIn(path, since) : statSync(path).mtimeMs > since) return true;
  }
  return false;
}

/** The build is missing, or older than a source file of the packages it bundles. */
function stale() {
  let since;
  try {
    since = statSync(built).mtimeMs;
  } catch {
    return true;
  }
  return ['core', 'render', 'app'].some((p) => newerIn(join(repo, 'packages', p, 'src'), since));
}

/** Build the app (as `pnpm build` in packages/app does), with its output in the log file. */
function build() {
  const node = join(homedir(), '.local', 'node');
  const env = { ...process.env, PATH: `${node};${process.env.PATH ?? ''}` };
  const out = openSync(log, 'w');
  const r = spawnSync('pnpm exec electron-vite build', { cwd: appDir, env, shell: true, windowsHide: true, stdio: ['ignore', out, out] });
  return r.status === 0;
}

const deck = process.argv.slice(2).find((a) => !a.startsWith('-'));

if (stale() && !build()) {
  app.whenReady().then(() => {
    dialog.showErrorBox('ComboDeck', `ComboDeck could not be built. See ${log}`);
    app.exit(1);
  });
} else {
  spawn(process.execPath, deck ? [appDir, resolve(deck)] : [appDir], { cwd: appDir, detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
}
