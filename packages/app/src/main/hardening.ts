/**
 * Electron hardening (v1 security review, docs/reviews/v1-safety-performance.md). Imported first in
 * `index.ts`, before any module registers IPC handlers:
 *
 * - The app's windows show only ComboDeck's own page: navigating anywhere else (a link inside an
 *   equation, a file or link dropped on the window, a redirect) is stopped, and https links go to
 *   the user's browser instead. A page that is not ComboDeck's never gets its powers.
 * - The main process answers IPC only from that page (defence in depth for the same reason).
 * - Permission requests are refused except the few the app uses (clipboard, fullscreen, the font
 *   list).
 */
import { app, ipcMain, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GUIDE_SCHEME } from '../shared/guides.ts';

/** The dev server's address (`pnpm dev`), never in a packaged app. */
function devUrl(): string | undefined {
  return app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
}

/** Whether `url` is ComboDeck's own page (the built `index.html` with any query, or the dev server). */
export function isAppUrl(url: string): boolean {
  const page = pathToFileURL(join(__dirname, '../renderer/index.html')).href;
  if (url === page || url.startsWith(`${page}?`) || url.startsWith(`${page}#`)) return true;
  const dev = devUrl();
  if (!dev) return false;
  const base = dev.replace(/\/+$/, '');
  return url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`);
}

/** The frame that sent an IPC message is ComboDeck's page. */
function fromApp(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url;
  return typeof url === 'string' && isAppUrl(url);
}

// Every handler the app registers answers only ComboDeck's page. The listener types are Electron's
// own, whose arguments are `any[]` (what a page sends is untyped).
type InvokeListener = Parameters<typeof ipcMain.handle>[1];
type EventListener = Parameters<typeof ipcMain.on>[1];
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel: string, listener: InvokeListener): void => {
  handle(channel, (e, ...args) => {
    if (!fromApp(e)) throw new Error(`${channel} was refused: the request did not come from ComboDeck's page`);
    return listener(e, ...args);
  });
};
const listeners = new WeakMap<EventListener, EventListener>();
const on = ipcMain.on.bind(ipcMain);
const off = ipcMain.off.bind(ipcMain);
ipcMain.on = (channel: string, listener: EventListener) => {
  const guarded: EventListener = (e, ...args) => {
    if (fromApp(e)) listener(e, ...args);
  };
  listeners.set(listener, guarded);
  return on(channel, guarded);
};
ipcMain.off = (channel: string, listener: EventListener) => off(channel, listeners.get(listener) ?? listener);
ipcMain.removeListener = ipcMain.off;

/** The guide window's contents (decision 0054), which may also move between the guide pages. */
const guideContents = new WeakSet<WebContents>();

/** Let `wc` show the guide pages (`combodeck-guide://docs/…`) as well. Its page gets no IPC: it is not ComboDeck's page. */
export function allowGuidePages(wc: WebContents): void {
  guideContents.add(wc);
}

const isGuidePage = (wc: WebContents, url: string): boolean => guideContents.has(wc) && url.startsWith(`${GUIDE_SCHEME}://docs/`);

/** Keep `wc` on ComboDeck's page: other navigations are stopped (https links open in the browser). */
function keepOnApp(wc: WebContents): void {
  const stop = (e: Electron.Event, url: string) => {
    if (isAppUrl(url) || isGuidePage(wc, url)) return;
    e.preventDefault();
    if (url.startsWith('https://')) void shell.openExternal(url);
  };
  wc.on('will-navigate', stop);
  wc.on('will-redirect', (e, url) => {
    if (!isAppUrl(url) && !isGuidePage(wc, url)) e.preventDefault();
  });
  wc.on('will-attach-webview', (e) => e.preventDefault());
  // Windows a page opens: denied unless the window that owns `wc` allows them (the main window
  // sets its own handler for the presenter's audience window).
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
}

app.on('web-contents-created', (_e, wc) => keepOnApp(wc));

/** Permissions ComboDeck's page uses; everything else (camera, microphone, location…) is refused. */
const ALLOWED = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'local-fonts']);

void app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => callback(ALLOWED.has(permission) && isAppUrl(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ALLOWED.has(permission) && (wc === null || isAppUrl(wc.getURL())));
});
