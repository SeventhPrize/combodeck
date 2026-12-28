/**
 * File snapshots and the History store (decision 0050 §8), in `.combodeck-history/<deck name>/`
 * beside the deck:
 *
 * - `blobs/<sha256>[.gz]`: file contents, stored once per distinct content, gzipped when that
 *   saves space. Before an AI assistant's turn ComboDeck copies the files in the deck's folder here;
 *   afterwards the files that differ make the change card's file list, and Revert writes the old
 *   content back.
 * - `records/<sha256>.json.gz`: change sets that were kept or reverted (small: an edited slide
 *   stores only the objects that changed), and `index.jsonl`, one line per closed change, appended.
 *
 * Kept cheap: a walk reads only files whose size or modified time changed since the last walk; a
 * snapshot copies at most 64 MB of new content; and after each change the store drops what nothing
 * needs any more, then the oldest records until it is under 100 MB.
 *
 * The walk is bounded so a deck in a large folder (a home folder) stays quick: files over 1 MB,
 * hidden folders, `node_modules`, the deck itself and other `.cdh` files are left out, and it stops
 * after a few thousand files.
 */
import { ipcMain, shell } from 'electron';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip as gunzipCb, gzip as gzipCb } from 'node:zlib';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';

export const HISTORY_DIR = '.combodeck-history';
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FILES = 4000;
const MAX_DEPTH = 8;
const SKIP_DIRS = new Set(['node_modules', '__pycache__']);
/** New content one snapshot may copy; files past it are still compared, but cannot be put back. */
const SNAPSHOT_BUDGET = 64 * 1024 * 1024;
/** The store's size limit: past it, the oldest records are dropped. */
export const HISTORY_CAP = 100 * 1024 * 1024;
const gzip = promisify(gzipCb);
const gunzip = promisify(gunzipCb);

/** The open deck as main knows it (never taken from the renderer). */
export interface DeckPaths {
  /** The bundle folder (for a `.cdh`, its working copy). */
  dir: string;
  /** The `.cdh` file, when the deck is one. */
  file: string | null;
}

export interface HistoryFile {
  path: string;
  before: string | null;
  after: string | null;
}

export interface HistoryEntry {
  /** The change set's record, as it was in the deck. */
  change: unknown;
  how: HistoryHow;
  closed: string;
}

/** How a change left the deck: kept or reverted from its card, or applied directly with no card. */
export type HistoryHow = 'kept' | 'reverted' | 'applied';

/** The folder the AI assistant works in: the one holding the deck (decision 0050 §5). */
export function aiFolder(deck: DeckPaths): string {
  return dirname(deck.file ?? deck.dir);
}

/** Each deck's store folder, worked out once. */
const stores = new Map<string, string>();

/**
 * The deck's store: named after the deck with its extension (v1 review), so `talk.cdh` and a
 * `talk.combodeck` folder beside it keep separate histories. A store made before, named without the
 * extension, is used while no store of the new name exists.
 */
function store(deck: DeckPaths): string {
  const path = deck.file ?? deck.dir;
  let found = stores.get(path);
  if (found) return found;
  const safe = (n: string) => n.replace(/[\\/:*?"<>|]/g, '_');
  const full = basename(path) || 'deck';
  const named = join(aiFolder(deck), HISTORY_DIR, safe(full));
  const legacy = join(aiFolder(deck), HISTORY_DIR, safe(full.replace(/\.(cdh|combodeck)$/i, '') || 'deck'));
  found = !existsSync(named) && legacy !== named && existsSync(join(legacy, 'index.jsonl')) ? legacy : named;
  stores.set(path, found);
  return found;
}

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** Files seen by earlier walks: full path → size, modified time and hash. */
const seen = new Map<string, { size: number; mtime: number; hash: string }>();

/** Every file under the deck's folder that a snapshot keeps: relative path (with /) → content hash. */
async function walk(deck: DeckPaths, keep?: (hash: string, full: string, bytes: Buffer | null) => Promise<void>): Promise<Map<string, string>> {
  const root = aiFolder(deck);
  const skip = new Set([resolve(deck.dir), resolve(join(root, HISTORY_DIR))]);
  const out = new Map<string, string>();
  const visit = async (dir: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || out.size >= MAX_FILES) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.size >= MAX_FILES) return;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || SKIP_DIRS.has(e.name) || skip.has(resolve(full)) || e.name.endsWith('.combodeck')) continue;
        await visit(full, depth + 1);
      } else if (e.isFile()) {
        if (/\.cdh$/i.test(e.name) || e.name.startsWith('.~')) continue;
        try {
          const info = await stat(full);
          if (info.size > MAX_FILE_BYTES) continue;
          // A file with the same size and modified time as last time is not read again.
          const known = seen.get(full);
          let hash: string;
          let bytes: Buffer | null = null;
          if (known && known.size === info.size && known.mtime === info.mtimeMs) hash = known.hash;
          else {
            bytes = await readFile(full);
            hash = sha(bytes);
            seen.set(full, { size: info.size, mtime: info.mtimeMs, hash });
          }
          await keep?.(hash, full, bytes);
          out.set(relative(root, full).split(sep).join('/'), hash);
        } catch {
          // Unreadable (locked, removed meanwhile): not in the snapshot.
        }
      }
    }
  };
  await visit(root, 0);
  return out;
}

/** Blobs known to be in each store, so a saved file is not looked up again. */
const stored = new Map<string, Set<string>>();

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  );
}

/** Save a file's content under its hash (gzipped when that saves space); false if over `budget`. */
async function saveBlob(deck: DeckPaths, hash: string, full: string, bytes: Buffer | null, budget: { left: number }): Promise<void> {
  const dir = join(store(deck), 'blobs');
  let known = stored.get(dir);
  if (!known) stored.set(dir, (known = new Set()));
  if (known.has(hash)) return;
  if ((await exists(join(dir, hash))) || (await exists(join(dir, `${hash}.gz`)))) {
    known.add(hash);
    return;
  }
  const content = bytes ?? (await readFile(full));
  if (sha(content) !== hash || content.length > budget.left) return; // changed meanwhile, or over budget
  budget.left -= content.length;
  const packed = await gzip(content);
  await mkdir(dir, { recursive: true });
  if (packed.length < content.length * 0.9) await writeFile(join(dir, `${hash}.gz`), packed);
  else await writeFile(join(dir, hash), content);
  known.add(hash);
}

/** A content hash as the store writes them; anything else (a path, say) is refused. */
const HASH = /^[0-9a-f]{64}$/;

/** A stored file's content, or null if it is not in the history. */
async function readBlob(deck: DeckPaths, hash: string): Promise<Buffer | null> {
  if (!HASH.test(hash)) return null;
  const dir = join(store(deck), 'blobs');
  try {
    return await gunzip(await readFile(join(dir, `${hash}.gz`)));
  } catch {
    return readFile(join(dir, hash)).catch(() => null);
  }
}

/** Snapshots taken in this session: id → files. */
const snapshots = new Map<string, Map<string, string>>();
/** Each store's latest view of the folder: its blobs stay, so the next snapshot copies only what changed. */
const latest = new Map<string, Map<string, string>>();
let nextSnapshot = 1;

/** Copy the folder's files into the history; the snapshot's id. */
export async function takeSnapshot(deck: DeckPaths): Promise<string> {
  const budget = { left: SNAPSHOT_BUDGET };
  const files = await walk(deck, (hash, full, bytes) => saveBlob(deck, hash, full, bytes, budget));
  const id = `snapshot-${nextSnapshot++}`;
  snapshots.set(id, files);
  latest.set(store(deck), files);
  return id;
}

/** The files that differ from snapshot `id` now (their new content is stored too). */
export async function changedSince(deck: DeckPaths, id: string): Promise<HistoryFile[]> {
  const before = snapshots.get(id);
  if (!before) return [];
  // The new versions are stored too (a blob already there is skipped), for Compare and a later Revert.
  const budget = { left: SNAPSHOT_BUDGET };
  const now = await walk(deck, (hash, full, bytes) => saveBlob(deck, hash, full, bytes, budget));
  latest.set(store(deck), now);
  const out: HistoryFile[] = [];
  for (const [path, hash] of now) if (before.get(path) !== hash) out.push({ path, before: before.get(path) ?? null, after: hash });
  for (const [path, hash] of before) if (!now.has(path)) out.push({ path, before: hash, after: null });
  snapshots.delete(id);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** The deck folder's file at `path` (relative, with /), refusing paths that leave it. */
function inFolder(deck: DeckPaths, path: string): string {
  const root = aiFolder(deck);
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep)) throw new Error(`${path} is outside the deck's folder`);
  // Only the files a snapshot can hold: never inside a hidden folder (.git, .vscode, .claude) or
  // the others the walk skips, so a change card from someone else's deck cannot write there.
  const folders = relative(root, full).split(sep).slice(0, -1);
  if (folders.some((f) => f.startsWith('.') || SKIP_DIRS.has(f) || f.endsWith('.combodeck'))) throw new Error(`${path} is in a folder History does not keep`);
  return full;
}

/** Files "Open the file" opens in their app: documents and pictures. Anything else (a program, a script, a shortcut) is shown in its folder instead. */
const OPENABLE = new Set(['.txt', '.md', '.csv', '.tsv', '.json', '.yaml', '.yml', '.toml', '.tex', '.bib', '.log', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.pdf']);

/**
 * Put files back as they were before a change. A file edited again since is left alone and
 * listed in the result, as are files whose old content is no longer in the history.
 */
export async function restoreFiles(deck: DeckPaths, files: HistoryFile[]): Promise<string[]> {
  const failed: string[] = [];
  for (const f of files) {
    try {
      const full = inFolder(deck, f.path);
      let now: string | null = null;
      try {
        now = sha(await readFile(full));
      } catch {
        now = null;
      }
      if (now !== f.after) {
        failed.push(`${f.path} (edited again since)`);
        continue;
      }
      // A file the change created goes to the trash, not away for good: the change card may come
      // from someone else's deck, naming a file of the user's by its hash (v1 review, second round).
      if (f.before === null) await shell.trashItem(full);
      else {
        const bytes = await readBlob(deck, f.before);
        if (!bytes) throw new Error('not in the history');
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, bytes);
      }
    } catch {
      failed.push(f.path);
    }
  }
  return failed;
}

/** A line of `index.jsonl`: a closed change's record (by hash) and the file contents it needs. */
interface IndexLine {
  record: string;
  how: HistoryHow;
  closed: string;
  blobs: string[];
}

async function readLines(deck: DeckPaths): Promise<IndexLine[]> {
  let text: string;
  try {
    text = await readFile(join(store(deck), 'index.jsonl'), 'utf8');
  } catch {
    return [];
  }
  const out: IndexLine[] = [];
  for (const line of text.split('\n')) {
    try {
      if (line.trim()) out.push(JSON.parse(line) as IndexLine);
    } catch {
      // A line cut short (a crash while writing): skipped.
    }
  }
  return out;
}

async function readIndex(deck: DeckPaths): Promise<HistoryEntry[]> {
  const out: HistoryEntry[] = [];
  for (const line of await readLines(deck)) {
    try {
      const change = JSON.parse((await gunzip(await readFile(join(store(deck), 'records', `${line.record}.json.gz`)))).toString('utf8')) as unknown;
      out.push({ change, how: line.how, closed: line.closed });
    } catch {
      // A record no longer there: left out.
    }
  }
  return out;
}

/** The file contents a change set needs to be compared or reverted. */
function blobsOf(change: unknown): string[] {
  const files = (change as { files?: HistoryFile[] } | null)?.files ?? [];
  return files.flatMap((f) => [f.before, f.after].filter((h): h is string => typeof h === 'string'));
}

/** Keep a closed change set's record in the history: gzipped, once per content, one line appended. */
export async function archive(deck: DeckPaths, change: unknown, how: HistoryHow): Promise<void> {
  const json = JSON.stringify(change);
  const record = sha(Buffer.from(json));
  const dir = join(store(deck), 'records');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${record}.json.gz`);
  if (!(await exists(file))) await writeFile(file, await gzip(json));
  const line: IndexLine = { record, how, closed: new Date().toISOString(), blobs: blobsOf(change) };
  await appendFile(join(store(deck), 'index.jsonl'), `${JSON.stringify(line)}\n`);
}

/**
 * Drop what nothing needs: blobs not used by a record, a change card still in the deck (`keep`), a
 * snapshot in progress or the folder's latest view; records no line names. Then, while the store is
 * over its limit, drop the oldest line and look again.
 */
export async function collect(deck: DeckPaths, keep: readonly string[]): Promise<void> {
  const root = store(deck);
  if (!(await exists(root))) return;
  let lines = await readLines(deck);
  let trimmed = false;
  for (;;) {
    const blobs = new Set(keep);
    for (const l of lines) for (const h of l.blobs ?? []) blobs.add(h);
    for (const snap of snapshots.values()) for (const h of snap.values()) blobs.add(h);
    for (const h of latest.get(root)?.values() ?? []) blobs.add(h);
    const records = new Set(lines.map((l) => l.record));
    const known = stored.get(join(root, 'blobs'));
    for (const name of await readdir(join(root, 'blobs')).catch(() => [] as string[])) {
      const h = name.replace(/\.gz$/, '');
      if (blobs.has(h)) continue;
      await rm(join(root, 'blobs', name), { force: true });
      known?.delete(h);
    }
    for (const name of await readdir(join(root, 'records')).catch(() => [] as string[])) {
      if (!records.has(name.replace(/\.json\.gz$/, ''))) await rm(join(root, 'records', name), { force: true });
    }
    if (lines.length === 0 || (await folderBytes(root)) <= HISTORY_CAP) break;
    lines = lines.slice(1);
    trimmed = true;
  }
  if (trimmed) await writeFile(join(root, 'index.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
}

async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) total += await folderBytes(full);
    else if (e.isFile()) total += (await stat(full).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

/** A version of a file for Compare: text, a picture, or neither. */
export type FileVersion = { kind: 'text'; text: string } | { kind: 'image'; url: string } | { kind: 'none' } | { kind: 'other' };

function versionOf(path: string, bytes: Buffer | null): FileVersion {
  if (!bytes) return { kind: 'none' };
  const type = IMAGE_TYPES[extname(path).toLowerCase()];
  if (type) return { kind: 'image', url: `data:${type};base64,${bytes.toString('base64')}` };
  if (bytes.includes(0)) return { kind: 'other' };
  return { kind: 'text', text: bytes.toString('utf8') };
}

export function registerHistoryIpc(paths: () => DeckPaths | null): void {
  const deck = (): DeckPaths => {
    const p = paths();
    if (!p) throw new Error('No deck is open.');
    return p;
  };
  ipcMain.handle('history:snapshot', () => takeSnapshot(deck()));
  ipcMain.handle('history:changedSince', (_e, id: string) => changedSince(deck(), id));
  ipcMain.handle('history:restore', (_e, files: HistoryFile[]) => restoreFiles(deck(), files));
  ipcMain.handle('history:archive', (_e, change: unknown, how: HistoryHow) => archive(deck(), change, how === 'reverted' || how === 'applied' ? how : 'kept'));
  ipcMain.handle('history:collect', (_e, keep: string[]) => collect(deck(), Array.isArray(keep) ? keep.filter((h) => typeof h === 'string') : []));
  ipcMain.handle('history:list', async () => ({ entries: await readIndex(deck()), bytes: await folderBytes(store(deck())), cap: HISTORY_CAP, folder: store(deck()) }));
  ipcMain.handle('history:clear', async () => {
    const root = store(deck());
    await rm(root, { recursive: true, force: true });
    stored.delete(join(root, 'blobs'));
    latest.delete(root);
  });
  /** A file's content: a stored version (`hash`), or the file as it is now (`hash` null). */
  ipcMain.handle('history:read', async (_e, path: string, hash: string | null | undefined): Promise<FileVersion> => {
    const d = deck();
    try {
      if (hash === undefined) return versionOf(path, await readFile(inFolder(d, path)));
      if (hash === null) return { kind: 'none' };
      return versionOf(path, await readBlob(d, hash));
    } catch {
      return { kind: 'none' };
    }
  });
  ipcMain.handle('history:openFile', async (_e, path: string) => {
    const full = inFolder(deck(), path);
    if (!OPENABLE.has(extname(full).toLowerCase())) {
      shell.showItemInFolder(full);
      return true;
    }
    const err = await shell.openPath(full);
    return err === '';
  });
  ipcMain.handle('history:folder', () => {
    const p = paths();
    return p ? aiFolder(p) : null;
  });
}
