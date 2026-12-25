/**
 * PDF export (decision 0004): render every slide as a page in a hidden window, print with CSS
 * `@page` sizes, then set each page box to the exact slide size with pdf-lib, anchored at the top.
 */
import { BrowserWindow, ipcMain } from 'electron';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';

/** Deck JSON (and live-picture URLs) for each print window, handed over when its page asks. */
const pending = new Map<number, { deck: string; live: Record<string, string> }>();
ipcMain.handle('print:deck', (e) => pending.get(e.sender.id) ?? null);

function loadPrintPage(win: BrowserWindow): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) return win.loadURL(`${devUrl}?print=1`);
  return win.loadFile(join(__dirname, '../renderer/index.html'), { query: { print: '1' } });
}

/** Render `deckJson` (a serialized in-memory `Deck`) to PDF bytes. */
export async function renderPdf(deckJson: string, live: Record<string, string> = {}): Promise<Uint8Array> {
  const deck = JSON.parse(deckJson) as { slideSize: { width: number; height: number } };
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 800,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  pending.set(win.webContents.id, { deck: deckJson, live });
  try {
    const ready = new Promise<void>((resolve, reject) => {
      const onReady = (e: Electron.IpcMainEvent) => {
        if (e.sender !== win.webContents) return;
        ipcMain.off('print:ready', onReady);
        resolve();
      };
      ipcMain.on('print:ready', onReady);
      setTimeout(() => {
        ipcMain.off('print:ready', onReady);
        reject(new Error('print page did not become ready within 30 s'));
      }, 30_000);
    });
    await loadPrintPage(win);
    await ready;
    const raw = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    return await fixPageBoxes(raw, deck.slideSize.width, deck.slideSize.height);
  } finally {
    pending.delete(win.webContents.id);
    win.destroy();
  }
}

/** Chromium rounds odd page sizes; set every page box to exactly `width` × `height` points. */
export async function fixPageBoxes(bytes: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes);
  let changed = false;
  for (const page of pdf.getPages()) {
    const box = page.getMediaBox();
    if (Math.abs(box.width - width) < 1e-3 && Math.abs(box.height - height) < 1e-3) continue;
    // PDF y runs up from the bottom; content is laid out from the top edge.
    const top = box.y + box.height;
    page.setMediaBox(box.x, top - height, width, height);
    page.setCropBox(box.x, top - height, width, height);
    changed = true;
  }
  return changed ? await pdf.save() : bytes;
}
