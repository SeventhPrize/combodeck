/**
 * Pictures (SCOPE §6.9): the `combodeck://` protocol that serves bundle files and live-picture
 * bytes to renderer pages, live-picture watching with snapshots kept in the bundle, and the file
 * operations behind Insert › Picture, freeze and convert-to-static.
 *
 * URLs: `combodeck://bundle/<bundle-relative path>` (a file of the open deck, e.g. `assets/a.png`);
 * `combodeck://live/<object id>/<hash>` (the last complete version of a live picture's source).
 */
import { ASSETS_DIR, CLIPBOARD_MIME, PICTURE_EXTENSIONS, VIDEO_EXTENSIONS, PDF_MIME, SNAPSHOTS_DIR, extensionOf, imageMime, imageSize, pictureSourceMime, sniffImageMime, snapshotPath } from '@combodeck/core';
import { deckRelativePath, isInside, mayRead, pdfPageToSvg, resolveLiveSource, writeFileAtomic } from '@combodeck/core/node';
import { grantFile } from './trust.ts';
import { latexCacheFile } from './latex.ts';
import { BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, protocol, type WebContents } from 'electron';
import { createHash } from 'node:crypto';
import { cp, mkdir, open, readFile, readdir, rm, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { GUIDE_SCHEME } from '../shared/guides.ts';
import { LiveFileWatcher, OUTSIDE_MESSAGE, type LiveFileUpdate } from './liveFile.ts';

export const SCHEME = 'combodeck';

/** Must run before the app is ready. */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
    // The guide window's pages (decision 0054): standard, so relative links and pictures resolve.
    { scheme: GUIDE_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/** Folder of the open deck, for `combodeck://bundle/…` and snapshots. */
let deckDir: string | null = null;
export function setDeckDir(dir: string | null): void {
  deckDir = dir;
}

export function getDeckDir(): string | null {
  return deckDir;
}

/**
 * A path as stored in the deck: relative to the bundle folder (forward slashes) when there is one.
 * A single-file deck names outside files from where the `.cdh` is (decision 0044).
 */
export function deckRelative(absPath: string): string {
  return deckDir ? deckRelativePath(deckDir, absPath) : absPath;
}

/** Last complete bytes of each live picture's source, by object id. */
const latest = new Map<string, { hash: string; mime: string; bytes: Uint8Array }>();
/** Hash of each snapshot as last written or read, by object id (avoids rewriting unchanged files). */
const snapshotHashes = new Map<string, string>();
const owners = new Map<string, WebContents>();

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const toPosix = (p: string) => p.split(sep).join('/');

function inBundle(rel: string): string | null {
  if (!deckDir) return null;
  const root = resolve(deckDir);
  const abs = resolve(root, rel);
  return abs.startsWith(root + sep) ? abs : null;
}

export function bundleUrl(rel: string, version?: string): string {
  return `${SCHEME}://bundle/${rel.split('/').map(encodeURIComponent).join('/')}${version ? `?v=${version}` : ''}`;
}

/**
 * Bytes as a response, honouring a `Range` request (a video seeks by asking for parts of its
 * file). Media pages capture frames into canvases, so the bytes are open to any origin.
 */
async function bytesResponse(request: Request, source: Uint8Array | string, mime: string, cache?: string): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': mime, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' };
  if (cache) headers['cache-control'] = cache;
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  const n = typeof source === 'string' ? (await stat(source)).size : source.length;
  const read = async (start: number, end: number): Promise<Uint8Array> => {
    if (typeof source !== 'string') return source.slice(start, end + 1);
    const fh = await open(source, 'r');
    try {
      const buf = new Uint8Array(end - start + 1);
      await fh.read(buf, 0, buf.length, start);
      return buf;
    } finally {
      await fh.close();
    }
  };
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
    if (start >= n || start > end) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${n}` } });
    start = Math.max(0, start);
    end = Math.max(start, end);
    return new Response((await read(start, end)).buffer as ArrayBuffer, { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${n}`, 'content-length': String(end - start + 1) } });
  }
  return new Response((await read(0, n - 1)).buffer as ArrayBuffer, { headers: { ...headers, 'content-length': String(n) } });
}

export function handleProtocol(): void {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    const parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
    if (url.host === 'live') {
      const entry = latest.get(parts[0] ?? '');
      if (!entry || entry.hash !== parts[1]) return new Response(null, { status: 404 });
      return bytesResponse(request, entry.bytes, entry.mime, 'no-store');
    }
    if (url.host === 'latex') {
      const bytes = await latexCacheFile(parts[0] ?? '');
      return bytes ? new Response(bytes.slice().buffer, { headers: { 'content-type': 'image/svg+xml' } }) : new Response(null, { status: 404 });
    }
    if (url.host === 'bundle') {
      const abs = inBundle(parts.join('/'));
      if (!abs) return new Response(null, { status: 403 });
      try {
        return await bytesResponse(request, abs, imageMime(abs) ?? 'application/octet-stream');
      } catch {
        return new Response(null, { status: 404 });
      }
    }
    return new Response(null, { status: 404 });
  });
}

/** The snapshot file of a live picture in the open bundle, if there is one. */
async function findSnapshot(id: string): Promise<string | null> {
  if (!deckDir) return null;
  const names = await readdir(join(deckDir, SNAPSHOTS_DIR)).catch(() => [] as string[]);
  const name = names.find((n) => n.slice(0, n.lastIndexOf('.')) === id && imageMime(n));
  return name ? `${SNAPSHOTS_DIR}/${name}` : null;
}

/** Keep the last good render in the bundle (SCOPE §6.9), replacing one of another type. */
async function writeSnapshot(id: string, u: LiveFileUpdate): Promise<void> {
  if (!deckDir) return;
  const rel = snapshotPath(id, u.mime === 'image/svg+xml' ? 'svg' : extensionOf(u.path));
  const abs = join(deckDir, rel);
  if (snapshotHashes.get(id) === undefined) {
    const existing = await readFile(abs).catch(() => null);
    if (existing) snapshotHashes.set(id, sha256(existing));
  }
  if (snapshotHashes.get(id) === u.hash) return;
  const old = await findSnapshot(id);
  await mkdir(join(deckDir, SNAPSHOTS_DIR), { recursive: true });
  await writeFileAtomic(abs, u.bytes);
  if (old && old !== rel) await rm(join(deckDir, old), { force: true });
  snapshotHashes.set(id, u.hash);
}

export interface PictureUpdate {
  id: string;
  url: string;
  hash: string;
  path: string;
  mtimeMs: number;
  size: { width: number; height: number } | null;
}

const watcher = new LiveFileWatcher(
  (u) => {
    latest.set(u.id, { hash: u.hash, mime: u.mime, bytes: u.bytes });
    void writeSnapshot(u.id, u)
      .catch((e: unknown) => console.error('snapshot', e))
      .finally(() => {
        const wc = owners.get(u.id);
        const update: PictureUpdate = {
          id: u.id,
          url: `${SCHEME}://live/${encodeURIComponent(u.id)}/${u.hash}`,
          hash: u.hash,
          path: u.path,
          mtimeMs: u.mtimeMs,
          size: imageSize(u.bytes, u.mime) ?? null,
        };
        if (wc && !wc.isDestroyed()) wc.send('picture:update', update);
      });
  },
  (s) => {
    const wc = owners.get(s.id);
    if (wc && !wc.isDestroyed()) wc.send('picture:status', s);
  },
);

/** A live source path (deck-relative or absolute) as an absolute path; null for a relative path in an unsaved deck. */
export function absoluteSource(path: string): string | null {
  if (isAbsolute(path)) return path;
  return deckDir ? resolveLiveSource(deckDir, path) : null;
}

/** Bundle-relative path for a new file in `dir` named like `name`, not clashing with others. */
async function freeName(dirRel: string, name: string, bytes: Uint8Array): Promise<string> {
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9_.-]+/g, '-') || 'picture';
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : '';
  for (let i = 0; ; i++) {
    const rel = `${dirRel}/${stem}${i ? `-${i}` : ''}${ext}`;
    const existing = await readFile(join(deckDir!, rel)).catch(() => null);
    if (!existing || sha256(existing) === sha256(bytes)) return rel;
  }
}

/** A picture file's bytes as shown: images as they are, a PDF as the SVG of page 1. */
async function pictureBytes(absPath: string, page = 1): Promise<{ bytes: Uint8Array; mime: string }> {
  const mime = pictureSourceMime(absPath);
  if (!mime) throw new Error(`${basename(absPath)} is not a picture (PNG, JPEG, SVG, GIF or PDF) or a video (MP4, WebM, MOV or OGV).`);
  // Pasted objects name their pictures by path, and the clipboard can come from anywhere (another
  // app, a web page): the read gate applies here too (v1 review, second round).
  if (!mayRead(resolve(absPath))) throw new Error(`${basename(absPath)}: ${OUTSIDE_MESSAGE}`);
  const bytes = new Uint8Array(await readFile(absPath));
  if (mime !== PDF_MIME) return { bytes, mime };
  const r = await pdfPageToSvg(bytes, page);
  if (!r.ok) throw new Error(`${basename(absPath)}: ${r.message}`);
  return { bytes: new TextEncoder().encode(r.svg), mime: 'image/svg+xml' };
}

export function registerPictureIpc(): void {
  /** Start showing a live picture: returns its snapshot URL, and follows the file unless frozen. */
  ipcMain.handle('picture:open', async (e, id: string, path: string, follow: boolean, page?: number) => {
    const snapshot = await findSnapshot(id);
    const st = snapshot && deckDir ? await stat(join(deckDir, snapshot)).catch(() => null) : null;
    const abs = absoluteSource(path);
    watcher.unwatch(id);
    if (follow && abs) {
      owners.set(id, e.sender);
      watcher.watch(id, abs, page ?? 1);
    }
    const live = latest.get(id);
    return {
      snapshotUrl: snapshot ? bundleUrl(snapshot, String(st?.mtimeMs ?? Date.now())) : null,
      // Bytes already in memory (e.g. after undoing a delete): show them at once.
      liveUrl: live ? `${SCHEME}://live/${encodeURIComponent(id)}/${live.hash}` : null,
      absPath: abs,
    };
  });
  ipcMain.handle('picture:close', (_e, id: string) => {
    owners.delete(id);
    watcher.unwatch(id);
  });
  ipcMain.handle('picture:refresh', (_e, id: string) => watcher.refresh(id));

  ipcMain.handle('picture:choose', async (e, title: string, video?: boolean) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const options = {
      title,
      properties: ['openFile' as const],
      filters: video
        ? [
            { name: 'Videos and animated GIFs', extensions: [...VIDEO_EXTENSIONS, 'gif'] },
            { name: 'Pictures, PDF figures and videos', extensions: [...PICTURE_EXTENSIONS, ...VIDEO_EXTENSIONS] },
          ]
        : [
            { name: 'Pictures, PDF figures and videos', extensions: [...PICTURE_EXTENSIONS, ...VIDEO_EXTENSIONS] },
            { name: 'Videos and animated GIFs', extensions: [...VIDEO_EXTENSIONS, 'gif'] },
          ],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const chosen = result.canceled ? null : (result.filePaths[0] ?? null);
    if (chosen) grantFile(chosen);
    return chosen;
  });

  /** Size and deck-relative path of a picture file. */
  ipcMain.handle('picture:inspect', async (_e, absPath: string) => {
    const { bytes, mime } = await pictureBytes(absPath);
    const rel = deckDir ? toPosix(relative(deckDir, absPath)) : absPath;
    return { size: imageSize(bytes, mime) ?? null, path: isAbsolute(rel) ? absPath : rel };
  });

  /** Copy a picture into the bundle's assets folder; returns its bundle-relative path. */
  ipcMain.handle('picture:import', async (_e, absPath: string) => {
    if (!deckDir) throw new Error('Save the deck first, so the picture can be stored with it.');
    const { bytes, mime } = await pictureBytes(absPath);
    // A PDF figure is stored as the SVG of its first page.
    const name = mime === 'image/svg+xml' && extensionOf(absPath) === 'pdf' ? `${basename(absPath).slice(0, -4)}.svg` : basename(absPath);
    const rel = await freeName(ASSETS_DIR, name, bytes);
    await mkdir(join(deckDir, ASSETS_DIR), { recursive: true });
    await writeFileAtomic(join(deckDir, rel), bytes);
    return rel;
  });

  /**
   * Paste: the clipboard's image (a screenshot, a copied picture) stored in the bundle's assets
   * folder. Returns its bundle-relative path and size, or null if the clipboard holds no image.
   */
  ipcMain.handle('picture:importClipboard', async () => {
    const bytes = await clipboardPng();
    if (!bytes) return null;
    if (!deckDir) throw new Error('Save the deck first, so the picture can be stored with it.');
    const rel = await freeName(ASSETS_DIR, `pasted-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.png`, bytes);
    await mkdir(join(deckDir, ASSETS_DIR), { recursive: true });
    await writeFileAtomic(join(deckDir, rel), bytes);
    return { src: rel, size: imageSize(bytes, 'image/png') ?? null };
  });

  /** A web image dropped on a slide: download it (decision 0018). The renderer converts and stores it. */
  ipcMain.handle('picture:fetch', (_e, url: string) => fetchWebImage(url));

  /** Store a dropped web image (PNG, JPEG, SVG or GIF bytes) in the bundle's assets folder. */
  ipcMain.handle('picture:importBytes', async (_e, name: string, data: Uint8Array) => {
    if (!deckDir) throw new Error('Save the deck first, so the picture can be stored with it.');
    const bytes = new Uint8Array(data);
    const mime = sniffImageMime(bytes);
    if (!mime) throw new Error('The downloaded file is not a PNG, JPEG, SVG or GIF image.');
    const rel = await freeName(ASSETS_DIR, basename(name), bytes);
    await mkdir(join(deckDir, ASSETS_DIR), { recursive: true });
    await writeFileAtomic(join(deckDir, rel), bytes);
    return { src: rel, size: imageSize(bytes, mime) ?? null };
  });

  /** Copy a live picture's current image into assets (convert to static); returns the path. */
  ipcMain.handle('picture:snapshotToAsset', async (_e, id: string) => {
    if (!deckDir) throw new Error('Save the deck first, so the picture can be stored with it.');
    const live = latest.get(id);
    const snapshot = await findSnapshot(id);
    const bytes = live?.bytes ?? (snapshot ? new Uint8Array(await readFile(join(deckDir, snapshot))) : null);
    if (!bytes) throw new Error('This picture has no image yet.');
    const ext = live ? (live.mime === 'image/svg+xml' ? 'svg' : live.mime === 'image/jpeg' ? 'jpg' : 'png') : extensionOf(snapshot!);
    const rel = await freeName(ASSETS_DIR, `${id}.${ext}`, bytes);
    await mkdir(join(deckDir, ASSETS_DIR), { recursive: true });
    await writeFileAtomic(join(deckDir, rel), bytes);
    return rel;
  });

  /** A deck-relative source path re-expressed relative to another deck folder (Save As). */
  // Save As: a path inside the deck stays (its media moves along); one that leaves the deck is
  // renamed from the new place, a .cdh's from where the file is (decision 0044).
  ipcMain.handle('picture:rebase', (_e, fromDir: string, toDir: string, path: string) => {
    if (isAbsolute(path)) return path;
    const abs = resolveLiveSource(fromDir, path);
    return isInside(fromDir, abs) ? path : deckRelativePath(toDir, abs);
  });
}

/** Save As: bring the pictures along. */
export async function copyBundleMedia(fromDir: string, toDir: string): Promise<void> {
  for (const sub of [ASSETS_DIR, SNAPSHOTS_DIR]) {
    const from = join(fromDir, sub);
    if (await stat(from).then(() => true, () => false)) await cp(from, join(toDir, sub), { recursive: true });
  }
}

/** What each live picture shows now (latest bytes, else its snapshot), for the PDF window. */
export async function liveUrls(ids: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const e = latest.get(id);
    if (e) out[id] = `${SCHEME}://live/${encodeURIComponent(id)}/${e.hash}`;
    else {
      const snapshot = await findSnapshot(id);
      if (snapshot) out[id] = bundleUrl(snapshot, String(Date.now()));
    }
  }
  return out;
}

/** The clipboard's image as PNG bytes, if it holds one. */
async function clipboardPng(): Promise<Uint8Array | null> {
  for (const item of await clipboard.read()) {
    if (!item.types.includes('image/png')) continue;
    const blob = await item.getType('image/png');
    if (blob instanceof Blob) return new Uint8Array(await blob.arrayBuffer());
  }
  return null;
}

/** The clipboard type that holds copied objects, as a web custom format (decision 0046). */
const OBJECTS_TYPE = `web ${CLIPBOARD_MIME}`;

/** Copied ComboDeck objects on the clipboard (`clipboardText` JSON), or '' without any. */
async function clipboardObjects(): Promise<string> {
  for (const item of await clipboard.read()) {
    if (!item.types.includes(OBJECTS_TYPE)) continue;
    const blob = await item.getType(OBJECTS_TYPE);
    if (blob instanceof Blob) return await blob.text();
  }
  return '';
}

/** A picture object to give other apps as an image when it is copied alone (decision 0046). */
export interface ClipboardPictureRef {
  id: string;
  src?: string;
  live?: string;
  crop?: { left: number; top: number; right: number; bottom: number };
}

/**
 * A copied picture's image as PNG: its PNG or JPEG file (for a live picture, what it shows now),
 * with its crop. Null for SVG and PDF pictures, which would need drawing (Copy as PNG does that),
 * and when the file cannot be read.
 */
async function clipboardPicturePng(ref: ClipboardPictureRef): Promise<Uint8Array | null> {
  let bytes: Uint8Array | null = null;
  let mime: string | undefined;
  const current = ref.live !== undefined ? latest.get(ref.id) : undefined;
  if (current) ({ bytes, mime } = current);
  else {
    const snapshot = ref.live !== undefined ? await findSnapshot(ref.id) : null;
    const abs = snapshot ? inBundle(snapshot) : ref.live !== undefined ? absoluteSource(ref.live) : ref.src && (isAbsolute(ref.src) ? ref.src : inBundle(ref.src));
    if (abs && mayRead(abs)) {
      bytes = await readFile(abs).catch(() => null);
      mime = imageMime(abs);
    }
  }
  if (!bytes || (mime !== 'image/png' && mime !== 'image/jpeg')) return null;
  let image = nativeImage.createFromBuffer(Buffer.from(bytes));
  if (image.isEmpty()) return null;
  const c = ref.crop;
  if (c && (c.left || c.top || c.right || c.bottom)) {
    const { width, height } = image.getSize();
    const x = Math.round(c.left * width);
    const y = Math.round(c.top * height);
    image = image.crop({ x, y, width: Math.max(1, Math.round((1 - c.right) * width) - x), height: Math.max(1, Math.round((1 - c.bottom) * height) - y) });
  }
  return new Uint8Array(image.toPNG());
}

/** What Copy puts on the clipboard: the objects for ComboDeck, and for other apps text, HTML or a picture. */
export interface ClipboardWrite {
  objects?: string;
  text?: string;
  html?: string;
  picture?: ClipboardPictureRef;
}

/** Put a PNG on the clipboard (Copy as PNG, decision 0041). */
export async function writeClipboardPng(png: Uint8Array): Promise<void> {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }) })]);
}

/** The clipboard: copied objects in ComboDeck's own format, text, HTML and pictures (decisions 0041, 0046). */
export function registerClipboardIpc(): void {
  ipcMain.handle('clipboard:readText', () => clipboard.readText());
  ipcMain.handle('clipboard:writeText', (_e, text: string) => clipboard.writeText(text));
  ipcMain.handle('clipboard:readObjects', () => clipboardObjects());
  // Every type in one write, so none replaces another.
  ipcMain.handle('clipboard:write', async (_e, data: ClipboardWrite) => {
    const item: Record<string, string | Blob> = {};
    if (data.objects) item[OBJECTS_TYPE] = new Blob([data.objects], { type: CLIPBOARD_MIME });
    if (data.text) item['text/plain'] = data.text;
    if (data.html) item['text/html'] = data.html;
    const png = data.picture ? await clipboardPicturePng(data.picture).catch(() => null) : null;
    if (png) item['image/png'] = new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' });
    await clipboard.write([new ClipboardItem(item)]);
  });
  ipcMain.handle('clipboard:hasImage', () => clipboard.has('image/png'));
}

/** The largest web image a drop downloads. */
const MAX_WEB_IMAGE = 25 * 1024 * 1024;
/** How long a web image download may take. */
const WEB_IMAGE_TIMEOUT_MS = 30_000;

/**
 * Download an image a user dropped from a web page (decision 0018): http and https only, no cookies
 * or credentials, at most 25 MiB and 30 s, and the server must say it is an image.
 */
export async function fetchWebImage(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only web (http or https) images can be downloaded.');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), WEB_IMAGE_TIMEOUT_MS);
  try {
    const res = await fetch(u, { signal: abort.signal, credentials: 'omit', redirect: 'follow' });
    if (!res.ok) throw new Error(`the server answered ${res.status} ${res.statusText}`.trim());
    const mime = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    if (!mime.startsWith('image/')) throw new Error(`the link is not an image (${mime || 'unknown type'})`);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_WEB_IMAGE) throw new Error('the image is larger than 25 MB');
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body?.getReader();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_WEB_IMAGE) {
        await reader.cancel();
        throw new Error('the image is larger than 25 MB');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c, at);
      at += c.length;
    }
    return { bytes, mime };
  } catch (e) {
    if (abort.signal.aborted) throw new Error('the download took longer than 30 s');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
