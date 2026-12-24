import { app, BrowserWindow, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Smoke mode (used by `pnpm smoke` and CI): open the window, optionally save a
 * screenshot, print a marker line and quit.
 */
const SMOKE = process.env['COMBODECK_SMOKE'] === '1';
const SMOKE_SCREENSHOT = process.env['COMBODECK_SMOKE_SCREENSHOT'];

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
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));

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
