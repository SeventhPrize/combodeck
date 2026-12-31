/**
 * LaTeX boxes (SCOPE §6.3, decision 0014), the pure part: the document a box compiles as, its
 * cache key, the size of a render, and the error a log reports. Compiling is `core/node`'s job.
 */

/** Packages every LaTeX box has, before the project preamble. */
export const LATEX_BASE_PACKAGES = ['amsmath', 'amssymb'];

export interface LatexDocument {
  tex: string;
  /** Line of `tex` (1-based) where the box's source starts, to report errors in its terms. */
  sourceLine: number;
}

/**
 * The document a box compiles as: `standalone` (cropped to the content, `varwidth` so paragraphs,
 * lists and display math work), the base packages, the project preamble, the box's own preamble
 * lines, then its source.
 */
export function latexDocument(source: string, projectPreamble = '', boxPreamble = '', border = '1pt'): LatexDocument {
  const head = [
    `\\documentclass[varwidth,border=${border}]{standalone}`,
    ...LATEX_BASE_PACKAGES.map((p) => `\\usepackage{${p}}`),
    projectPreamble.trimEnd(),
    boxPreamble.trimEnd(),
    '\\begin{document}',
  ]
    .filter((l) => l !== '')
    .join('\n');
  const sourceLine = head.split('\n').length + 1;
  return { tex: `${head}\n${source.replace(/\s+$/, '')}\n\\end{document}\n`, sourceLine };
}

const TAGS = /\\tag(\*?)\{([^{}]*)\}/g;

/**
 * A display equation's number taken out of its TeX: amsmath allows `\tag` only in display
 * environments, and a full-LaTeX equation is set in a box, so its one `\tag{n}` (a label becomes
 * one, decision 0021) is drawn beside the render instead. `tag` is what shows: `(n)`, or the text of
 * `\tag*{…}` as written. Several tags (rows of an `align`) are left in place: such an equation
 * cannot be set in a box, so it shows with MathJax.
 */
export function splitTag(latex: string): { body: string; tag: string | null } {
  const found = [...latex.matchAll(TAGS)];
  if (found.length !== 1) return { body: latex, tag: null };
  const [, star, text] = found[0]!;
  return { body: latex.replace(TAGS, ''), tag: star ? text! : `(${text})` };
}

/**
 * The source that renders one equation with full LaTeX (the per-equation fallback): the formula in
 * a box whose depth is written to the log, so the render can sit on the text's baseline. A display
 * equation's number is left out (`splitTag`).
 */
export function mathLatexSource(latex: string, display: boolean): string {
  const body = display ? splitTag(latex).body : latex;
  return `\\sbox0{$${display ? '\\displaystyle ' : ''}${body}$}\\typeout{combodeck-depth=\\the\\dp0}\\usebox0`;
}

/** The depth a math render's log reported (points), if any. */
export function logDepth(log: string): number | undefined {
  const m = /combodeck-depth=([\d.]+)pt/.exec(log);
  return m ? Number(m[1]) : undefined;
}

/** Width and height (points) of an SVG from its root attributes (`12.5pt`, or unitless = px at 96/in). */
export function svgSize(svg: string): { width: number; height: number } | null {
  const root = /<svg\b[^>]*>/.exec(svg)?.[0];
  if (!root) return null;
  const len = (name: string): number | null => {
    const m = new RegExp(`\\b${name}="([\\d.]+)(pt|px|)"`).exec(root);
    if (!m) return null;
    const v = Number(m[1]);
    return m[2] === 'pt' ? v : (v * 72) / 96;
  };
  const width = len('width');
  const height = len('height');
  if (width !== null && height !== null) return { width, height };
  const vb = /\bviewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"/.exec(root);
  return vb ? { width: Number(vb[1]), height: Number(vb[2]) } : null;
}

export interface LatexError {
  /** The first error, e.g. "Undefined control sequence." */
  message: string;
  /** Line in the box's source (1-based), when the error is there. */
  line?: number;
  /** A few log lines around the error. */
  excerpt: string;
}

/** The first error in a LaTeX log (run with `-file-line-error`), in terms of the box's source. */
export function latexLogError(log: string, sourceLine: number): LatexError {
  const lines = log.split(/\r?\n/);
  let at = lines.findIndex((l) => /^(?:.*?\.tex:\d+:|!) /.test(l));
  if (at < 0) at = lines.findIndex((l) => /Emergency stop|Fatal error/.test(l));
  if (at < 0) return { message: 'LaTeX failed (see the log)', excerpt: lines.slice(-12).join('\n').trim() };
  const first = lines[at]!;
  const fileLine = /^(?:.*?\.tex):(\d+): (.*)$/.exec(first);
  const message = (fileLine ? fileLine[2]! : first.replace(/^! /, '')).trim();
  let docLine = fileLine ? Number(fileLine[1]) : undefined;
  // Classic `! …` errors give the line as `l.<n> …` below.
  if (docLine === undefined) {
    const l = lines.slice(at, at + 12).find((x) => /^l\.\d+/.test(x));
    if (l) docLine = Number(/^l\.(\d+)/.exec(l)![1]);
  }
  const line = docLine !== undefined && docLine >= sourceLine ? docLine - sourceLine + 1 : undefined;
  return { message, ...(line !== undefined ? { line } : {}), excerpt: lines.slice(at, at + 6).join('\n').trim() };
}
