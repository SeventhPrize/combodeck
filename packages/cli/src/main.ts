/**
 * The `combodeck` command (PLAN M6). Every change goes through core's named commands; this file
 * only does argument parsing and file I/O.
 */
import {
  BUNDLE_EXTENSION,
  PAPER_SIZES,
  CROP_MARKS,
  SheetSchema,
  parseLength,
  parsePaper,
  sheetLayout,
  type Sheet,
  CommandError,
  commandDocs,
  createDeck,
  createRegistry,
  DEFAULT_THEME,
  deckColors,
  defaultPictureBox,
  isThemeColor,
  parseTheme,
  themeFileText,
  themeToMplstyle,
  formatBundleErrors,
  imageMime,
  mediaKind,
  pictureSourceMime,
  lintDeck,
  outlineDeck,
  type LintFinding,
  imageSize,
  inheritableIds,
  parseScript,
  publishedSchemas,
  runScript,
  slideIdFromPath,
  walkObjects,
  deckCitations,
  type Deck,
  type ScriptResult,
  type ScriptStep,
  type Theme,
} from '@combodeck/core';
import {
  findSnapshot,
  loadBundle,
  loadProject,
  loadTheme,
  refreshLiveTables,
  refreshMerges,
  refreshValues,
  liveScripts,
  runLiveScript,
  type ValuesReport,
  type MergeReport,
  renderLatexBoxes,
  pruneSnapshots,
  refreshSnapshots,
  resolveLiveSource,
  saveBundle,
  writeFileAtomic,
  packBundle,
  unpackBundle,
  isPortablePath,
  PORTABLE_EXTENSION,
  deckHome,
  setDeckHome,
  type SnapshotReport,
  type TableReport,
  type LatexReport,
} from '@combodeck/core/node';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';
import { RenderError, runRender } from './render.ts';

export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Standard input, for `apply <deck> -`. */
  stdin(): Promise<string>;
}

const processIo: Io = {
  out: (t) => process.stdout.write(t.endsWith('\n') ? t : `${t}\n`),
  err: (t) => process.stderr.write(t.endsWith('\n') ? t : `${t}\n`),
  stdin: async () => {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  },
};

export const USAGE = `combodeck — ComboDeck from the command line

Usage:
  combodeck new <deck.cdh | deck.combodeck> [--title T]
                                                   create an empty deck (a file, or a folder)
  combodeck check <deck> [--json] [--fix]          validate the bundle and its pictures;
                                                   --fix removes snapshots of deleted objects
  combodeck apply <deck> <script.json | -> [--dry-run] [--human]
                                                   apply a JSON list of commands
  combodeck refresh <deck> [--json] [--run-scripts]
                                                   update live pictures, tables, values and merges from
                                                   their files; --run-scripts runs live scripts first
  combodeck export <deck> [-o out.pdf] [--slides a,b] [--handout] [--notes] [--no-refresh] [--run-scripts]
                                                   export a PDF (one page per visible slide;
                                                   --handout: last build step of each;
                                                   --notes: speaker notes under each slide)
      [--sheet a4|letter|210x297mm] [--landscape] [--margin 12mm[,15mm]] [--gap 0[,4mm]] [--columns 3] [--rows 3] [--bleed 3mm] [--marks edges|corners|full|none] [--mark-color #000000]
                                                   print the slides N-up on paper at their exact
                                                   size, with bleed and crop marks (cards, badges)
      --cut svg|dxf [-o dir] [--hairline] [--no-fills]
                                                   vector files <slide id>.svg|.dxf in mm: text
                                                   as outlines, one layer per colour; --hairline:
                                                   0.01 mm lines; --no-fills: SVG without fills
  combodeck render <deck> --png [-o dir] [--dpi 192] [--slides a,b] [--no-refresh] [--run-scripts]
                                                   render visible slides to <slide id>.png
  combodeck pack <deck.combodeck> [out.cdh]        a deck folder as one deck file
  combodeck unpack <deck.cdh> [deck.combodeck]     a deck file as a deck folder (for Git and scripts)
  combodeck outline <deck> [--slide id]            print the deck's outline as JSON (or one slide)
  combodeck commands [--json]                      list commands and their arguments
  combodeck schema [--write <dir>]                 print or write the JSON Schemas
  combodeck theme <deck | theme.json> [--json] [--mplstyle out.mplstyle]
                                                   show a theme; write a matplotlib style from it
  combodeck theme --init <theme.json>              write a starter theme file to edit
  combodeck mcp [deck]                             serve the deck to an agent over MCP (stdio);
                                                   a .cdh through the app that has it open;
                                                   without a deck, the one open in the app

A <deck> is a .cdh file or a .combodeck folder; a command that changes a .cdh rewrites it.
A script is [{ "command": "slide.add", "args": { "id": "intro" } }, …]; it applies all or
nothing. See docs/format.md. Exit codes: 0 ok, 1 failed, 2 usage or invalid deck.`;

class UsageError extends Error {
  override name = 'UsageError';
}

type Values = Record<string, string | boolean | undefined>;

function parse(argv: string[], options: ParseArgsOptionsConfig): { values: Values; positionals: string[] } {
  try {
    const { values, positionals } = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
    return { values: values as Values, positionals };
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
}

function folderPath(path: string | undefined): string {
  if (!path) throw new UsageError('missing the deck folder (a *.combodeck bundle)');
  return resolve(path);
}

/** A `.cdh` this run unpacked into a scratch folder (decision 0044). */
interface Unpacked {
  file: string;
  dir: string;
  scratch: string;
  /** Fingerprint of the folder as unpacked: packed back only when a command changed it. */
  before: string;
}
const unpacked: Unpacked[] = [];

/** A fingerprint of every file in `dir` (names and bytes). */
async function fingerprint(dir: string): Promise<string> {
  const hash = createHash('sha256');
  const visit = async (sub: string): Promise<void> => {
    const entries = (await readdir(join(dir, sub), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entries) {
      const rel = sub ? `${sub}/${e.name}` : e.name;
      if (e.isDirectory()) await visit(rel);
      else if (e.isFile()) hash.update(rel).update('\0').update(await readFile(join(dir, rel))).update('\0');
    }
  };
  await visit('');
  return hash.digest('hex');
}

/**
 * The deck folder a command works on: the folder given, or for a `.cdh` a scratch copy of it whose
 * home is the file's folder (so `../theme.json` and `project.toml` beside it are found). The file
 * is rewritten when the run ends, only if the command changed the deck (`finishUnpacked`).
 */
async function deckDir(path: string | undefined): Promise<string> {
  if (!path) throw new UsageError(`missing the deck (a ${PORTABLE_EXTENSION} file or a *${BUNDLE_EXTENSION} folder)`);
  if (!isPortablePath(path)) return resolve(path);
  const file = resolve(path);
  if (!existsSync(file)) throw new UsageError(`${file} not found`);
  const stem = basename(file).slice(0, -PORTABLE_EXTENSION.length) || 'deck';
  const scratch = await mkdtemp(join(tmpdir(), 'combodeck-cli-'));
  const dir = join(scratch, `${stem}${BUNDLE_EXTENSION}`);
  try {
    await unpackBundle(file, dir);
  } catch (e) {
    await rm(scratch, { recursive: true, force: true });
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  setDeckHome(dir, join(dirname(file), `${stem}${BUNDLE_EXTENSION}`));
  unpacked.push({ file, dir, scratch, before: await fingerprint(dir) });
  return dir;
}

/** Pack every `.cdh` this run changed back into its file, and remove the scratch folders. */
async function finishUnpacked(): Promise<void> {
  for (const u of unpacked.splice(0)) {
    try {
      if ((await fingerprint(u.dir)) !== u.before) await packBundle(u.dir, u.file);
    } finally {
      setDeckHome(u.dir, null);
      await rm(u.scratch, { recursive: true, force: true });
    }
  }
}

/** Default output beside the deck: `<name><suffix>` in the folder that holds the deck (or the `.cdh`). */
function besideDeck(dir: string, suffix: string): string {
  const home = deckHome(dir);
  return join(dirname(home), `${basename(home, BUNDLE_EXTENSION)}${suffix}`);
}

export async function readDeck(dir: string): Promise<{ deck: Deck; files: Map<string, string> }> {
  if (!existsSync(join(dir, 'deck.json'))) throw new UsageError(`${dir} is not a deck bundle (no deck.json)`);
  const loaded = await loadBundle(dir);
  if (!loaded.ok) throw new UsageError(`the deck is not valid:\n${formatBundleErrors(loaded.errors)}`);
  return { deck: loaded.deck, files: loaded.files };
}

function slidesOption(v: Values): string[] | undefined {
  const s = v['slides'];
  return typeof s === 'string' ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// --- check ---------------------------------------------------------------------------------------

export interface CheckResult {
  errors: string[];
  warnings: string[];
  slides: number;
  objects: number;
  /** Lint findings (decision 0017); also listed in `warnings`. */
  lint: LintFinding[];
}

export async function checkDeck(dir: string): Promise<CheckResult> {
  if (!existsSync(join(dir, 'deck.json'))) return { errors: ['deck.json: missing'], warnings: [], slides: 0, objects: 0, lint: [] };
  const loaded = await loadBundle(dir);
  if (!loaded.ok) return { errors: loaded.errors.map((e) => `${e.file}: ${e.message}`), warnings: [], slides: 0, objects: 0, lint: [] };
  const errors: string[] = [];
  const warnings: string[] = [];
  const listed = new Set(loaded.deck.slides.map((s) => s.id));
  for (const path of loaded.files.keys()) {
    const id = slideIdFromPath(path);
    if (id !== undefined && !listed.has(id)) warnings.push(`${path}: not listed in deck.json, so it is ignored`);
  }
  let objects = 0;
  for (const slide of loaded.deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      objects++;
      if (o.type === 'table' && o.live && !existsSync(resolveLiveSource(dir, o.live.path))) {
        warnings.push(`slides/${slide.id}.json: table "${o.id}": source "${o.live.path}" not found; showing the rows saved in the deck`);
      }
      if (o.type !== 'image') continue;
      const where = `slides/${slide.id}.json: picture "${o.id}"`;
      if (o.src !== undefined && !existsSync(join(dir, o.src))) errors.push(`${where}: src "${o.src}" not found in the bundle`);
      if (o.src !== undefined && !imageMime(o.src)) errors.push(`${where}: src "${o.src}" is not a picture (PNG, JPEG, SVG, GIF) or a video (MP4, WebM, MOV, OGV)`);
      if (o.media && !mediaKind(o.live?.path ?? o.src ?? '')) warnings.push(`${where}: has video settings (media) but shows a still picture`);
      if (o.live) {
        const snapshot = await findSnapshot(dir, o.id);
        if (!pictureSourceMime(o.live.path)) errors.push(`${where}: "${o.live.path}" is not a picture (PNG, JPEG, SVG, GIF, PDF) or a video (MP4, WebM, MOV, OGV)`);
        else if (!existsSync(resolveLiveSource(dir, o.live.path))) {
          warnings.push(`${where}: source "${o.live.path}" not found; ${snapshot ? `showing ${snapshot}` : 'no snapshot either'}`);
        } else if (!snapshot) warnings.push(`${where}: no snapshot yet (run \`combodeck refresh\`)`);
      }
    }
  }
  // Slide inheritance (decision 0012): a missing or looping parent is a bundle error; a stale hide id
  // only means nothing (the parent was edited since).
  for (const slide of loaded.deck.slides) {
    const where = `slides/${slide.id}.json`;
    if (slide.hide?.length) {
      const inheritable = new Set(inheritableIds(loaded.deck, slide));
      const stale = slide.hide.filter((id) => !inheritable.has(id));
      if (stale.length) warnings.push(`${where}: hide lists ${stale.map((s) => `"${s}"`).join(', ')}, which the parent does not show`);
    }
  }
  // A layout made from a slide (decision 0045) whose master was removed by hand stamps slides without it.
  for (const layout of loaded.deck.layouts ?? []) {
    if (layout.parent !== undefined && !listed.has(layout.parent)) warnings.push(`deck.json: layout "${layout.name}" sits on slide "${layout.parent}", which is not in the deck; its slides get no master`);
  }
  if (loaded.deck.slides.length > 0 && loaded.deck.slides.every((s) => s.hidden)) {
    warnings.push('every slide is hidden: nothing is presented or exported');
  }
  const project = await loadProject(dir, loaded.deck);
  if (project.status === 'missing' && project.path) warnings.push(`project: ${project.path} not found; using the macros saved with the deck`);
  if (project.status === 'invalid') warnings.push(`project: ${project.path ?? 'project.toml'} is not valid: ${project.error ?? ''}`);
  for (const w of project.warnings) warnings.push(`project: ${w}`);
  const unknown = deckCitations(loaded.deck).filter((k) => !project.references[k]);
  if (unknown.length) warnings.push(`citations: no bibliography entry for ${unknown.join(', ')}`);
  const theme = await loadTheme(dir, loaded.deck);
  if (theme.status === 'missing') warnings.push(`deck.json: theme "${loaded.deck.theme}" not found; using the last copy in the bundle`);
  if (theme.status === 'invalid') errors.push(`deck.json: theme "${loaded.deck.theme}" is not valid:\n${theme.error}`);
  for (const { color, slides } of deckColors(loaded.deck)) {
    if (isThemeColor(color) && !(color in theme.theme.colors)) {
      warnings.push(`colour "${color}" (on ${slides.map((s) => `slides/${s}.json`).join(', ')}) is not in the theme; it shows as magenta`);
    }
  }
  const lint = lintDeck(loaded.deck, theme.theme);
  for (const f of lint) warnings.push(`slides/${f.slide}.json: ${f.message} [${f.rule}]`);
  return { errors, warnings, slides: loaded.deck.slides.length, objects, lint };
}

// --- apply ---------------------------------------------------------------------------------------

/**
 * Pictures added by a script may leave out their size (and position): fill them in from the
 * image file, as the app's Insert › Picture does (`defaultPictureBox`).
 */
export async function fillPictureBoxes(steps: ScriptStep[], dir: string, deck: Deck): Promise<ScriptStep[]> {
  const out: ScriptStep[] = [];
  for (const step of steps) {
    const args = step.args as { object?: Record<string, unknown> } | undefined;
    const o = args?.object;
    if (step.command !== 'object.add' || !o || o['type'] !== 'image' || (typeof o['width'] === 'number' && typeof o['height'] === 'number')) {
      out.push(step);
      continue;
    }
    const live = o['live'] as { path?: unknown } | undefined;
    const source =
      typeof live?.path === 'string' ? resolveLiveSource(dir, live.path) : typeof o['src'] === 'string' ? join(dir, o['src']) : undefined;
    const mime = source ? imageMime(source) : undefined;
    const bytes = source && mime ? await readFile(source).catch(() => undefined) : undefined;
    const natural = bytes && mime ? imageSize(bytes, mime) : undefined;
    const box = defaultPictureBox(natural, deck.slideSize);
    const ratio = box.width / box.height;
    let { width, height } = box;
    if (typeof o['width'] === 'number') [width, height] = [o['width'], o['width'] / ratio];
    else if (typeof o['height'] === 'number') [width, height] = [o['height'] * ratio, o['height']];
    const x = typeof o['x'] === 'number' ? o['x'] : (deck.slideSize.width - width) / 2;
    const y = typeof o['y'] === 'number' ? o['y'] : (deck.slideSize.height - height) / 2;
    out.push({ ...step, args: { ...args, object: { ...o, x, y, width, height } } });
  }
  return out;
}

// --- commands ------------------------------------------------------------------------------------

async function cmdNew(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { title: { type: 'string' } });
  const path = folderPath(positionals[0]);
  const portable = isPortablePath(path);
  if (!portable && !path.endsWith(BUNDLE_EXTENSION)) throw new UsageError(`a deck is a ${PORTABLE_EXTENSION} file or a folder ending in ${BUNDLE_EXTENSION}`);
  if (existsSync(path)) throw new UsageError(`${path} already exists`);
  const stem = basename(path, portable ? PORTABLE_EXTENSION : BUNDLE_EXTENSION);
  const title = typeof values['title'] === 'string' ? values['title'] : stem;
  if (portable) {
    const scratch = await mkdtemp(join(tmpdir(), 'combodeck-cli-'));
    try {
      const dir = join(scratch, `${stem}${BUNDLE_EXTENSION}`);
      await saveBundle(dir, createDeck(title));
      await packBundle(dir, path);
    } finally {
      await rm(scratch, { recursive: true, force: true });
    }
  } else await saveBundle(path, createDeck(title));
  io.out(path);
  return 0;
}

/** `pack`: a deck folder as one `.cdh` file (decision 0044). */
async function cmdPack(argv: string[], io: Io): Promise<number> {
  const { positionals } = parse(argv, {});
  const dir = folderPath(positionals[0]);
  if (isPortablePath(dir)) throw new UsageError(`${dir} is already a ${PORTABLE_EXTENSION} file`);
  const stem = dir.endsWith(BUNDLE_EXTENSION) ? dir.slice(0, -BUNDLE_EXTENSION.length) : dir;
  const out = resolve(positionals[1] ?? `${stem}${PORTABLE_EXTENSION}`);
  if (!isPortablePath(out)) throw new UsageError(`deck files end in ${PORTABLE_EXTENSION}`);
  await packBundle(dir, out);
  io.out(out);
  return 0;
}

/** `unpack`: a `.cdh` file back into a deck folder (beside it by default; never over one). */
async function cmdUnpack(argv: string[], io: Io): Promise<number> {
  const { positionals } = parse(argv, {});
  const file = positionals[0];
  if (!file || !isPortablePath(file)) throw new UsageError(`give a ${PORTABLE_EXTENSION} file`);
  const dir = resolve(positionals[1] ?? `${file.slice(0, -PORTABLE_EXTENSION.length)}${BUNDLE_EXTENSION}`);
  if (existsSync(dir)) throw new UsageError(`${dir} already exists`);
  await unpackBundle(resolve(file), dir);
  io.out(dir);
  return 0;
}

async function cmdCheck(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { json: { type: 'boolean' }, fix: { type: 'boolean' } });
  const dir = await deckDir(positionals[0]);
  const r = await checkDeck(dir);
  // --fix: snapshots of objects that no longer exist (decision 0018). Equation renders stay: their
  // keys depend on the TeX setup, and the app tidies them when it closes the deck.
  let removed: string[] = [];
  if (values['fix'] && !r.errors.length) {
    const loaded = await loadBundle(dir);
    if (loaded.ok) removed = await pruneSnapshots(dir, loaded.deck);
  }
  if (values['json']) io.out(JSON.stringify(values['fix'] ? { ...r, removed } : r, null, 2));
  else {
    for (const e of r.errors) io.err(`error: ${e}`);
    for (const w of r.warnings) io.err(`warning: ${w}`);
    if (!r.errors.length) {
      const warn = r.warnings.length ? `, ${plural(r.warnings.length, 'warning')}` : '';
      io.out(`ok: ${plural(r.slides, 'slide')}, ${plural(r.objects, 'object')}${warn}`);
    }
    for (const f of removed) io.out(`removed ${f}`);
  }
  return r.errors.length ? 1 : 0;
}

async function cmdApply(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { 'dry-run': { type: 'boolean' }, human: { type: 'boolean' } });
  const dir = await deckDir(positionals[0]);
  const scriptArg = positionals[1];
  if (!scriptArg) throw new UsageError('missing the script: a JSON file, or - for standard input');
  const text = scriptArg === '-' ? await io.stdin() : await readFile(resolve(scriptArg), 'utf8');
  const r = await applyToBundle(dir, parseScript(text), { human: values['human'] === true, dryRun: values['dry-run'] === true });
  io.out(JSON.stringify(r, null, 2));
  return 0;
}

/**
 * Apply a script to a deck on disk, all or nothing, and save it. Scripts run as agents: human-owned
 * objects are read-only to them unless `human` (decision 0016).
 */
export async function applyToBundle(
  dir: string,
  script: ScriptStep[],
  options: { human?: boolean; dryRun?: boolean } = {},
): Promise<{ results: ScriptResult['results']; snapshots?: string[] }> {
  const { deck, files } = await readDeck(dir);
  const steps = await fillPictureBoxes(script, dir, deck);
  // Named styles apply from the deck's theme (decision 0023).
  const theme = await loadTheme(dir, deck);
  const result = runScript(deck, createRegistry(), steps, { actor: options.human ? 'user' : 'agent', theme: theme.theme });
  let snapshots: SnapshotReport[] = [];
  if (!options.dryRun) {
    await saveBundle(dir, result.deck, files);
    // New live tables get their rows, and new live pictures their snapshot, now, so the deck opens anywhere.
    await refreshTables(dir);
    snapshots = (await refreshSnapshots(dir, result.deck)).filter((r) => r.status === 'updated');
  }
  return { results: result.results, ...(snapshots.length ? { snapshots: snapshots.flatMap((s) => (s.snapshot ? [s.snapshot] : [])) } : {}) };
}

function formatReport(r: SnapshotReport): string {
  const what: Record<SnapshotReport['status'], string> = {
    updated: `updated ${r.snapshot}`,
    unchanged: 'unchanged',
    frozen: 'frozen (kept)',
    missing: `source not found${r.snapshot ? `; keeping ${r.snapshot}` : ''}`,
    unsupported: 'not a picture (PNG, JPEG, SVG, GIF, PDF) or a video (MP4, WebM, MOV, OGV)',
    incomplete: 'source is still being written (or damaged); try again',
    failed: `${r.error ?? 'could not be converted'}${r.snapshot ? `; keeping ${r.snapshot}` : ''}`,
  };
  return `${r.slide}/${r.id} ${r.path}: ${what[r.status]}`;
}

function formatTableReport(r: TableReport): string {
  const what: Record<TableReport['status'], string> = {
    updated: 'table updated',
    unchanged: 'table unchanged',
    frozen: 'table frozen (kept)',
    missing: 'source not found; keeping the table as it is',
    invalid: `cannot use the file (${r.error ?? 'invalid'}); keeping the table as it is`,
  };
  return `${r.slide}/${r.id} ${r.path}: ${what[r.status]}`;
}

function formatMergeReport(r: MergeReport): string {
  const what: Record<MergeReport['status'], string> = {
    updated: `merged slides updated${r.added?.length ? `, ${r.added.length} added` : ''}${r.removed?.length ? `, ${r.removed.length} removed` : ''}`,
    unchanged: 'merged slides unchanged',
    missing: 'data file not found; keeping the merged slides as they are',
    invalid: `cannot use the data file (${r.error ?? 'invalid'}); keeping the merged slides as they are`,
  };
  return `${r.slide} ${r.path}: ${what[r.status]}`;
}

function formatValuesReport(r: ValuesReport): string {
  const what: Record<ValuesReport['status'], string> = {
    updated: 'live values updated',
    unchanged: 'live values unchanged',
    missing: 'data file not found; keeping the last values',
    invalid: `cannot use the data file (${r.error ?? 'invalid'}); keeping the last values`,
  };
  const absent = r.absent?.length ? `; not in the file: ${r.absent.join(', ')}` : '';
  return `values ${r.path}: ${what[r.status]}${absent}`;
}

/**
 * Refresh what the deck derives from files: data merges (decision 0024), live values (0025), live tables (their rows are
 * the snapshot) and LaTeX boxes (compiled when their source or the project changed). Saves the deck
 * if anything changed.
 */
async function refreshDerived(dir: string): Promise<{ merges: MergeReport[]; values: ValuesReport[]; tables: TableReport[]; latex: LatexReport[] }> {
  const { deck, files } = await readDeck(dir);
  const m = await refreshMerges(dir, deck);
  const v = await refreshValues(dir, m.deck);
  const t = await refreshLiveTables(dir, v.deck);
  const project = await loadProject(dir, deck);
  const l = await renderLatexBoxes(dir, t.deck, project);
  if (l.deck !== deck) await saveBundle(dir, l.deck, files);
  return { merges: m.reports, values: v.reports, tables: t.reports, latex: l.reports };
}

async function refreshTables(dir: string): Promise<TableReport[]> {
  return (await refreshDerived(dir)).tables;
}

function formatLatexReport(r: LatexReport): string {
  return `${r.slide}/${r.id} LaTeX: ${r.status === 'error' ? `error: ${r.error ?? ''}; keeping the last render` : r.status}`;
}

export interface ScriptReport {
  slide: string;
  id: string;
  command: string;
  status: 'ran' | 'failed' | 'not run';
  output?: string;
}

/**
 * Run the deck's live scripts (decision 0025) when `run` is true; otherwise only list them. A deck's
 * scripts are commands from its files, so they run only when the user asks (`--run-scripts`).
 */
async function runScripts(dir: string, deck: Deck, run: boolean): Promise<ScriptReport[]> {
  const reports: ScriptReport[] = [];
  for (const { slide, object } of liveScripts(deck)) {
    const base = { slide, id: object.id, command: object.live.script.command };
    if (!run) {
      reports.push({ ...base, status: 'not run' });
      continue;
    }
    const r = await runLiveScript(dir, slide, object);
    reports.push({ ...base, status: r.ok ? 'ran' : 'failed', ...(r.output ? { output: r.output } : {}) });
  }
  return reports;
}

function formatScriptReport(r: ScriptReport): string {
  if (r.status === 'not run') return `${r.slide}/${r.id} script not run (pass --run-scripts to run it): ${r.command}`;
  if (r.status === 'ran') return `${r.slide}/${r.id} script ran: ${r.command}`;
  return `${r.slide}/${r.id} script failed: ${r.command}${r.output ? `\n${r.output.replace(/^/gm, '    ')}` : ''}`;
}

/** Refresh every live picture, live table and LaTeX box of a deck on disk (and run its scripts when `scripts`). */
export async function refreshBundle(dir: string, scripts = false): Promise<{ pictures: SnapshotReport[]; tables: TableReport[]; latex: LatexReport[]; merges: MergeReport[]; values: ValuesReport[]; scripts: ScriptReport[] }> {
  const { tables, latex, merges, values } = await refreshDerived(dir);
  const { deck } = await readDeck(dir);
  const scriptReports = await runScripts(dir, deck, scripts);
  return { pictures: await refreshSnapshots(dir, deck), tables, latex, merges, values, scripts: scriptReports };
}

async function cmdRefresh(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { json: { type: 'boolean' }, 'run-scripts': { type: 'boolean' } });
  const dir = await deckDir(positionals[0]);
  const { pictures: reports, tables, latex, merges, values: valueReports, scripts } = await refreshBundle(dir, values['run-scripts'] === true);
  if (values['json']) {
    io.out(
      JSON.stringify(
        [...merges.map((r) => ({ kind: 'merge', ...r })), ...valueReports.map((r) => ({ kind: 'values', ...r })), ...scripts.map((r) => ({ kind: 'script', ...r })), ...reports.map((r) => ({ kind: 'picture', ...r })), ...tables.map((r) => ({ kind: 'table', ...r })), ...latex.map((r) => ({ kind: 'latex', ...r }))],
        null,
        2,
      ),
    );
  } else if (!reports.length && !tables.length && !latex.length && !merges.length && !valueReports.length && !scripts.length) io.out('no data merges, live values, pictures, tables or LaTeX boxes');
  else {
    for (const r of merges) io.out(formatMergeReport(r));
    for (const r of valueReports) io.out(formatValuesReport(r));
    for (const r of scripts) io.out(formatScriptReport(r));
    for (const r of reports) io.out(formatReport(r));
    for (const r of tables) io.out(formatTableReport(r));
    for (const r of latex) io.out(formatLatexReport(r));
  }
  return 0;
}

async function prepareRender(dir: string, values: Values, io: Io): Promise<Deck> {
  if (!values['no-refresh']) {
    const { tables, latex, merges, values: valueReports } = await refreshDerived(dir);
    for (const r of merges) if (r.status === 'missing' || r.status === 'invalid') io.err(`warning: ${formatMergeReport(r)}`);
    for (const r of valueReports) if (r.status === 'missing' || r.status === 'invalid') io.err(`warning: ${formatValuesReport(r)}`);
    for (const r of tables) if (r.status === 'missing' || r.status === 'invalid') io.err(`warning: ${formatTableReport(r)}`);
    for (const r of latex) if (r.status === 'error') io.err(`warning: ${formatLatexReport(r)}`);
  }
  const { deck } = await readDeck(dir);
  if (!values['no-refresh']) {
    if (values['run-scripts']) for (const r of await runScripts(dir, deck, true)) if (r.status === 'failed') io.err(`warning: ${formatScriptReport(r)}`);
    for (const r of await refreshSnapshots(dir, deck)) {
      if (r.status === 'missing' || r.status === 'incomplete' || r.status === 'unsupported' || r.status === 'failed') io.err(`warning: ${formatReport(r)}`);
    }
  }
  return deck;
}

async function cmdExport(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, {
    output: { type: 'string', short: 'o' },
    slides: { type: 'string' },
    handout: { type: 'boolean' },
    notes: { type: 'boolean' },
    sheet: { type: 'string' },
    landscape: { type: 'boolean' },
    margin: { type: 'string' },
    gap: { type: 'string' },
    bleed: { type: 'string' },
    'no-marks': { type: 'boolean' },
    marks: { type: 'string' },
    columns: { type: 'string' },
    rows: { type: 'string' },
    'mark-color': { type: 'string' },
    'no-refresh': { type: 'boolean' },
    'run-scripts': { type: 'boolean' },
    cut: { type: 'string' },
    hairline: { type: 'boolean' },
    'no-fills': { type: 'boolean' },
  });
  const dir = await deckDir(positionals[0]);
  if (values['cut'] !== undefined) return exportCut(dir, values, io);
  for (const k of ['hairline', 'no-fills']) if (values[k] !== undefined) throw new UsageError(`--${k} needs --cut`);
  const sheet = sheetOption(values);
  const deck = await prepareRender(dir, values, io);
  if (sheet) {
    if (values['notes']) throw new UsageError('--sheet cannot be combined with --notes');
    try {
      sheetLayout(deck.slideSize, sheet);
    } catch (e) {
      throw new UsageError(e instanceof Error ? e.message : String(e));
    }
  }
  const handout = values['handout'] === true;
  const notes = values['notes'] === true;
  const pdf = typeof values['output'] === 'string' ? resolve(values['output']) : besideDeck(dir, '.pdf');
  const slides = slidesOption(values);
  const files = await runRender({ deck: dir, home: deckHome(dir), pdf, ...(slides ? { slides } : {}), ...(handout ? { handout } : {}), ...(notes ? { notes } : {}), ...(sheet ? { sheet } : {}) });
  for (const f of files) io.out(f);
  return 0;
}

/** `export --cut svg|dxf`: laser-cut files, one per slide (decision 0028). */
async function exportCut(dir: string, values: Values, io: Io): Promise<number> {
  const format = values['cut'];
  if (format !== 'svg' && format !== 'dxf') throw new UsageError('--cut must be svg or dxf');
  const other = ['handout', 'notes', 'sheet'].find((k) => values[k] !== undefined);
  if (other) throw new UsageError(`--cut cannot be combined with --${other}`);
  if (format === 'dxf' && values['no-fills']) throw new UsageError('--no-fills is for SVG: a DXF file has no fills');
  await prepareRender(dir, values, io);
  const out = typeof values['output'] === 'string' ? resolve(values['output']) : besideDeck(dir, '-cut');
  const slides = slidesOption(values);
  const cut = { dir: out, format, hairline: values['hairline'] === true, fills: values['no-fills'] !== true } as const;
  const files = await runRender({ deck: dir, home: deckHome(dir), cut, ...(slides ? { slides } : {}) }, { onWarning: (m) => io.err(`warning: ${m}`) });
  for (const f of files) io.out(f);
  return 0;
}

/** The print sheet the `--sheet` family of flags asks for (decision 0024), or null without `--sheet`. */
function sheetOption(values: Values): Sheet | null {
  const extras = ['landscape', 'margin', 'gap', 'bleed', 'no-marks', 'marks', 'mark-color', 'columns', 'rows'].filter((k) => values[k] !== undefined);
  if (typeof values['sheet'] !== 'string') {
    if (extras.length) throw new UsageError(`--${extras[0]} needs --sheet`);
    return null;
  }
  const paper = parsePaper(values['sheet']);
  if (!paper) throw new UsageError(`--sheet must be a paper name (${Object.keys(PAPER_SIZES).join(', ')}) or a size such as 210x297mm`);
  const length = (key: string): number | undefined => {
    const v = values[key];
    if (typeof v !== 'string') return undefined;
    const pt = parseLength(v);
    if (pt === null || pt < 0) throw new UsageError(`--${key} must be a length such as 9, 3mm or 0.25in`);
    return pt;
  };
  /** A length, or two (`10mm,15mm`: across, then down). */
  const lengths = (key: string): number | { x: number; y: number } | undefined => {
    const v = values[key];
    if (typeof v !== 'string' || !v.includes(',')) return length(key);
    const [x, y] = v.split(',').map((part) => parseLength(part.trim()));
    if (x == null || y == null || x < 0 || y < 0) throw new UsageError(`--${key} must be a length such as 3mm, or two such as 10mm,15mm (across, then down)`);
    return { x, y };
  };
  const margin = lengths('margin');
  const gap = lengths('gap');
  const bleed = length('bleed');
  const count = (key: string): number | undefined => {
    const v = values[key];
    if (typeof v !== 'string') return undefined;
    if (!/^\d+$/.test(v) || Number(v) < 1) throw new UsageError(`--${key} must be a whole number of 1 or more`);
    return Number(v);
  };
  const columns = count('columns');
  const rows = count('rows');
  const style = values['marks'];
  if (style !== undefined && !(CROP_MARKS as readonly unknown[]).includes(style)) throw new UsageError(`--marks must be ${CROP_MARKS.join(', ')}`);
  const color = values['mark-color'];
  if (color !== undefined && (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color))) throw new UsageError('--mark-color must be a colour such as #000000');
  return SheetSchema.parse({ paper, landscape: values['landscape'] === true, marks: values['no-marks'] === true ? 'none' : (style ?? 'edges'), ...(color !== undefined ? { markColor: color } : {}), ...(columns !== undefined ? { columns } : {}), ...(rows !== undefined ? { rows } : {}), ...(margin !== undefined ? { margin } : {}), ...(gap !== undefined ? { gap } : {}), ...(bleed !== undefined ? { bleed } : {}) });
}

async function cmdRender(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, {
    png: { type: 'boolean' },
    output: { type: 'string', short: 'o' },
    dpi: { type: 'string' },
    slides: { type: 'string' },
    'no-refresh': { type: 'boolean' },
    'run-scripts': { type: 'boolean' },
  });
  if (!values['png']) throw new UsageError('render needs --png (the only format for now)');
  const dpi = values['dpi'] === undefined ? 192 : Number(values['dpi']);
  if (!Number.isFinite(dpi) || dpi < 24 || dpi > 1200) throw new UsageError('--dpi must be a number from 24 to 1200');
  const dir = await deckDir(positionals[0]);
  await prepareRender(dir, values, io);
  const out = typeof values['output'] === 'string' ? resolve(values['output']) : besideDeck(dir, '-png');
  const slides = slidesOption(values);
  const files = await runRender({ deck: dir, home: deckHome(dir), png: { dir: out, dpi }, ...(slides ? { slides } : {}) });
  for (const f of files) io.out(f);
  return 0;
}

async function cmdCommands(argv: string[], io: Io): Promise<number> {
  const { values } = parse(argv, { json: { type: 'boolean' } });
  const docs = commandDocs(createRegistry().list());
  if (values['json']) io.out(JSON.stringify(docs, null, 2));
  else {
    for (const c of docs) {
      const props = Object.keys((c.args['properties'] as Record<string, unknown> | undefined) ?? {});
      const required = new Set((c.args['required'] as string[] | undefined) ?? []);
      const sig = props.map((p) => (required.has(p) ? p : `${p}?`)).join(', ');
      io.out(`${c.id}  { ${sig} }\n    ${c.description}`);
    }
  }
  return 0;
}

/** `outline <deck>`: slide ids, titles and objects in brief (decision 0017); `--slide`: one slide's JSON. */
async function cmdOutline(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { slide: { type: 'string' } });
  const { deck } = await readDeck(await deckDir(positionals[0]));
  const id = values['slide'];
  if (typeof id === 'string') {
    const slide = deck.slides.find((s) => s.id === id);
    if (!slide) throw new CommandError(`no slide "${id}"`);
    io.out(JSON.stringify(slide, null, 2));
  } else io.out(JSON.stringify(outlineDeck(deck), null, 2));
  return 0;
}

/** `mcp [deck]`: a Model Context Protocol server on stdio (decision 0017). Stdout is the protocol. */
async function cmdMcp(argv: string[]): Promise<number> {
  const { positionals } = parse(argv, {});
  const { serveMcp } = await import('./mcp.ts');
  await serveMcp(positionals[0] ? { deck: folderPath(positionals[0]) } : {});
  return 0;
}

async function cmdSchema(argv: string[], io: Io): Promise<number> {
  const { values } = parse(argv, { write: { type: 'string' } });
  const schemas = publishedSchemas();
  if (typeof values['write'] === 'string') {
    for (const [name, text] of schemas) {
      const path = join(resolve(values['write']), name);
      await writeFileAtomic(path, text);
      io.out(path);
    }
  } else io.out(JSON.stringify(Object.fromEntries([...schemas].map(([k, v]) => [k, JSON.parse(v) as unknown])), null, 2));
  return 0;
}

// --- theme ---------------------------------------------------------------------------------------

async function cmdTheme(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(argv, { json: { type: 'boolean' }, mplstyle: { type: 'string' }, init: { type: 'string' } });
  if (typeof values['init'] === 'string') {
    const path = resolve(values['init']);
    if (existsSync(path)) throw new UsageError(`${path} already exists`);
    await writeFileAtomic(path, themeFileText(DEFAULT_THEME));
    io.out(path);
    return 0;
  }
  const target = positionals[0];
  if (!target) throw new UsageError('theme needs a deck or a theme file (or --init <theme.json>)');
  let theme: Theme;
  if (target.toLowerCase().endsWith('.json')) {
    const parsed = parseTheme(await readFile(resolve(target), 'utf8'));
    if (!parsed.ok) {
      io.err(`${resolve(target)}: ${parsed.error}`);
      return 2;
    }
    theme = parsed.theme;
  } else {
    const dir = await deckDir(target);
    const { deck } = await readDeck(dir);
    const loaded = await loadTheme(dir, deck);
    if (loaded.status === 'missing') io.err(`warning: theme file ${loaded.path} not found; using the copy in the bundle`);
    if (loaded.status === 'invalid') io.err(`warning: theme file ${loaded.path} is not valid; using the copy in the bundle:\n${loaded.error}`);
    theme = loaded.theme;
  }
  if (typeof values['mplstyle'] === 'string') {
    const path = resolve(values['mplstyle']);
    await writeFileAtomic(path, themeToMplstyle(theme));
    io.out(path);
  } else if (values['json']) io.out(themeFileText(theme));
  else {
    io.out(`theme "${theme.name}"`);
    for (const [name, hex] of Object.entries(theme.colors)) io.out(`  ${name.padEnd(12)} ${hex}`);
    for (const [role, family] of Object.entries(theme.fonts)) io.out(`  font ${role.padEnd(7)} ${family}`);
  }
  return 0;
}

const COMMANDS: Record<string, (argv: string[], io: Io) => Promise<number>> = {
  new: cmdNew,
  check: cmdCheck,
  apply: cmdApply,
  refresh: cmdRefresh,
  export: cmdExport,
  render: cmdRender,
  commands: cmdCommands,
  outline: cmdOutline,
  pack: cmdPack,
  unpack: cmdUnpack,
  mcp: cmdMcp,
  schema: cmdSchema,
  theme: cmdTheme,
};

export async function main(argv: string[], io: Io = processIo): Promise<number> {
  const [name, ...rest] = argv;
  if (!name || name === 'help' || name === '--help' || name === '-h') {
    io.out(USAGE);
    return name ? 0 : 2;
  }
  const command = COMMANDS[name];
  if (!command) {
    io.err(`unknown command "${name}"\n\n${USAGE}`);
    return 2;
  }
  try {
    try {
      return await command(rest, io);
    } finally {
      await finishUnpacked();
    }
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(e.message);
      return 2;
    }
    if (e instanceof CommandError || e instanceof RenderError) {
      io.err(e.message);
      return 1;
    }
    io.err(e instanceof Error ? (e.stack ?? e.message) : String(e));
    return 1;
  }
}

