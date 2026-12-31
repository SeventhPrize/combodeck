/**
 * The open deck bundle on disk: read, write and watch it (SCOPE §6.11 hot reload).
 *
 * The renderer owns the document and decides what to write; this side only touches files. It
 * remembers the exact text it last read or wrote for every file, so its own writes never echo
 * back as external changes, and it reports which files someone else changed.
 */
import { DECK_FILE, SLIDES_DIR } from '@combodeck/core';
import { applyBundleChanges, readBundleFiles } from '@combodeck/core/node';
import { watch, type FSWatcher } from 'chokidar';
import { join, relative, sep } from 'node:path';

export type FileList = [path: string, text: string][];

export interface ExternalChange {
  dir: string;
  /** Every bundle file now on disk. */
  files: FileList;
  /** Bundle-relative paths that changed (or were removed) since the last read or write. */
  changed: string[];
}

const DEBOUNCE_MS = 150;

function bundlePath(dir: string, absolute: string): string | undefined {
  const rel = relative(dir, absolute).split(sep).join('/');
  if (rel === DECK_FILE) return rel;
  if (/^slides\/[^/]+\.json$/.test(rel)) return rel;
  return undefined;
}

export class OpenBundle {
  readonly dir: string;
  #known = new Map<string, string>();
  #watcher: FSWatcher | undefined;
  #timer: NodeJS.Timeout | undefined;
  #writing = 0;
  #onExternal: (change: ExternalChange) => void;
  #onError: (message: string) => void;

  constructor(dir: string, onExternal: (change: ExternalChange) => void, onError: (message: string) => void) {
    this.dir = dir;
    this.#onExternal = onExternal;
    this.#onError = onError;
  }

  /** Read every file and start watching. */
  async open(): Promise<FileList> {
    const files = await readBundleFiles(this.dir);
    this.#known = new Map(files);
    this.#watcher = watch([join(this.dir, DECK_FILE), join(this.dir, SLIDES_DIR)], {
      ignoreInitial: true,
      depth: 1,
      ignored: (p: string) => p.endsWith('.tmp'),
    });
    const poke = (p: string) => {
      if (bundlePath(this.dir, p) !== undefined) this.#schedule();
    };
    this.#watcher.on('add', poke).on('change', poke).on('unlink', poke);
    // The slides folder may not exist yet; when it appears, its files arrive as `add` events.
    this.#watcher.on('addDir', () => this.#schedule());
    this.#watcher.on('error', (e) => this.#onError(`watching ${this.dir}: ${String(e)}`));
    // Edits made right after opening must not be missed: wait until the watcher is live.
    await new Promise<void>((resolve) => this.#watcher!.once('ready', () => resolve()));
    // Anything that changed while the watcher started is picked up by one check.
    this.#schedule();
    return [...files];
  }

  /** Write and remove files on behalf of the renderer. */
  async write(write: FileList, remove: string[]): Promise<void> {
    this.#writing++;
    try {
      // Record first: a watcher event that fires mid-write must already see these as ours.
      for (const [path, text] of write) this.#known.set(path, text);
      for (const path of remove) this.#known.delete(path);
      await applyBundleChanges(this.dir, write, remove);
    } finally {
      this.#writing--;
    }
  }

  async close(): Promise<void> {
    clearTimeout(this.#timer);
    await this.#watcher?.close();
    this.#watcher = undefined;
  }

  #schedule(): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#check(), DEBOUNCE_MS);
  }

  async #check(): Promise<void> {
    if (this.#writing > 0) {
      this.#schedule();
      return;
    }
    let files: Map<string, string>;
    try {
      files = await readBundleFiles(this.dir);
    } catch (e) {
      this.#onError(`reading ${this.dir}: ${String(e)}`);
      return;
    }
    const changed = new Set<string>();
    for (const [path, text] of files) if (this.#known.get(path) !== text) changed.add(path);
    for (const path of this.#known.keys()) if (!files.has(path)) changed.add(path);
    if (changed.size === 0) return;
    this.#known = files;
    this.#onExternal({ dir: this.dir, files: [...files], changed: [...changed].sort() });
  }
}
