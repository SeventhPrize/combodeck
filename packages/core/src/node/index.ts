/// <reference types="node" />
/**
 * Node-only helpers (`@combodeck/core/node`): read and write deck bundles on disk.
 * Used by the app's main process and the CLI. Keep everything else in the DOM-free core.
 */
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  DECK_FILE,
  SLIDES_DIR,
  diffBundle,
  parseBundle,
  serializeDeck,
  type BundleFiles,
  type BundleParseResult,
} from '../bundle.ts';
import { extensionOf, imageMime, isCompleteImage, SNAPSHOTS_DIR, snapshotPath } from '../image.ts';
import { createRegistry } from '../builtins.ts';
import { walkObjects, type Deck } from '../schema.ts';
import { DEFAULT_THEME, parseTheme, type Theme } from '../theme.ts';

function isErrno(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
}

/** Read `deck.json` and every `slides/*.json` of a bundle. Missing files are simply absent. */
export async function readBundleFiles(dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  try {
    files.set(DECK_FILE, await readFile(join(dir, DECK_FILE), 'utf8'));
  } catch (e) {
    if (!isErrno(e, 'ENOENT')) throw e;
  }
  let names: string[] = [];
  try {
    names = await readdir(join(dir, SLIDES_DIR));
  } catch (e) {
    if (!isErrno(e, 'ENOENT')) throw e;
  }
  for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
    try {
      files.set(`${SLIDES_DIR}/${name}`, await readFile(join(dir, SLIDES_DIR, name), 'utf8'));
    } catch (e) {
      if (!isErrno(e, 'ENOENT')) throw e; // deleted between readdir and read
    }
  }
  return files;
}

/** Write a file via a temporary sibling and rename, so readers never see half a file. */
export async function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, data);
  try {
    await rename(tmp, path);
  } catch (e) {
    // Windows refuses to replace a file another program holds open; fall back to a plain write.
    await rm(tmp, { force: true });
    if (!isErrno(e, 'EPERM') && !isErrno(e, 'EACCES') && !isErrno(e, 'EBUSY')) throw e;
    await writeFile(path, data);
  }
}

/** Apply a bundle diff: write files (slides before `deck.json`), then remove files. */
export async function applyBundleChanges(
  dir: string,
  write: readonly (readonly [string, string])[],
  remove: readonly string[],
): Promise<void> {
  for (const [path, text] of write) await writeFileAtomic(join(dir, path), text);
  for (const path of remove) await rm(join(dir, path), { force: true });
}

export async function loadBundle(dir: string): Promise<BundleParseResult & { files: Map<string, string> }> {
  const files = await readBundleFiles(dir);
  return { ...parseBundle(files), files };
}

/**
 * Save `deck` into `dir`. With `previous` (the canonical files last written or read), only changed
 * files are written and slides deleted since then are removed; without it every file is written.
 * Returns the canonical files now on disk.
 */
export async function saveBundle(dir: string, deck: Deck, previous?: BundleFiles): Promise<Map<string, string>> {
  const next = serializeDeck(deck);
  const { write, remove } = diffBundle(previous ?? new Map(), next);
  await applyBundleChanges(dir, write, remove);
  return next;
}

export interface SnapshotReport {
  id: string;
  slide: string;
  /** The source as written in the deck. */
  path: string;
  status: 'updated' | 'unchanged' | 'frozen' | 'missing' | 'unsupported' | 'incomplete';
  /** Bundle-relative snapshot file, when there is one. */
  snapshot?: string;
}

/** Bundle-relative snapshot of `id`, whatever its extension, or undefined. */
export async function findSnapshot(dir: string, id: string): Promise<string | undefined> {
  const names = await readdir(join(dir, SNAPSHOTS_DIR)).catch(() => [] as string[]);
  const name = names.find((n) => n.slice(0, n.lastIndexOf('.')) === id && imageMime(n));
  return name ? `${SNAPSHOTS_DIR}/${name}` : undefined;
}

/** Absolute path of a live source: relative paths are relative to the bundle folder. */
export function resolveLiveSource(dir: string, path: string): string {
  return isAbsolute(path) ? path : resolve(dir, path);
}

/**
 * Copy every live picture's source into its snapshot (`snapshots/<id>.<ext>`), as the app does
 * while it is open. Frozen pictures, and sources that are missing or half-written, keep their
 * snapshot. Only changed snapshots are written.
 */
export async function refreshSnapshots(dir: string, deck: Deck): Promise<SnapshotReport[]> {
  const reports: SnapshotReport[] = [];
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'image' || !o.live) continue;
      const old = await findSnapshot(dir, o.id);
      const base = { id: o.id, slide: slide.id, path: o.live.path, ...(old ? { snapshot: old } : {}) };
      if (o.live.frozen) {
        reports.push({ ...base, status: 'frozen' });
        continue;
      }
      const mime = imageMime(o.live.path);
      if (!mime) {
        reports.push({ ...base, status: 'unsupported' });
        continue;
      }
      let bytes: Uint8Array;
      try {
        bytes = await readFile(resolveLiveSource(dir, o.live.path));
      } catch {
        reports.push({ ...base, status: 'missing' });
        continue;
      }
      if (!isCompleteImage(bytes, mime)) {
        reports.push({ ...base, status: 'incomplete' });
        continue;
      }
      const rel = snapshotPath(o.id, extensionOf(o.live.path));
      const existing = old === rel ? await readFile(join(dir, rel)).catch(() => undefined) : undefined;
      if (existing && Buffer.compare(existing, bytes) === 0) {
        reports.push({ ...base, status: 'unchanged' });
        continue;
      }
      await writeFileAtomic(join(dir, rel), bytes);
      if (old && old !== rel) await rm(join(dir, old), { force: true });
      reports.push({ ...base, snapshot: rel, status: 'updated' });
    }
  }
  return reports;
}

export interface TableReport {
  id: string;
  slide: string;
  path: string;
  status: 'updated' | 'unchanged' | 'frozen' | 'missing' | 'invalid';
  /** Why the file could not be used, when `invalid`. */
  error?: string;
}

/**
 * Rebuild every live table from its file (CSV/TSV) with `table.refresh`, as the app does while it is
 * open (decision 0013). The table's rows are its snapshot, so a frozen table, or one whose file is
 * missing or unreadable, keeps them. Returns the new deck; the caller saves it.
 */
export async function refreshLiveTables(dir: string, deck: Deck): Promise<{ deck: Deck; reports: TableReport[] }> {
  const registry = createRegistry();
  const reports: TableReport[] = [];
  let current = deck;
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'table' || !o.live) continue;
      const base = { id: o.id, slide: slide.id, path: o.live.path };
      if (o.live.frozen) {
        reports.push({ ...base, status: 'frozen' });
        continue;
      }
      let text: string;
      try {
        text = await readFile(resolveLiveSource(dir, o.live.path), 'utf8');
      } catch {
        reports.push({ ...base, status: 'missing' });
        continue;
      }
      try {
        const r = registry.run(current, 'table.refresh', { slide: slide.id, id: o.id, text });
        reports.push({ ...base, status: r.deck === current ? 'unchanged' : 'updated' });
        current = r.deck;
      } catch (e) {
        reports.push({ ...base, status: 'invalid', error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return { deck: current, reports };
}

/** Bundle-relative copy of the deck's theme file, so the deck opens the same without it. */
export const THEME_SNAPSHOT = `${SNAPSHOTS_DIR}/theme.json`;

export interface LoadedTheme {
  theme: Theme;
  /** `default`: the deck names no theme. `missing`/`invalid`: showing the last good copy (or the built-in theme). */
  status: 'default' | 'ok' | 'missing' | 'invalid';
  /** Absolute path of the theme file, when the deck names one. */
  path?: string;
  /** What is wrong with the file, when `invalid`. */
  error?: string;
}

/**
 * The deck's theme (decision 0011): read its file and keep a copy in the bundle
 * (`snapshots/theme.json`); when the file is missing or invalid, use that copy.
 */
export async function loadTheme(dir: string, deck: Pick<Deck, 'theme'>): Promise<LoadedTheme> {
  if (!deck.theme) return { theme: DEFAULT_THEME, status: 'default' };
  const path = resolveLiveSource(dir, deck.theme);
  const fallback = async (): Promise<Theme> => {
    const copy = await readFile(join(dir, THEME_SNAPSHOT), 'utf8').catch(() => undefined);
    const parsed = copy === undefined ? undefined : parseTheme(copy);
    return parsed?.ok ? parsed.theme : DEFAULT_THEME;
  };
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return { theme: await fallback(), status: 'missing', path };
  }
  const parsed = parseTheme(text);
  if (!parsed.ok) return { theme: await fallback(), status: 'invalid', path, error: parsed.error };
  const snapshot = join(dir, THEME_SNAPSHOT);
  if ((await readFile(snapshot, 'utf8').catch(() => undefined)) !== text) await writeFileAtomic(snapshot, text);
  return { theme: parsed.theme, status: 'ok', path };
}
