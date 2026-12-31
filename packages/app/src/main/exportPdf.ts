/**
 * PDF export (decision 0004): render every slide as a page in a hidden window, print with CSS
 * `@page` sizes, then set each page box to the exact slide size with pdf-lib, anchored at the top.
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import { join } from 'node:path';
import { SheetSchema, sheetLayout } from '@combodeck/core';

/** What each print window shows, handed over when its page asks. */
export interface PrintJob {
  /** A serialized in-memory `Deck`. */
  deck: string;
  /** What each live picture shows (object id → URL). */
  live: Record<string, string>;
  /** The resolved theme as JSON (`Theme`); the built-in theme when absent. */
  theme?: string | undefined;
  /**
   * Slide ids to print, in order (decision 0012). Default: the visible slides. The deck itself
   * stays whole, so the printed slides still inherit from their parents and keep their numbers.
   */
  slides?: string[] | undefined;
  /** The bibliography and citation style as JSON (`{ references, citeStyle }`), decision 0014. */
  citations?: string | undefined;
  /** Notes pages (decision 0022): each slide with its speaker notes below, on a page twice as tall. */
  notes?: boolean | undefined;
  /** Draw no slide or page background (a transparent PNG, decision 0041). */
  transparent?: boolean | undefined;
  /** Print sheet (`Sheet` as JSON, decision 0024): the slides N-up on paper, with bleed and crop marks. */
  sheet?: string | undefined;
}
const pending = new Map<number, PrintJob>();
ipcMain.handle('print:deck', (e) => pending.get(e.sender.id) ?? null);

function loadPrintPage(win: BrowserWindow): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl && !app.isPackaged) return win.loadURL(`${devUrl}?print=1`);
  return win.loadFile(join(__dirname, '../renderer/index.html'), { query: { print: '1' } });
}

/** Load the print page with `job` in a hidden window, wait until it is ready, run `use`. */
async function withPrintPage<T>(
  job: PrintJob,
  use: (win: BrowserWindow) => Promise<T>,
  offscreen = false,
): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 800,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // A hidden window does not paint, so screenshots need offscreen rendering.
      offscreen,
    },
  });
  pending.set(win.webContents.id, job);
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
    return await use(win);
  } finally {
    pending.delete(win.webContents.id);
    win.destroy();
  }
}

/** Render the job's deck to PDF bytes. */
export async function renderPdf(job: PrintJob): Promise<Uint8Array> {
  const deck = JSON.parse(job.deck) as { slideSize: { width: number; height: number } };
  const page = job.sheet
    ? sheetLayout(deck.slideSize, SheetSchema.parse(JSON.parse(job.sheet))).paper
    : { width: deck.slideSize.width, height: deck.slideSize.height * (job.notes ? 2 : 1) };
  return withPrintPage(job, async (win) => {
    const raw = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    return await fixPageBoxes(raw, page.width, page.height);
  });
}

/** How Export Images (decision 0034) shoots each page: a part of it, and the file format. */
export interface ImageOptions {
  /** Per page, the part to keep in slide points (`minX`…`maxY`); null or absent keeps the whole slide. */
  crops?: ({ minX: number; minY: number; maxX: number; maxY: number } | null)[] | undefined;
  format?: 'png' | 'jpeg' | undefined;
  /** JPEG quality, 0–100. */
  quality?: number | undefined;
  /** PNG: no slide background, so only the objects are opaque (Copy as Picture, decision 0041). */
  transparent?: boolean | undefined;
}

/**
 * Render every slide to an image at `dpi` (96 = one pixel per CSS pixel). Uses the DevTools
 * screenshot with a clip and scale, so the resolution does not depend on the window or screen.
 */
export async function renderPngs(job: PrintJob, dpi: number, options: ImageOptions = {}): Promise<Uint8Array[]> {
  const slideWidth = (JSON.parse(job.deck) as { slideSize: { width: number } }).slideSize.width;
  return withPrintPage(job, async (win) => {
    const pages = (await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('.print-page')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })`,
    )) as { x: number; y: number; width: number; height: number }[];
    const rects = pages.map((r, i) => {
      const c = options.crops?.[i];
      if (!c) return r;
      const k = r.width / slideWidth;
      const x0 = Math.max(0, c.minX) * k;
      const y0 = Math.max(0, c.minY) * k;
      const x1 = Math.min(r.width, c.maxX * k);
      const y1 = Math.min(r.height, c.maxY * k);
      return { x: r.x + x0, y: r.y + y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
    });
    const format = options.format ?? 'png';
    const dbg = win.webContents.debugger;
    dbg.attach('1.3');
    try {
      if (options.transparent && format === 'png') await dbg.sendCommand('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
      const out: Uint8Array[] = [];
      for (const r of rects) {
        const shot = (await dbg.sendCommand('Page.captureScreenshot', {
          format,
          ...(format === 'jpeg' ? { quality: Math.round(options.quality ?? 90) } : {}),
          fromSurface: true,
          captureBeyondViewport: true,
          clip: { ...r, scale: dpi / 96 },
        })) as { data: string };
        out.push(new Uint8Array(Buffer.from(shot.data, 'base64')));
      }
      return out;
    } finally {
      dbg.detach();
    }
  }, true);
}

/** A laser-cut file of one slide (decision 0028), as the print page writes it. */
export interface CutFile {
  slide: string;
  text: string;
  skipped: string[];
}

/** Laser-cut files (SVG or DXF) of the job's slides, text converted to outlines on the print page. */
export async function renderCut(job: PrintJob, req: { format: 'svg' | 'dxf'; hairline: boolean; fills: boolean }): Promise<CutFile[]> {
  return withPrintPage(job, async (win) => (await win.webContents.executeJavaScript(`window.__combodeckCut(${JSON.stringify(req)})`)) as CutFile[]);
}

/** Chromium rounds odd page sizes; set every page box to exactly `width` × `height` points. */
export async function fixPageBoxes(bytes: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  // Loaded on first export: pdf-lib is large, and most sessions never export.
  const { PDFDocument } = await import('pdf-lib');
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
