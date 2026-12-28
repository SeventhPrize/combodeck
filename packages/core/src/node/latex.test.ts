import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mathLatexSource } from '../latex.ts';
import { compileLatex, svgDepth, svgTag } from './latex.ts';

// Real compiles need a TeX installation and poppler's pdftocairo; skipped where they are missing.
const has = (cmd: string, arg: string) => spawnSync(cmd, [arg], { timeout: 30_000 }).status === 0;
const hasTex = has('pdflatex', '--version') && has('pdftocairo', '-v');

describe.skipIf(!hasTex)('compiling LaTeX boxes', () => {
  let cache = '';
  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'combodeck-latex-cache-'));
    process.env['COMBODECK_CACHE'] = cache;
  });
  afterAll(async () => {
    delete process.env['COMBODECK_CACHE'];
    await rm(cache, { recursive: true, force: true });
  });

  it('renders to a tagged, cropped SVG and caches it', async () => {
    const r = await compileLatex({ source: '$\\R^n$', preamble: '\\newcommand{\\R}{\\mathbb{R}}' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cached).toBe(false);
    expect(svgTag(r.svg)).toBe(r.hash);
    expect(r.width).toBeGreaterThan(5);
    expect(r.width).toBeLessThan(60); // cropped to the content
    const again = await compileLatex({ source: '$\\R^n$', preamble: '\\newcommand{\\R}{\\mathbb{R}}' });
    expect(again).toMatchObject({ ok: true, cached: true, hash: r.hash });
  }, 120_000);

  it('never runs a program, whatever the source asks (v1 review)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'combodeck-latex-escape-'));
    const marker = join(dir, 'ran.txt').replace(/\\/g, '/');
    try {
      const r = await compileLatex({ source: `\\immediate\\write18{echo ran> ${marker}}x` });
      expect(r.ok).toBe(true);
      expect(existsSync(marker)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it('reports errors on the line of the source', async () => {
    const r = await compileLatex({ source: 'fine\n\\nosuchmacro' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.message).toContain('Undefined control sequence');
    expect(r.error.line).toBe(2);
  }, 120_000);

  it('measures the baseline depth of an equation', async () => {
    const r = await compileLatex({ source: mathLatexSource('y_{k}^2', false), border: '0pt' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.depth).toBeGreaterThan(0.5); // the subscript hangs below the baseline
    expect(r.depth).toBeLessThan(r.height);
    expect(svgDepth(r.svg)).toBe(r.depth);
  }, 120_000);

  it('fails at once (no install prompt) on a missing package', async () => {
    const start = Date.now();
    const r = await compileLatex({ source: 'x', boxPreamble: '\\usepackage{combodecknosuchpackage}' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('combodecknosuchpackage.sty');
    expect(Date.now() - start).toBeLessThan(60_000);
  }, 120_000);
});

describe.skipIf(!hasTex)('compiling live LaTeX floats (decision 0025)', () => {
  let work = '';
  beforeAll(async () => {
    work = await mkdtemp(join(tmpdir(), 'combodeck-float-'));
    process.env['COMBODECK_CACHE'] = join(work, 'cache');
  });
  afterAll(async () => {
    delete process.env['COMBODECK_CACHE'];
    await rm(work, { recursive: true, force: true });
  });

  it('renders a float of the paper with the number the paper gives it', async () => {
    const { writeFile } = await import('node:fs/promises');
    const { floatLatexOptions } = await import('./index.ts');
    const paper = String.raw`\documentclass{article}
\begin{document}
\begin{table}[t]\centering
\caption{Results}\label{tab:res}
\begin{tabular}{lr}SGD & 0.91\\ Adam & 0.95\end{tabular}
\end{table}
\end{document}
`;
    await writeFile(join(work, 'main.tex'), paper);
    const project = { status: 'ok' as const, macros: {}, preamble: '', references: {}, citeStyle: 'numeric', files: [], warnings: [], paper: { root: join(work, 'main.tex'), text: paper, aux: '\\newlabel{tab:res}{{7}{1}}\n' } };
    const box = { type: 'latex' as const, id: 'f', x: 0, y: 0, width: 300, height: 100, rotation: 0, opacity: 1, source: '', scale: 1, float: { label: 'tab:res', caption: true, width: 'paper' as const } };
    const f = floatLatexOptions(box as never, project as never, { source: '' });
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    const r = await compileLatex(f.opts);
    expect(r.ok, r.ok ? '' : r.error.message).toBe(true);
    if (!r.ok) return;
    // The table is about as wide as its tabular, not the page; the caption says Table 7.
    expect(r.width).toBeLessThan(400);
    expect(r.svg).toContain('<svg');
  }, 120_000);
});
