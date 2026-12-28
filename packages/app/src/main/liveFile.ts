// Watches files behind live objects (SCOPE §6.9). Debounces change events, refuses files that
// are still being written (truncated PNG/JPEG/SVG), retries, and only emits complete files.
import { IMAGE_MIME, isCompleteImage as isComplete, PDF_MIME } from '@combodeck/core';
import { mayRead, pdfPageToSvg } from '@combodeck/core/node';
import { watch, type FSWatcher } from 'chokidar';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';

export interface LiveFileUpdate {
  id: string;
  path: string;
  mime: string;
  bytes: Uint8Array;
  hash: string;
  mtimeMs: number;
  /** PNG tEXt chunks (used by tests and provenance). */
  text: Record<string, string>;
}

export type LiveFileStatus = { id: string; path: string; state: 'missing' | 'unreadable' | 'unsupported'; message?: string };

const MIME: Record<string, string> = {
  ...Object.fromEntries(Object.entries(IMAGE_MIME).map(([ext, mime]) => [`.${ext}`, mime])),
  '.pdf': PDF_MIME,
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

/** A text file is taken as complete once it ends with a newline (writers finish their last line), or after the retries. */
function complete(bytes: Uint8Array, mime: string, lastTry: boolean): boolean {
  if (mime === 'application/json') {
    // A JSON file is complete once it parses (writers do not always end it with a newline).
    if (lastTry) return true;
    try {
      JSON.parse(new TextDecoder().decode(bytes));
      return true;
    } catch {
      return false;
    }
  }
  if (mime.startsWith('text/')) return lastTry || bytes.length === 0 || bytes[bytes.length - 1] === 0x0a;
  // Some recorders write videos without an index: once the file stops changing, take it.
  if (mime.startsWith('video/')) return lastTry || isComplete(bytes, mime);
  return isComplete(bytes, mime);
}

const DEBOUNCE_MS = 250;
const RETRY_MS = 150;
const MAX_RETRIES = 20;

/** Read PNG tEXt chunks (keyword → value). */
export function pngText(bytes: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8;
  while (p + 12 <= bytes.length) {
    const len = view.getUint32(p);
    const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (type === 'tEXt') {
      const data = bytes.subarray(p + 8, p + 8 + len);
      const sep = data.indexOf(0);
      if (sep > 0) out[new TextDecoder('latin1').decode(data.subarray(0, sep))] = new TextDecoder('latin1').decode(data.subarray(sep + 1));
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return out;
}

interface Entry {
  path: string;
  mime: string;
  /** PDF figures: the page shown. */
  page: number;
  timer: NodeJS.Timeout | null;
  retries: number;
  lastHash: string | null;
  /** The file is being watched: only once the read gate allows it, since watching opens the path. */
  watched: boolean;
}

/** What a file outside the deck and its trusted folders reports (decision 0051). */
export const OUTSIDE_MESSAGE = 'The file is outside the deck and its trusted folders, so ComboDeck did not read it.';

export class LiveFileWatcher {
  /** Every watcher, so a change of the trusted folders can read their files again. */
  private static readonly all = new Set<LiveFileWatcher>();
  /** Read every followed file again (the trusted folders changed). */
  static rereadAll(): void {
    for (const w of LiveFileWatcher.all) for (const id of w.entries.keys()) w.refresh(id);
  }

  private readonly entries = new Map<string, Entry>();
  private readonly watcher: FSWatcher;
  /** Incomplete reads that were retried (for diagnostics). */
  retriedReads = 0;

  private readonly onUpdate: (u: LiveFileUpdate) => void;
  private readonly onStatus: (s: LiveFileStatus) => void;

  constructor(onUpdate: (u: LiveFileUpdate) => void, onStatus: (s: LiveFileStatus) => void) {
    this.onUpdate = onUpdate;
    this.onStatus = onStatus;
    this.watcher = watch([], { ignoreInitial: true });
    LiveFileWatcher.all.add(this);
    const handle = (path: string) => {
      for (const [id, e] of this.entries) if (samePath(e.path, path)) this.schedule(id, DEBOUNCE_MS);
    };
    this.watcher.on('add', handle).on('change', handle);
    this.watcher.on('unlink', (path) => {
      for (const [id, e] of this.entries) if (samePath(e.path, path)) this.onStatus({ id, path: e.path, state: 'missing' });
    });
  }

  watch(id: string, path: string, page = 1): void {
    this.unwatch(id);
    const mime = MIME[extname(path).toLowerCase()];
    if (!mime) {
      this.onStatus({ id, path, state: 'unsupported' });
      return;
    }
    this.entries.set(id, { path, mime, page, timer: null, retries: 0, lastHash: null, watched: false });
    this.schedule(id, 0);
  }

  unwatch(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.timer) clearTimeout(e.timer);
    this.entries.delete(id);
    if (![...this.entries.values()].some((o) => samePath(o.path, e.path))) this.watcher.unwatch(e.path);
  }

  /** Force a re-read now (manual refresh button, API call). */
  refresh(id: string): void {
    const e = this.entries.get(id);
    if (e) e.lastHash = null;
    this.schedule(id, 0);
  }

  close(): Promise<void> {
    LiveFileWatcher.all.delete(this);
    for (const e of this.entries.values()) if (e.timer) clearTimeout(e.timer);
    this.entries.clear();
    return this.watcher.close();
  }

  private schedule(id: string, delay: number): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (e.timer) clearTimeout(e.timer);
    if (delay === DEBOUNCE_MS) e.retries = 0;
    e.timer = setTimeout(() => void this.read(id), delay);
  }

  private async read(id: string): Promise<void> {
    const e = this.entries.get(id);
    if (!e) return;
    e.timer = null;
    // Checked before the file is touched at all: watching or reading a network path (\\server\share)
    // would send the user's Windows sign-in to that server (v1 review, second round).
    if (!mayRead(e.path)) {
      this.onStatus({ id, path: e.path, state: 'unreadable', message: OUTSIDE_MESSAGE });
      return;
    }
    if (!e.watched) {
      e.watched = true;
      this.watcher.add(e.path);
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(e.path));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') this.onStatus({ id, path: e.path, state: 'missing' });
      else if (e.retries++ < MAX_RETRIES) this.schedule(id, RETRY_MS);
      else this.onStatus({ id, path: e.path, state: 'unreadable' });
      return;
    }
    if (!complete(bytes, e.mime, e.retries >= MAX_RETRIES)) {
      this.retriedReads++;
      if (e.retries++ < MAX_RETRIES) this.schedule(id, RETRY_MS);
      else this.onStatus({ id, path: e.path, state: 'unreadable' });
      return;
    }
    let hash = createHash('sha256').update(bytes).digest('hex');
    if (hash === e.lastHash) return;
    e.lastHash = hash;
    let mime = e.mime;
    if (mime === PDF_MIME) {
      // A PDF figure shows one page as SVG.
      const r = await pdfPageToSvg(bytes, e.page);
      if (this.entries.get(id) !== e) return;
      if (!r.ok) {
        this.onStatus({ id, path: e.path, state: 'unreadable', message: r.message });
        return;
      }
      bytes = new TextEncoder().encode(r.svg);
      mime = 'image/svg+xml';
      hash = createHash('sha256').update(bytes).digest('hex');
    }
    const mtimeMs = await stat(e.path).then(
      (st) => st.mtimeMs,
      () => Date.now(),
    );
    this.onUpdate({
      id,
      path: e.path,
      mime,
      bytes,
      hash,
      mtimeMs,
      text: mime === 'image/png' ? pngText(bytes) : {},
    });
  }
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  return process.platform === 'win32' ? norm(a) === norm(b) : a === b;
}
