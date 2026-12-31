/**
 * LaTeX boxes in the app (decision 0014): compile on request with the project's preamble and
 * engine, keep the last good render in the bundle (`snapshots/<id>.svg`) and serve renders to the
 * renderer pages by URL.
 */
import { walkObjects, type Deck, type LatexFloat, type LatexObject } from '@combodeck/core';
import { compileLatex, floatLatexOptions, latexCacheDir, latexKey, svgDepth, svgTag, writeFileAtomic, type LatexOptions } from '@combodeck/core/node';
import { ipcMain } from 'electron';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { equationLabels, equationTeX, mathLatexSource, objectMath, svgSize, type LatexError } from '@combodeck/core';
import { currentProject } from './project.ts';
import { deckFolderTrusted } from './trust.ts';
import { SCHEME, bundleUrl, getDeckDir } from './pictures.ts';

export interface LatexRenderRequest {
  id: string;
  source: string;
  preamble?: string | undefined;
  /** A live float (decision 0025): the float, and the box's size and scale (for `width: "box"`). */
  float?: { float: LatexFloat; width: number; scale: number } | undefined;
}

export type LatexRenderReply =
  | { ok: true; hash: string; url: string; width: number; height: number; /** A float's source as read from the paper. */ source?: string | undefined }
  | { ok: false; hash: string; error: LatexError; missingTool?: string | undefined; /** The last good render, if any. */ url?: string | undefined };

/** Latest good render per box: the cache key, for export URLs of decks never saved. */
const latest = new Map<string, string>();

/** A box's snapshot; the id is checked against the deck's id pattern (v1 review), so it never leaves `snapshots/`. */
const snapshotRel = (id: string) => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) throw new Error(`not an object id: ${id}`);
  return `snapshots/${id}.svg`;
};

/** Compile options for a box from the current project. */
function optionsFor(req: LatexRenderRequest): LatexOptions {
  const loaded = currentProject();
  const project = loaded?.status === 'ok' ? loaded.project : undefined;
  const dirs = loaded?.files.slice(1).map((f) => dirname(f)) ?? [];
  return {
    source: req.source,
    boxPreamble: req.preamble,
    preamble: loaded?.preamble ?? '',
    ...(project ? { engine: project.engine } : {}),
    searchDirs: [...new Set(dirs)],
  };
}

async function readSnapshot(id: string): Promise<string | undefined> {
  const dir = getDeckDir();
  return dir ? readFile(join(dir, snapshotRel(id)), 'utf8').catch(() => undefined) : undefined;
}

function urlFor(id: string, hash: string): string {
  return getDeckDir() ? bundleUrl(snapshotRel(id), hash) : `${SCHEME}://latex/${hash}`;
}

/**
 * LuaLaTeX runs Lua, whose file functions ignore TeX's file-access limits: a box could read any
 * file on the computer and show it (v1 review, second round). So a deck may choose LuaLaTeX only
 * from a trusted folder; elsewhere its boxes keep their last render and say why.
 */
const LUA_REFUSED =
  "LuaLaTeX can read any file on this computer, so ComboDeck runs it only for decks in a trusted folder. Add the deck's folder in File › Trusted Folders, or set engine to pdflatex or xelatex in project.toml.";

function engineRefused(opts: LatexOptions): LatexError | null {
  return opts.engine === 'lualatex' && !deckFolderTrusted() ? { message: LUA_REFUSED, excerpt: '' } : null;
}

export async function renderLatex(req: LatexRenderRequest): Promise<LatexRenderReply> {
  let opts = optionsFor(req);
  let source: string | undefined;
  if (req.float) {
    const loaded = currentProject();
    const box = { type: 'latex', id: req.id, source: req.source, float: req.float.float, width: req.float.width, scale: req.float.scale } as LatexObject;
    const f = loaded ? floatLatexOptions(box, loaded, opts) : { ok: false as const, message: 'The project is still loading.' };
    if (!f.ok) {
      const snapshot = await readSnapshot(req.id);
      const old = snapshot ? svgTag(snapshot) : undefined;
      return { ok: false, hash: '', error: { message: f.message, excerpt: '' }, url: snapshot && old ? urlFor(req.id, old) : undefined };
    }
    opts = f.opts;
    source = f.source;
  }
  const { hash } = latexKey(opts);
  const snapshot = await readSnapshot(req.id);
  if (snapshot && svgTag(snapshot) === hash) {
    const size = svgSize(snapshot);
    if (size) {
      latest.set(req.id, hash);
      return { ok: true, hash, url: urlFor(req.id, hash), ...size, source };
    }
  }
  const refused = engineRefused(opts);
  const r = refused ? { ok: false as const, error: refused, missingTool: undefined } : await compileLatex(opts);
  if (!r.ok) {
    const old = snapshot ? svgTag(snapshot) : undefined;
    return { ok: false, hash, error: r.error, missingTool: r.missingTool, url: snapshot && old ? urlFor(req.id, old) : undefined };
  }
  const dir = getDeckDir();
  if (dir) {
    await mkdir(join(dir, 'snapshots'), { recursive: true });
    await writeFileAtomic(join(dir, snapshotRel(req.id)), r.svg);
  }
  latest.set(req.id, hash);
  return { ok: true, hash, url: urlFor(req.id, hash), width: r.width, height: r.height, source };
}

/** The served URL of a render in the cache (decks never saved). */
export async function latexCacheFile(hash: string): Promise<Uint8Array | null> {
  if (!/^[0-9a-f]{8,64}$/.test(hash)) return null;
  return readFile(join(latexCacheDir(), `${hash}.svg`)).catch(() => null);
}

/** Render URLs of every LaTeX box in the deck, for export (the print page loads them like pictures). */
export async function latexUrls(deck: Deck): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      if (o.type !== 'latex') continue;
      const snapshot = await readSnapshot(o.id);
      const tag = snapshot ? svgTag(snapshot) : undefined;
      if (snapshot && tag) out[o.id] = urlFor(o.id, tag);
      else if (latest.has(o.id)) out[o.id] = `${SCHEME}://latex/${latest.get(o.id)!}`;
    }
  }
  return out;
}

export interface MathRenderRequest {
  latex: string;
  display: boolean;
}

export type MathRenderReply =
  | { ok: true; url: string; width: number; height: number; depth: number }
  | { ok: false; error: LatexError; missingTool?: string | undefined };

/**
 * One equation with full LaTeX (the per-equation fallback): from the bundle's snapshot
 * (`snapshots/math-<key>.svg`), else the cache, else a compile.
 */
/** Compile options for one full-LaTeX equation under the current project. */
function mathOptions(latex: string, display: boolean): LatexOptions {
  return { ...optionsFor({ id: '', source: mathLatexSource(latex, display) }), border: '0pt' };
}

/**
 * Keys of every full-LaTeX equation in the deck under the current project: the `math-<key>.svg`
 * snapshots it uses (decision 0018).
 */
export function fullMathKeys(deck: Pick<Deck, 'slides'>): Set<string> {
  const keys = new Set<string>();
  const labels = equationLabels(deck);
  for (const s of deck.slides)
    for (const o of walkObjects(s.objects))
      for (const m of objectMath(o)) if (m.full && m.latex) keys.add(latexKey(mathOptions(equationTeX(m.latex, m.display, labels), m.display)).hash);
  return keys;
}

export async function renderMath(req: MathRenderRequest): Promise<MathRenderReply> {
  const opts = mathOptions(req.latex, req.display);
  const { hash } = latexKey(opts);
  const rel = `snapshots/math-${hash}.svg`;
  const dir = getDeckDir();
  const url = dir ? bundleUrl(rel) : `${SCHEME}://latex/${hash}`;
  const snapshot = dir ? await readFile(join(dir, rel), 'utf8').catch(() => undefined) : undefined;
  if (snapshot) {
    const size = svgSize(snapshot);
    if (size) return { ok: true, url, ...size, depth: svgDepth(snapshot) ?? 0 };
  }
  const refused = engineRefused(opts);
  if (refused) return { ok: false, error: refused };
  const r = await compileLatex(opts);
  if (!r.ok) return { ok: false, error: r.error, missingTool: r.missingTool };
  if (dir) {
    await mkdir(join(dir, 'snapshots'), { recursive: true });
    await writeFileAtomic(join(dir, rel), r.svg);
  }
  return { ok: true, url, width: r.width, height: r.height, depth: r.depth ?? 0 };
}

export function registerLatexIpc(): void {
  ipcMain.handle('latex:render', (_e, req: LatexRenderRequest) => renderLatex(req));
  ipcMain.handle('latex:renderMath', (_e, req: MathRenderRequest) => renderMath(req));
}
