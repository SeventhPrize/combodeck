/// <reference types="node" />
/**
 * Node-only helpers (`@combodeck/core/node`): read and write deck bundles on disk.
 * Used by the app's main process and the CLI. Keep everything else in the DOM-free core.
 */
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';
import {
  DECK_FILE,
  JSON_LIMIT,
  SLIDES_DIR,
  diffBundle,
  parseBundle,
  serializeDeck,
  type BundleFiles,
  type BundleParseResult,
} from '../bundle.ts';
import { extensionOf, imageMime, isCompleteImage, PDF_MIME, pictureSourceMime, SNAPSHOTS_DIR, snapshotPath } from '../image.ts';
import { pdfPageToSvg } from './pdf.ts';
import { createRegistry } from '../builtins.ts';
import { MacrosSchema, type Macros } from '../schema.ts';
import { PROJECT_FILE, macrosFromPreamble, parseProject, type Project } from '../project.ts';
import { bibEntry, CITE_STYLES, deckCitations, isKnownCiteStyle, parseBib, type Bibliography } from '../bib.ts';
import { CSL_STYLE_NAMES } from '../csl.ts';
import { svgSize } from '../latex.ts';
import { valueRefs } from '../values.ts';
import { expandInputs, findFloat, floatDocument, paperParts } from '../texfloat.ts';
import { compileLatex, latexKey, svgTag, type LatexOptions } from './latex.ts';
import { walkObjects, type Deck, type LatexObject } from '../schema.ts';
import { DEFAULT_THEME, parseTheme, resolveTheme, type Theme } from '../theme.ts';

function isErrno(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
}

/** Read `deck.json` and every `slides/*.json` of a bundle. Missing files are simply absent. */
/** A deck's JSON file as text, refused when it is larger than `JSON_LIMIT`. */
async function readDeckJson(path: string): Promise<string> {
  const { size } = await stat(path);
  if (size > JSON_LIMIT) throw new Error(`${path} is larger than 64 MB, too large for a deck file`);
  return readFile(path, 'utf8');
}

export async function readBundleFiles(dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  try {
    files.set(DECK_FILE, await readDeckJson(join(dir, DECK_FILE)));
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
      files.set(`${SLIDES_DIR}/${name}`, await readDeckJson(join(dir, SLIDES_DIR, name)));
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
  try {
    // Flushed to the disk before the rename, so a power cut leaves the old file or the new one.
    const handle = await open(tmp, 'w');
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(tmp, path);
      return;
    } catch (e) {
      const busy = isErrno(e, 'EPERM') || isErrno(e, 'EACCES') || isErrno(e, 'EBUSY');
      if (!busy) {
        await rm(tmp, { force: true }).catch(() => undefined);
        throw e;
      }
      // Windows refuses to replace a file another program (a virus scanner, a sync client) holds
      // open for a moment: try again, then fall back to a plain write.
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        continue;
      }
      await rm(tmp, { force: true }).catch(() => undefined);
      await writeFile(path, data);
      return;
    }
  }
}

/** The files a deck bundle holds (decision 0002): `deck.json` and `slides/<id>.json`. */
const BUNDLE_FILE = /^(deck\.json|slides\/[A-Za-z0-9][A-Za-z0-9_-]*\.json)$/;

/** Apply a bundle diff: write files (slides before `deck.json`), then remove files. */
export async function applyBundleChanges(
  dir: string,
  write: readonly (readonly [string, string])[],
  remove: readonly string[],
): Promise<void> {
  // Only the bundle's own files (v1 review): a name from elsewhere can never reach outside the deck.
  for (const path of [...write.map(([p]) => p), ...remove]) if (!BUNDLE_FILE.test(path)) throw new Error(`${path} is not a file of a deck bundle`);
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
  status: 'updated' | 'unchanged' | 'frozen' | 'missing' | 'unsupported' | 'incomplete' | 'failed';
  /** Bundle-relative snapshot file, when there is one. */
  snapshot?: string;
  /** Why a PDF page could not be converted, when `failed`. */
  error?: string;
}

/** Bundle-relative snapshot of `id`, whatever its extension, or undefined. */
export async function findSnapshot(dir: string, id: string): Promise<string | undefined> {
  const names = await readdir(join(dir, SNAPSHOTS_DIR)).catch(() => [] as string[]);
  const name = names.find((n) => n.slice(0, n.lastIndexOf('.')) === id && imageMime(n));
  return name ? `${SNAPSHOTS_DIR}/${name}` : undefined;
}

/**
 * Delete snapshots nothing in `deck` uses (decision 0018): `snapshots/<id>.<png|jpg|svg>` of objects
 * that no longer exist, and, when `mathKeys` is given, `snapshots/math-<key>.svg` of full-LaTeX
 * equations whose key is not in it. `theme.json` and `project.json` stay. Returns the bundle paths
 * removed. Run it only where undo cannot bring an object back (opening or closing a deck).
 */
export async function pruneSnapshots(dir: string, deck: Pick<Deck, 'slides'> & Partial<Pick<Deck, 'symbols' | 'layouts'>>, mathKeys?: ReadonlySet<string>): Promise<string[]> {
  const names = await readdir(join(dir, SNAPSHOTS_DIR)).catch(() => [] as string[]);
  // Objects in symbols and layouts (decision 0045) keep their snapshots too.
  const holders = [...deck.slides, ...(deck.symbols ?? []), ...(deck.layouts ?? [])];
  const ids = new Set(holders.flatMap((s) => [...walkObjects(s.objects)].map((o) => o.id)));
  const removed: string[] = [];
  for (const name of names) {
    const m = /^(.+)\.(png|jpe?g|svg)$/i.exec(name);
    if (!m) continue;
    const stem = m[1]!;
    // An object's own snapshot wins, even if its id happens to start with `math-`.
    const orphan = ids.has(stem) ? false : stem.startsWith('math-') ? mathKeys !== undefined && !mathKeys.has(stem.slice(5)) : true;
    if (!orphan) continue;
    await rm(join(dir, SNAPSHOTS_DIR, name), { force: true });
    removed.push(`${SNAPSHOTS_DIR}/${name}`);
  }
  return removed;
}

// --- files a deck names, outside it (v1 security review: Trusted Folders) ----------------------

/**
 * Which files outside the open deck this process may read. The app sets it from Trusted Folders:
 * a deck from someone else must not copy the user's files into itself. Unset (the CLI, tests), every
 * file may be read.
 */
let readGate: ((abs: string) => boolean) | null = null;

/** Set (or clear) the read gate. */
export function setReadGate(gate: ((abs: string) => boolean) | null): void {
  readGate = gate;
}

/** A file the read gate refused: outside the deck and every trusted folder. */
export class OutsideFileError extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`${path} is outside the deck and its trusted folders`);
    this.name = 'OutsideFileError';
    this.path = path;
  }
}

/** Whether the read gate allows reading `abs`. */
export function mayRead(abs: string): boolean {
  // Windows device and long-path forms (\\?\, \\.\) never name a deck's file: refused even
  // without a gate, as they get around ordinary path checks.
  if (/^[\\/][\\/][?.][\\/]/.test(abs)) return false;
  return !readGate || readGate(resolve(abs));
}

/** Read a file a deck names (a live source, its project, its theme), if the read gate allows it. */
export async function readSource(path: string): Promise<Buffer>;
export async function readSource(path: string, encoding: BufferEncoding): Promise<string>;
export async function readSource(path: string, encoding?: BufferEncoding): Promise<Buffer | string> {
  if (!mayRead(path)) throw new OutsideFileError(path);
  return encoding ? readFile(path, encoding) : readFile(path);
}

/**
 * Where a deck lives (decision 0044). A single-file deck (`.cdh`) is edited in a working folder
 * elsewhere (the app's data folder, or a temp folder for the CLI); its *home* is the bundle folder it
 * would be if it were unpacked beside the file: `papers/talk.cdh` has the home
 * `papers/talk.combodeck`. Paths inside the deck (slides, snapshots, assets) are read from the
 * working folder; paths that leave it (`../theme.json`, `../figures/plot.png`, `project.toml`
 * above the deck) are resolved from the home, so a `.cdh` finds the files beside it just as a
 * folder deck does. A folder deck is its own home.
 */
const homes = new Map<string, string>();
const homeKey = (dir: string) => (process.platform === 'win32' ? resolve(dir).toLowerCase() : resolve(dir));

/** Record that the working folder `dir` edits the deck whose home is `home` (null forgets it). */
export function setDeckHome(dir: string, home: string | null): void {
  if (home === null) homes.delete(homeKey(dir));
  else homes.set(homeKey(dir), resolve(home));
}

/** The deck's home folder: where paths that leave the deck are resolved from (see `setDeckHome`). */
export function deckHome(dir: string): string {
  return homes.get(homeKey(dir)) ?? resolve(dir);
}

/** Whether `abs` is inside the folder `dir` (or is it). */
export function isInside(dir: string, abs: string): boolean {
  const root = resolve(dir);
  const full = resolve(abs);
  const a = process.platform === 'win32' ? full.toLowerCase() : full;
  const r = process.platform === 'win32' ? root.toLowerCase() : root;
  return a === r || a.startsWith(r.endsWith(sep) ? r : r + sep);
}

/**
 * Absolute path of a live source (or any file the deck names): relative paths are relative to the
 * bundle folder. A path inside the deck is read from its working folder; one that leaves it, from
 * the deck's home (decision 0044).
 */
export function resolveLiveSource(dir: string, path: string): string {
  if (isAbsolute(path)) return path;
  const inside = resolve(dir, path);
  return isInside(dir, inside) ? inside : resolve(deckHome(dir), path);
}

/**
 * How the deck should name the file `abs`: relative to the bundle folder (forward slashes) when
 * it can be, else absolute. Files inside the deck are named from its working folder, others from
 * its home (decision 0044).
 */
export function deckRelativePath(dir: string, abs: string): string {
  const base = isInside(dir, abs) ? resolve(dir) : deckHome(dir);
  const rel = relative(base, abs);
  return rel === '' || isAbsolute(rel) ? abs : rel.split(sep).join('/');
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
      const mime = pictureSourceMime(o.live.path);
      if (!mime) {
        reports.push({ ...base, status: 'unsupported' });
        continue;
      }
      let bytes: Uint8Array;
      try {
        bytes = await readSource(resolveLiveSource(dir, o.live.path));
      } catch {
        reports.push({ ...base, status: 'missing' });
        continue;
      }
      if (!isCompleteImage(bytes, mime)) {
        reports.push({ ...base, status: 'incomplete' });
        continue;
      }
      // A PDF figure's snapshot is the SVG of its page.
      let ext = extensionOf(o.live.path);
      if (mime === PDF_MIME) {
        const r = await pdfPageToSvg(bytes, o.live.page ?? 1);
        if (!r.ok) {
          reports.push({ ...base, status: 'failed', error: r.message });
          continue;
        }
        bytes = new TextEncoder().encode(r.svg);
        ext = 'svg';
      }
      const rel = snapshotPath(o.id, ext);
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
        text = await readSource(resolveLiveSource(dir, o.live.path), 'utf8');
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

export interface MergeReport {
  /** The template slide. */
  slide: string;
  path: string;
  status: 'updated' | 'unchanged' | 'missing' | 'invalid';
  /** Slides the merge added and removed. */
  added?: string[];
  removed?: string[];
  error?: string;
}

/**
 * Re-read every data merge's file and update the merged slides (`slide.merge`), as the app does
 * while it is open (decision 0024). A missing or broken file leaves the merged slides as they are.
 */
export async function refreshMerges(dir: string, deck: Deck): Promise<{ deck: Deck; reports: MergeReport[] }> {
  const registry = createRegistry();
  const reports: MergeReport[] = [];
  let current = deck;
  for (const slide of deck.slides) {
    if (!slide.merge) continue;
    const base = { slide: slide.id, path: slide.merge.source };
    let text: string;
    try {
      text = await readSource(resolveLiveSource(dir, slide.merge.source), 'utf8');
    } catch {
      reports.push({ ...base, status: 'missing' });
      continue;
    }
    try {
      const r = registry.run<{ added: string[]; removed: string[] }>(current, 'slide.merge', { id: slide.id, text });
      reports.push({ ...base, status: r.deck === current ? 'unchanged' : 'updated', ...(r.result.added.length ? { added: r.result.added } : {}), ...(r.result.removed.length ? { removed: r.result.removed } : {}) });
      current = r.deck;
    } catch (e) {
      reports.push({ ...base, status: 'invalid', error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { deck: current, reports };
}

export interface ValuesReport {
  path: string;
  status: 'updated' | 'unchanged' | 'missing' | 'invalid';
  /** Pointers the file does not have (their last values stay). */
  absent?: string[];
  error?: string;
}

/**
 * Re-read the data files that live values come from (`deck.setValues`, decision 0025), as the app
 * does while it is open. A missing or broken file keeps the last values.
 */
export async function refreshValues(dir: string, deck: Deck): Promise<{ deck: Deck; reports: ValuesReport[] }> {
  const registry = createRegistry();
  const reports: ValuesReport[] = [];
  let current = deck;
  const sources = [...valueRefs(deck).keys()];
  for (const source of sources) {
    let text: string;
    try {
      text = await readSource(resolveLiveSource(dir, source), 'utf8');
    } catch {
      reports.push({ path: source, status: 'missing' });
      continue;
    }
    try {
      const r = registry.run<{ missing: string[] }>(current, 'deck.setValues', { source, text });
      reports.push({ path: source, status: r.deck === current ? 'unchanged' : 'updated', ...(r.result.missing.length ? { absent: r.result.missing } : {}) });
      current = r.deck;
    } catch (e) {
      reports.push({ path: source, status: 'invalid', error: e instanceof Error ? e.message : String(e) });
    }
  }
  // Values of files nothing uses any more.
  if (sources.length === 0 && current.values) {
    const { values: _unused, ...rest } = current;
    current = rest;
  }
  return { deck: current, reports };
}

// --- project TeX environment (decision 0014) ---------------------------------------------------

/** Bundle-relative copy of what the deck uses from its project, so it renders the same without it. */
export const PROJECT_SNAPSHOT = `${SNAPSHOTS_DIR}/project.json`;

export interface LoadedProject {
  /** `none`: no project. `missing`/`invalid`: using the bundle's copy (macros, cited references), if any. */
  status: 'none' | 'ok' | 'missing' | 'invalid';
  /** Absolute path of `project.toml`, when there is one (or the deck names one). */
  path?: string;
  project?: Project;
  /** Macros read from the preamble. */
  macros: Macros;
  /** The preamble files' text, in order (for LaTeX boxes). */
  preamble: string;
  /** The bibliography, parsed (from the bundle's copy when the project is missing: cited entries only). */
  references: Bibliography;
  /**
   * Citation style (decision 0021): a style name (`author-year-footer`, `numeric`, `apa`,
   * `vancouver`, `harvard1`), or the XML of the `.csl` file the project names.
   */
  citeStyle: string;
  /** Absolute paths to follow for changes: the project file, its preamble and bib files (and the paper's). */
  files: string[];
  /**
   * The paper (`tex_root`, decision 0025): its text with `\input`s expanded, and its `.aux`, for
   * live LaTeX floats. Absent without `tex_root`, or when it cannot be read.
   */
  paper?: { root: string; text: string; aux?: string };
  /** Preamble or bib files that could not be read, and definitions MathJax cannot use. */
  warnings: string[];
  error?: string;
}

/** The deck's `project.toml`: the one it names, else the nearest beside the bundle or up to three folders above. */
export function findProjectFile(dir: string, deck: { project?: string | undefined }): string | undefined {
  if (deck.project) return resolveLiveSource(dir, deck.project);
  let folder = dirname(deckHome(dir));
  for (let k = 0; k < 4; k++) {
    const candidate = join(folder, PROJECT_FILE);
    if (existsSync(candidate)) return candidate;
    const up = dirname(folder);
    if (up === folder) break;
    folder = up;
  }
  return undefined;
}

/** `snapshots/project.json`: what the deck uses from its project. */
interface ProjectSnapshot {
  macros: Macros;
  citeStyle?: string;
  /** The bibliography entries the deck cites. */
  references: Bibliography;
}

async function readProjectSnapshot(dir: string | null): Promise<ProjectSnapshot | undefined> {
  if (!dir) return undefined;
  const text = await readFile(join(dir, PROJECT_SNAPSHOT), 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  try {
    const raw = JSON.parse(text) as { macros?: unknown; citeStyle?: unknown; references?: unknown };
    const macros = MacrosSchema.safeParse(raw.macros ?? {});
    const references = raw.references && typeof raw.references === 'object' ? (raw.references as Bibliography) : {};
    return { macros: macros.success ? macros.data : {}, references, ...(typeof raw.citeStyle === 'string' ? { citeStyle: raw.citeStyle } : {}) };
  } catch {
    return undefined;
  }
}

async function writeProjectSnapshot(dir: string, snap: ProjectSnapshot): Promise<void> {
  const text = `${JSON.stringify(snap, null, 2)}\n`;
  const file = join(dir, PROJECT_SNAPSHOT);
  if ((await readFile(file, 'utf8').catch(() => undefined)) !== text) await writeFileAtomic(file, text);
}

const pick = (bib: Bibliography, keys: readonly string[]): Bibliography => Object.fromEntries(keys.flatMap((k) => ((e) => (e ? [[k, e] as const] : []))(bibEntry(bib, k))));

/**
 * Keep the bibliography entries `keys` (the deck's citations) in the bundle's copy, so the deck
 * shows its citations without the `.bib`. Only for a project that loaded (`ok`).
 */
export async function saveCitedReferences(dir: string, loaded: LoadedProject, keys: readonly string[]): Promise<void> {
  if (loaded.status !== 'ok') return;
  await writeProjectSnapshot(dir, { macros: loaded.macros, citeStyle: loaded.citeStyle, references: pick(loaded.references, keys) });
}

/**
 * Load the project environment of the deck in `dir` (null: a deck not yet saved, which can only use
 * a project it names by absolute path). Keeps `snapshots/project.json` current when `dir` is given;
 * given the whole deck, its cited references are kept there too.
 */
export async function loadProject(dir: string | null, deck: { project?: string | undefined; slides?: Deck['slides'] }): Promise<LoadedProject> {
  const path = dir ? findProjectFile(dir, deck) : deck.project && isAbsolute(deck.project) ? deck.project : undefined;
  // `files` are watched and their folders searched by TeX: only files the read gate allows (v1 review).
  const empty = { macros: {}, preamble: '', references: {}, citeStyle: 'author-year-footer', files: path && mayRead(path) ? [path] : [], warnings: [] };
  const fallback = async (status: 'none' | 'missing' | 'invalid', error?: string): Promise<LoadedProject> => {
    const snap = await readProjectSnapshot(dir);
    const s = status === 'none' && snap ? 'missing' : status;
    return {
      ...empty,
      status: s,
      ...(path ? { path } : {}),
      ...(snap ? { macros: snap.macros, references: snap.references, ...(snap.citeStyle ? { citeStyle: snap.citeStyle } : {}) } : {}),
      ...(error ? { error } : {}),
    };
  };
  if (!path) return fallback('none');
  const text = await readSource(path, 'utf8').catch(() => undefined);
  if (text === undefined) return fallback('missing');
  const parsed = parseProject(text);
  if (!parsed.ok) return fallback('invalid', parsed.error);
  const base = dirname(path);
  const abs = (p: string) => (isAbsolute(p) ? p : resolve(base, p));
  const warnings: string[] = [];
  const read = async (files: string[]) => {
    const parts: string[] = [];
    for (const f of files) {
      const t = await readSource(abs(f), 'utf8').catch(() => undefined);
      if (t === undefined) warnings.push(`${f}: not found`);
      else parts.push(t);
    }
    return parts.join('\n');
  };
  const preamble = await read(parsed.project.preamble);
  const references = parseBib(await read(parsed.project.bib));
  const { macros, skipped } = macrosFromPreamble(preamble);
  for (const s of skipped) warnings.push(`not usable in equations: ${s}`);
  let citeStyle = parsed.project.cite_style;
  const files = [path, ...parsed.project.preamble.map(abs), ...parsed.project.bib.map(abs)];
  if (/\.csl$/i.test(citeStyle)) {
    const xml = await readSource(abs(citeStyle), 'utf8').catch(() => undefined);
    files.push(abs(citeStyle));
    if (xml === undefined || !/<style[\s>]/.test(xml)) {
      warnings.push(`cite_style "${citeStyle}": ${xml === undefined ? 'not found' : 'not a CSL style'}; using author-year-footer`);
      citeStyle = 'author-year-footer';
    } else citeStyle = xml;
  } else if (!isKnownCiteStyle(citeStyle)) {
    warnings.push(`cite_style "${citeStyle}" is not built in (${[...CITE_STYLES, ...CSL_STYLE_NAMES].join(', ')}) nor a .csl file; using author-year-footer`);
  }
  let paper: LoadedProject['paper'];
  if (parsed.project.tex_root) {
    const root = abs(parsed.project.tex_root);
    const rootText = await readSource(root, 'utf8').catch(() => undefined);
    if (rootText === undefined) warnings.push(`tex_root ${parsed.project.tex_root}: not found`);
    else {
      const paperDir = dirname(root);
      const read = async (name: string) => {
        const file = resolve(paperDir, /\.[a-z]+$/i.test(name) ? name : `${name}.tex`);
        const t = await readSource(file, 'utf8').catch(() => undefined);
        if (t !== undefined) files.push(file);
        return t;
      };
      const text = await expandInputs(rootText, read);
      const auxFile = root.replace(/\.tex$/i, '') + '.aux';
      const aux = await readSource(auxFile, 'utf8').catch(() => undefined);
      files.push(root, auxFile);
      paper = { root, text, ...(aux !== undefined ? { aux } : {}) };
    }
  }
  if (dir) {
    const old = await readProjectSnapshot(dir);
    const kept = deck.slides ? pick(references, deckCitations({ slides: deck.slides })) : (old?.references ?? {});
    await writeProjectSnapshot(dir, { macros, citeStyle, references: kept });
  }
  return {
    status: 'ok',
    path,
    project: parsed.project,
    macros,
    preamble,
    references,
    citeStyle,
    // A refused file must not put its folder on TeX's search path (TEXINPUTS), where a box could
    // \input any file in it, nor be watched (a network path would be opened).
    files: files.filter((f) => mayRead(f)),
    warnings,
    ...(paper ? { paper } : {}),
  };
}

/**
 * Compile options for a live LaTeX float (decision 0025): the float found in the paper, in a
 * document with the paper's class and preamble, compiled where the paper's files are. Or why not.
 */
export function floatLatexOptions(o: LatexObject, project: LoadedProject, base: LatexOptions): { ok: true; opts: LatexOptions; source: string } | { ok: false; message: string } {
  const float = o.float;
  if (!float) return { ok: false, message: 'not a float' };
  const paper = project.paper;
  if (!paper) {
    const root = project.status === 'ok' ? project.project?.tex_root : undefined;
    return { ok: false, message: root ? `The paper ${root} could not be read.` : 'The project names no paper: set tex_root in project.toml.' };
  }
  const parts = paperParts(paper.text);
  if (!parts) return { ok: false, message: `${basename(paper.root)} has no \\begin{document}.` };
  const found = findFloat(parts.body, float);
  if (!found) return { ok: false, message: float.label !== undefined ? `${basename(paper.root)} has no \\label{${float.label}}.` : `${basename(paper.root)} has no region "${float.region ?? ''}" (% combodeck:begin ${float.region ?? ''} … % combodeck:end).` };
  const document = floatDocument({ preamble: parts.preamble, source: found.source, env: found.env, float, aux: paper.aux, boxWidth: o.width / o.scale });
  return { ok: true, source: found.source, opts: { ...base, source: found.source, boxPreamble: undefined, document, searchDirs: [dirname(paper.root), ...(base.searchDirs ?? [])] } };
}

export interface LatexReport {
  id: string;
  slide: string;
  status: 'compiled' | 'unchanged' | 'error';
  /** The error, with its line in the box's source when known. */
  error?: string;
}

/**
 * Compile every LaTeX box whose snapshot (`snapshots/<id>.svg`) is not for its current source and
 * project, keep the render as the snapshot, and size the box to it (`latex.fitRender`). A box that
 * fails keeps its last good snapshot. Returns the new deck; the caller saves it.
 */
export async function renderLatexBoxes(dir: string, deck: Deck, project: LoadedProject): Promise<{ deck: Deck; reports: LatexReport[] }> {
  const registry = createRegistry();
  const reports: LatexReport[] = [];
  let current = deck;
  const searchDirs = [...new Set(project.files.slice(1).map((f) => dirname(f)))];
  const p = project.status === 'ok' ? project.project : undefined;
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'latex') continue;
      let opts: LatexOptions = { source: o.source, boxPreamble: o.preamble, preamble: project.preamble, ...(p ? { engine: p.engine } : {}), searchDirs };
      if (o.float) {
        // A live float (decision 0025): its source comes from the paper; the deck keeps the last one read.
        const f = floatLatexOptions(o, project, opts);
        if (!f.ok) {
          reports.push({ id: o.id, slide: slide.id, status: 'error', error: f.message });
          continue;
        }
        opts = f.opts;
        if (f.source !== o.source) current = registry.run(current, 'latex.setSource', { slide: slide.id, id: o.id, source: f.source }).deck;
      }
      const file = join(dir, SNAPSHOTS_DIR, `${o.id}.svg`);
      const snapshot = await readFile(file, 'utf8').catch(() => undefined);
      const { hash } = latexKey(opts);
      let svg: string;
      let status: LatexReport['status'];
      if (snapshot !== undefined && svgTag(snapshot) === hash) {
        svg = snapshot;
        status = 'unchanged';
      } else {
        const r = await compileLatex(opts);
        if (!r.ok) {
          reports.push({ id: o.id, slide: slide.id, status: 'error', error: `${r.error.message}${r.error.line !== undefined ? ` (line ${r.error.line})` : ''}` });
          continue;
        }
        await mkdir(join(dir, SNAPSHOTS_DIR), { recursive: true });
        await writeFileAtomic(file, r.svg);
        svg = r.svg;
        status = 'compiled';
      }
      const size = svgSize(svg);
      if (size) current = registry.run(current, 'latex.fitRender', { slide: slide.id, id: o.id, ...size }).deck;
      reports.push({ id: o.id, slide: slide.id, status });
    }
  }
  return { deck: current, reports };
}

/** Bundle-relative copy of the deck's theme file, so the deck opens the same without it. */
export const THEME_SNAPSHOT = `${SNAPSHOTS_DIR}/theme.json`;

export interface LoadedTheme {
  theme: Theme;
  /**
   * `default`: the deck names no theme. `embedded`: the theme is in `deck.json`. `missing`/`invalid`:
   * showing the last good copy (or the built-in theme).
   */
  status: 'default' | 'embedded' | 'ok' | 'missing' | 'invalid';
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
  if (typeof deck.theme === 'object') return { theme: resolveTheme(deck.theme), status: 'embedded' };
  const path = resolveLiveSource(dir, deck.theme);
  const fallback = async (): Promise<Theme> => {
    const copy = await readFile(join(dir, THEME_SNAPSHOT), 'utf8').catch(() => undefined);
    const parsed = copy === undefined ? undefined : parseTheme(copy);
    return parsed?.ok ? parsed.theme : DEFAULT_THEME;
  };
  let text: string;
  try {
    text = await readSource(path, 'utf8');
  } catch {
    return { theme: await fallback(), status: 'missing', path };
  }
  const parsed = parseTheme(text);
  if (!parsed.ok) return { theme: await fallback(), status: 'invalid', path, error: parsed.error };
  const snapshot = join(dir, THEME_SNAPSHOT);
  if ((await readFile(snapshot, 'utf8').catch(() => undefined)) !== text) await writeFileAtomic(snapshot, text);
  return { theme: parsed.theme, status: 'ok', path };
}
export * from './latex.ts';
export * from './pdf.ts';
export * from './instances.ts';
export * from './portable.ts';
