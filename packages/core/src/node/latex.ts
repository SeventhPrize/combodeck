/**
 * Compile LaTeX boxes (SCOPE §6.3, decision 0014): the box's document goes through the project's
 * engine to PDF, then `pdftocairo -svg` to a vector SVG cropped to the content. Renders are cached
 * by content hash, and compiles run one at a time (the machine may be slow; TeX is heavy).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { latexDocument, latexLogError, logDepth, svgSize, type LatexError } from '../latex.ts';
import type { TexEngine } from '../project.ts';

export interface LatexOptions {
  source: string;
  /** Extra preamble lines of the box. */
  boxPreamble?: string | undefined;
  /** The project's preamble text. */
  preamble?: string;
  engine?: TexEngine;
  /** Folders TeX should search for `\input` files (the project's preamble folders). */
  searchDirs?: string[];
  /** Seconds before a compile is stopped. */
  timeout?: number;
  /** Space around the content (`standalone`'s border); equations use 0pt. */
  border?: string;
  /** A whole document to compile instead of the box template (live floats, decision 0025). */
  document?: { tex: string; sourceLine: number } | undefined;
}

export type LatexResult =
  | { ok: true; hash: string; svg: string; width: number; height: number; cached: boolean; /** Baseline depth (points), for equations. */ depth?: number }
  | { ok: false; hash: string; error: LatexError; missingTool?: string };

/** Where renders are cached: `$COMBODECK_CACHE/latex`, else the user cache folder. */
export function latexCacheDir(): string {
  const base =
    process.env['COMBODECK_CACHE'] ??
    (process.platform === 'win32'
      ? join(process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'combodeck', 'cache')
      : join(process.env['XDG_CACHE_HOME'] ?? join(homedir(), '.cache'), 'combodeck'));
  return join(base, 'latex');
}

/** The cache key of a compile: everything that changes its output. */
export function latexKey(opts: LatexOptions): { hash: string; tex: string; sourceLine: number } {
  const { tex, sourceLine } = opts.document ?? latexDocument(opts.source, opts.preamble ?? '', opts.boxPreamble ?? '', opts.border);
  const hash = createHash('sha256')
    // The 0 once said whether shell escape was on; it never is now (v1 review), and keeping it keeps earlier renders' keys.
    .update(`${opts.engine ?? 'pdflatex'}\n0\n${tex}`)
    .digest('hex')
    .slice(0, 32);
  return { hash, tex, sourceLine };
}

/** Marks a render with its key, so a snapshot can be checked against the box's current source (and an equation's depth). */
export function tagSvg(svg: string, hash: string, depth?: number): string {
  const tag = `<!-- combodeck-latex ${hash} -->${depth !== undefined ? `<!-- combodeck-depth ${depth} -->` : ''}`;
  const decl = /^<\?xml[^>]*\?>\s*/.exec(svg)?.[0] ?? '';
  return `${decl}${tag}\n${svg.slice(decl.length)}`;
}

/** The baseline depth (points) an equation's render was tagged with, if any. */
export function svgDepth(svg: string): number | undefined {
  const m = /<!-- combodeck-depth ([\d.]+) -->/.exec(svg.slice(0, 400));
  return m ? Number(m[1]) : undefined;
}

/** The key a render was tagged with, if any. */
export function svgTag(svg: string): string | undefined {
  return /<!-- combodeck-latex ([0-9a-f]+) -->/.exec(svg.slice(0, 400))?.[1];
}

export interface Run {
  code: number | null;
  output: string;
  missing: boolean;
  timedOut: boolean;
}

/** Run a tool, collecting its output; `missing` when it is not installed. */
export function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<Run> {
  return new Promise((resolve) => {
    let output = '';
    let timedOut = false;
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => (output += d.toString()));
    child.stderr.on('data', (d: Buffer) => (output += d.toString()));
    child.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      resolve({ code: null, output: e.message, missing: e.code === 'ENOENT', timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output, missing: false, timedOut });
    });
  });
}

/** Per engine: whether it is MiKTeX's (which may stop to ask before installing a package). */
const miktex = new Map<string, Promise<boolean>>();

function isMiktex(engine: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  let p = miktex.get(engine);
  if (!p) {
    p = run(engine, ['--version'], tmpdir(), env, 30_000).then((r) => /MiKTeX/i.test(r.output));
    miktex.set(engine, p);
  }
  return p;
}

let queue: Promise<unknown> = Promise.resolve();

/** Compile a LaTeX box to SVG (from the cache when the same input was compiled before). */
export function compileLatex(opts: LatexOptions): Promise<LatexResult> {
  const next = queue.then(() => compileNow(opts));
  queue = next.catch(() => undefined);
  return next;
}

async function compileNow(opts: LatexOptions): Promise<LatexResult> {
  const { hash, tex, sourceLine } = latexKey(opts);
  const cacheFile = join(latexCacheDir(), `${hash}.svg`);
  const cached = await readFile(cacheFile, 'utf8').catch(() => undefined);
  if (cached !== undefined) {
    const size = svgSize(cached);
    const depth = svgDepth(cached);
    if (size) return { ok: true, hash, svg: cached, ...size, cached: true, ...(depth !== undefined ? { depth } : {}) };
  }
  const engine = opts.engine ?? 'pdflatex';
  const work = await mkdtemp(join(tmpdir(), 'combodeck-tex-'));
  try {
    await writeFile(join(work, 'box.tex'), tex);
    // TeX Live's paranoid file access (v1 review): TeX may not open files by absolute path, through
    // `..` or hidden, so a box cannot \input a file from elsewhere on the computer. The folders
    // that may be read are the work folder and the search folders below.
    const env: NodeJS.ProcessEnv = { ...process.env, openin_any: 'p', openout_any: 'p' };
    if (opts.searchDirs?.length) {
      // A trailing separator keeps TeX's own search path.
      env['TEXINPUTS'] = [...opts.searchDirs, env['TEXINPUTS'] ?? ''].join(delimiter);
    }
    // MiKTeX may wait on a (hidden) prompt to install a missing package: fail at once instead.
    const installer = (await isMiktex(engine, env)) ? ['--disable-installer'] : [];
    // LuaTeX: no sockets. Its Lua can still read any file (`--safer` would stop that, but also stops
    // luaotfload, so fontspec, the reason to choose LuaLaTeX, fails): the app runs LuaLaTeX only for
    // decks in a trusted folder (main/latex.ts), and the CLI on decks the user names.
    const lua = engine === 'lualatex' ? ['--nosocket'] : [];
    const args = [...installer, ...lua, '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', '-no-shell-escape', 'box.tex'];
    const timeoutMs = (opts.timeout ?? 60) * 1000;
    const tex1 = await run(engine, args, work, env, timeoutMs);
    if (tex1.missing) {
      return { ok: false, hash, missingTool: engine, error: { message: `${engine} was not found: install TeX Live (or MiKTeX) and make sure ${engine} is on the PATH`, excerpt: '' } };
    }
    if (tex1.timedOut) return { ok: false, hash, error: { message: `${engine} took longer than ${opts.timeout ?? 60} s and was stopped`, excerpt: '' } };
    if (tex1.code !== 0) {
      const log = await readFile(join(work, 'box.log'), 'utf8').catch(() => tex1.output);
      const error = latexLogError(log, sourceLine);
      const missing = /File `([^']+)' not found/.exec(error.message);
      if (missing) error.message += ` Install the package that provides ${missing[1]} (TeX Live: tlmgr; MiKTeX: MiKTeX Console › Packages).`;
      return { ok: false, hash, error };
    }
    const svgRun = await run('pdftocairo', ['-svg', '-f', '1', '-l', '1', 'box.pdf', 'box.svg'], work, env, timeoutMs);
    if (svgRun.missing) {
      return { ok: false, hash, missingTool: 'pdftocairo', error: { message: 'pdftocairo was not found: install poppler-utils (it converts the PDF to SVG)', excerpt: '' } };
    }
    if (svgRun.code !== 0) return { ok: false, hash, error: { message: `pdftocairo failed: ${svgRun.output.trim().split('\n')[0] ?? ''}`, excerpt: svgRun.output.trim() } };
    const depth = logDepth(await readFile(join(work, 'box.log'), 'utf8').catch(() => ''));
    const svg = tagSvg(await readFile(join(work, 'box.svg'), 'utf8'), hash, depth);
    const size = svgSize(svg);
    if (!size) return { ok: false, hash, error: { message: 'the SVG has no size', excerpt: svg.slice(0, 200) } };
    await mkdir(dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, svg);
    return { ok: true, hash, svg, ...size, cached: false, ...(depth !== undefined ? { depth } : {}) };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}
