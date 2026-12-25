// Watches files behind live objects (SCOPE §6.9). Debounces change events, refuses files that
// are still being written (truncated PNG/JPEG/SVG), retries, and only emits complete files.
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

export type LiveFileStatus = { id: string; path: string; state: 'missing' | 'unreadable' | 'unsupported' };

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const DEBOUNCE_MS = 250;
const RETRY_MS = 150;
const MAX_RETRIES = 20;

/** Is this a complete file of its type? Cheap structural checks, no decoding. */
export function isComplete(bytes: Uint8Array, mime: string): boolean {
  const n = bytes.length;
  if (mime === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (n < 20 || sig.some((b, i) => bytes[i] !== b)) return false;
    // Last chunk must be IEND: length 0, type "IEND", CRC.
    return bytes[n - 8] === 0x49 && bytes[n - 7] === 0x45 && bytes[n - 6] === 0x4e && bytes[n - 5] === 0x44;
  }
  if (mime === 'image/jpeg') {
    return n > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[n - 2] === 0xff && bytes[n - 1] === 0xd9;
  }
  if (mime === 'image/svg+xml') {
    const text = new TextDecoder().decode(bytes).trimEnd();
    return text.includes('<svg') && text.endsWith('</svg>');
  }
  return false;
}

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
  timer: NodeJS.Timeout | null;
  retries: number;
  lastHash: string | null;
}

export class LiveFileWatcher {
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
    const handle = (path: string) => {
      for (const [id, e] of this.entries) if (samePath(e.path, path)) this.schedule(id, DEBOUNCE_MS);
    };
    this.watcher.on('add', handle).on('change', handle);
    this.watcher.on('unlink', (path) => {
      for (const [id, e] of this.entries) if (samePath(e.path, path)) this.onStatus({ id, path: e.path, state: 'missing' });
    });
  }

  watch(id: string, path: string): void {
    this.unwatch(id);
    const mime = MIME[extname(path).toLowerCase()];
    if (!mime) {
      this.onStatus({ id, path, state: 'unsupported' });
      return;
    }
    this.entries.set(id, { path, mime, timer: null, retries: 0, lastHash: null });
    this.watcher.add(path);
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
    if (!isComplete(bytes, e.mime)) {
      this.retriedReads++;
      if (e.retries++ < MAX_RETRIES) this.schedule(id, RETRY_MS);
      else this.onStatus({ id, path: e.path, state: 'unreadable' });
      return;
    }
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (hash === e.lastHash) return;
    e.lastHash = hash;
    const mtimeMs = await stat(e.path).then(
      (st) => st.mtimeMs,
      () => Date.now(),
    );
    this.onUpdate({
      id,
      path: e.path,
      mime: e.mime,
      bytes,
      hash,
      mtimeMs,
      text: e.mime === 'image/png' ? pngText(bytes) : {},
    });
  }
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  return process.platform === 'win32' ? norm(a) === norm(b) : a === b;
}
