/**
 * The project TeX environment (SCOPE §6.4, decision 0014): `project.toml` names the paper's
 * preamble, bibliography and engine, shared by every deck of the project. This module is pure:
 * it parses the file and reads macro definitions out of a preamble; finding and reading the files
 * is `core/node`'s job.
 */
import { parse as parseToml } from 'smol-toml';
import { z } from 'zod';
import type { Macros } from './schema.ts';

export const PROJECT_FILE = 'project.toml';

export const TEX_ENGINES = ['pdflatex', 'xelatex', 'lualatex'] as const;
export type TexEngine = (typeof TEX_ENGINES)[number];

const paths = z.union([z.string().min(1).transform((s) => [s]), z.array(z.string().min(1))]);

/** `project.toml`. Paths are relative to the file (forward slashes), or absolute. */
export const ProjectSchema = z
  .object({
    /** The paper's main file (floats and numbering come from it; P2). */
    tex_root: z.string().min(1).optional(),
    /** Files with `\newcommand`, `\DeclareMathOperator`, … for equations and LaTeX boxes. */
    preamble: paths.default([]),
    /** BibTeX files for citations. */
    bib: paths.default([]),
    engine: z.enum(TEX_ENGINES).default('pdflatex'),
    /** Citation style (decision 0021): `author-year-footer` (the default), `numeric`, `apa`, `vancouver`, `harvard1`, or a `.csl` file. */
    cite_style: z.string().min(1).default('author-year-footer'),
    /**
     * Once passed `-shell-escape` to the engine. Ignored since the v1 security review: TeX never runs
     * other programs, since a deck from someone else could name a project that turns it on.
     */
    shell_escape: z.boolean().default(false),
  })
  .loose();
export type Project = z.infer<typeof ProjectSchema>;

export type ParsedProject = { ok: true; project: Project } | { ok: false; error: string };

export function parseProject(text: string): ParsedProject {
  let raw: unknown;
  try {
    raw = parseToml(text);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.split('\n')[0]! : String(e) };
  }
  const r = ProjectSchema.safeParse(raw);
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.') || 'project'}: ${i.message}`).join('; ') };
  return { ok: true, project: r.data };
}

// --- preamble macros ---------------------------------------------------------------------------

/** The text with `%` comments removed (an escaped `\%` stays). */
export function stripTexComments(tex: string): string {
  return tex
    .split(/\r?\n/)
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '\\') i++;
        else if (line[i] === '%') return line.slice(0, i);
      }
      return line;
    })
    .join('\n');
}

/** A small reader over TeX source: control sequences, brace groups and optional arguments. */
class TexReader {
  i = 0;
  readonly s: string;
  constructor(s: string) {
    this.s = s;
  }
  get done(): boolean {
    return this.i >= this.s.length;
  }
  skipSpace(): void {
    while (this.i < this.s.length && /\s/.test(this.s[this.i]!)) this.i++;
  }
  /** `\name` (letters, or one other character) at the cursor, without the backslash; or null. */
  controlSequence(): string | null {
    this.skipSpace();
    if (this.s[this.i] !== '\\') return null;
    const m = /^\\([A-Za-z]+|.)/.exec(this.s.slice(this.i));
    if (!m) return null;
    this.i += m[0].length;
    return m[1]!;
  }
  /** `{…}` with nested braces, returning the inside; or null. */
  group(): string | null {
    this.skipSpace();
    if (this.s[this.i] !== '{') return null;
    let depth = 0;
    const start = this.i;
    for (; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === '\\') this.i++;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        this.i++;
        return this.s.slice(start + 1, this.i - 1);
      }
    }
    return null;
  }
  /** `[…]` (brace-aware), returning the inside; or null when there is none. */
  optional(): string | null {
    const save = this.i;
    this.skipSpace();
    if (this.s[this.i] !== '[') {
      this.i = save;
      return null;
    }
    let depth = 0;
    const start = this.i + 1;
    for (this.i++; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === '\\') this.i++;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === ']' && depth === 0) {
        this.i++;
        return this.s.slice(start, this.i - 1);
      }
    }
    this.i = save;
    return null;
  }
  star(): boolean {
    if (this.s[this.i] === '*') {
      this.i++;
      return true;
    }
    return false;
  }
  /** The macro name in `{\name}` or `\name`. */
  macroName(): string | null {
    const save = this.i;
    const g = this.group();
    if (g !== null) {
      const m = /^\s*\\([A-Za-z]+)\s*$/.exec(g);
      return m ? m[1]! : null;
    }
    this.i = save;
    const cs = this.controlSequence();
    return cs && /^[A-Za-z]+$/.test(cs) ? cs : null;
  }
}

export interface PreambleMacros {
  macros: Macros;
  /** Definitions found but not usable in MathJax (e.g. `\def` with delimited parameters). */
  skipped: string[];
}

const DEFINERS = new Set(['newcommand', 'renewcommand', 'providecommand', 'DeclareRobustCommand', 'DeclareMathOperator', 'def', 'gdef']);

/**
 * Macro definitions MathJax can use, read from preamble text: `\newcommand` (and `\renew…`,
 * `\provide…`, `\DeclareRobustCommand`) with arguments and an optional default, `\DeclareMathOperator`
 * (starred too) and undelimited `\def`. Later definitions win, as in TeX.
 */
export function macrosFromPreamble(tex: string): PreambleMacros {
  const macros: Macros = {};
  const skipped: string[] = [];
  const r = new TexReader(stripTexComments(tex));
  while (!r.done) {
    if (r.s[r.i] !== '\\') {
      r.i++;
      continue;
    }
    const start = r.i;
    const cs = r.controlSequence();
    if (!cs || !DEFINERS.has(cs)) continue;
    const star = r.star();
    if (cs === 'DeclareMathOperator') {
      const name = r.macroName();
      const body = r.group();
      if (name && body !== null) macros[name] = `\\operatorname${star ? '*' : ''}{${body}}`;
      continue;
    }
    if (cs === 'def' || cs === 'gdef') {
      const name = r.controlSequence();
      if (!name || !/^[A-Za-z]+$/.test(name)) continue;
      // Parameters before the body: only plain #1#2… can be used.
      const paramStart = r.i;
      while (!r.done && r.s[r.i] !== '{') r.i++;
      const params = r.s.slice(paramStart, r.i).replace(/\s/g, '');
      const body = r.group();
      if (body === null) continue;
      if (params === '') macros[name] = body.trim();
      else if (/^(#\d)+$/.test(params) && params === Array.from({ length: params.length / 2 }, (_, k) => `#${k + 1}`).join('')) {
        macros[name] = [body.trim(), params.length / 2];
      } else skipped.push(r.s.slice(start, r.i).trim());
      continue;
    }
    const name = r.macroName();
    if (!name) continue;
    const n = r.optional();
    const fallback = n !== null ? r.optional() : null;
    const body = r.group();
    if (body === null) continue;
    const nargs = n === null ? 0 : Number(n.trim());
    if (!Number.isInteger(nargs) || nargs < 0 || nargs > 9) {
      skipped.push(r.s.slice(start, r.i).trim());
      continue;
    }
    if (cs === 'providecommand' && name in macros) continue;
    macros[name] = nargs === 0 ? body.trim() : fallback !== null ? [body.trim(), nargs, fallback] : [body.trim(), nargs];
  }
  return { macros, skipped };
}

/** The macros equations use: the project's preamble, then the deck's own (which win). */
export function effectiveMacros(deckMacros: Macros, projectMacros: Macros | undefined): Macros {
  return projectMacros ? { ...projectMacros, ...deckMacros } : deckMacros;
}
