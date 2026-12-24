import { app, BrowserWindow, ipcMain, shell, type WebContents } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LiveFileWatcher } from './liveFile.ts';

/** Live-object file watching (SCOPE §6.9): one watcher, updates routed to the requesting window. */
const liveOwners = new Map<string, WebContents>();
const liveFiles = new LiveFileWatcher(
  (u) => {
    const wc = liveOwners.get(u.id);
    if (wc && !wc.isDestroyed()) wc.send('live:update', u);
  },
  (s) => {
    const wc = liveOwners.get(s.id);
    if (wc && !wc.isDestroyed()) wc.send('live:status', s);
  },
);
ipcMain.handle('live:watch', (e, id: string, path: string) => {
  liveOwners.set(id, e.sender);
  liveFiles.watch(id, path);
});
ipcMain.handle('live:unwatch', (_e, id: string) => {
  liveOwners.delete(id);
  liveFiles.unwatch(id);
});
ipcMain.handle('live:refresh', (_e, id: string) => liveFiles.refresh(id));

/**
 * Smoke mode (used by `pnpm smoke` and CI): open the window, optionally save a
 * screenshot, print a marker line and quit.
 */
const SMOKE = process.env['COMBODECK_SMOKE'] === '1';
const SMOKE_SCREENSHOT = process.env['COMBODECK_SMOKE_SCREENSHOT'];

/** M0 spikes: COMBODECK_SPIKE=s1|s2 opens a spike page; COMBODECK_SPIKE_OUT=<dir> also runs it. */
const SPIKE = process.env['COMBODECK_SPIKE'];
const SPIKE_OUT = process.env['COMBODECK_SPIKE_OUT'];

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'ComboDeck',
    backgroundColor: '#e6e7ea',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => {
    if (SMOKE) win.showInactive();
    else win.show();
  });

  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  const query: Record<string, string> = SPIKE ? { spike: SPIKE } : {};
  if (!app.isPackaged && devUrl) void win.loadURL(SPIKE ? `${devUrl}?spike=${SPIKE}` : devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { query });

  if (SPIKE && SPIKE_OUT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void import('./spikes.ts').then(({ runSpike }) => runSpike(win, SPIKE, SPIKE_OUT, liveFiles));
      }, 1000);
    });
  }

  if (SMOKE) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => void finishSmoke(win), 1500);
    });
    win.webContents.once('did-fail-load', (_event, code, description) => {
      console.error(`COMBODECK_SMOKE_FAIL load ${code} ${description}`);
      app.exit(1);
    });
  }

  return win;
}

async function finishSmoke(win: BrowserWindow): Promise<void> {
  try {
    const title = await win.webContents.executeJavaScript('document.title');
    const slides = await win.webContents.executeJavaScript(
      'document.querySelectorAll("[data-testid=slide-canvas]").length',
    );
    if (SMOKE_SCREENSHOT) {
      const image = await win.webContents.capturePage();
      await writeFile(SMOKE_SCREENSHOT, image.toPNG());
    }
    console.log(`COMBODECK_SMOKE_OK title=${String(title)} slides=${String(slides)}`);
    app.exit(slides === 1 ? 0 : 1);
  } catch (error) {
    console.error('COMBODECK_SMOKE_FAIL', error);
    app.exit(1);
  }
}

void app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
