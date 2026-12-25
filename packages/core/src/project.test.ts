import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatMacros, parseMacros } from './macros.ts';
import { findProjectFile, loadProject, PROJECT_SNAPSHOT, saveCitedReferences } from './node/index.ts';
import { effectiveMacros, macrosFromPreamble, parseProject, stripTexComments } from './project.ts';

describe('project.toml', () => {
  it('parses paths (string or list), engine and defaults', () => {
    const r = parseProject('tex_root = "../paper/main.tex"\npreamble = "../paper/macros.tex"\nbib = ["a.bib", "b.bib"]\nengine = "lualatex"\n');
    expect(r).toMatchObject({ ok: true, project: { preamble: ['../paper/macros.tex'], bib: ['a.bib', 'b.bib'], engine: 'lualatex', cite_style: 'author-year-footer', shell_escape: false } });
  });

  it('reports TOML and schema errors', () => {
    expect(parseProject('engine = ').ok).toBe(false);
    const bad = parseProject('engine = "tectonic"');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('engine');
  });
});

describe('preamble macros', () => {
  it('reads \\newcommand, \\DeclareMathOperator and \\def', () => {
    const tex = String.raw`
      \usepackage{amsmath} % \newcommand{\ignored}{x}
      \newcommand{\R}{\mathbb{R}}
      \newcommand\E{\mathbb{E}}
      \renewcommand{\vec}[1]{\boldsymbol{#1}}
      \newcommand{\norm}[2][2]{\left\lVert #2 \right\rVert_{#1}}
      \providecommand{\R}{\mathrm{R}}
      \DeclareMathOperator*{\argmin}{arg\,min}
      \DeclareMathOperator{\tr}{tr}
      \def\eps{\varepsilon}
      \def\pair#1#2{\langle #1, #2 \rangle}
      \def\weird#1.{#1}
    `;
    const { macros, skipped } = macrosFromPreamble(tex);
    expect(macros).toEqual({
      R: '\\mathbb{R}',
      E: '\\mathbb{E}',
      vec: ['\\boldsymbol{#1}', 1],
      norm: ['\\left\\lVert #2 \\right\\rVert_{#1}', 2, '2'],
      argmin: '\\operatorname*{arg\\,min}',
      tr: '\\operatorname{tr}',
      eps: '\\varepsilon',
      pair: ['\\langle #1, #2 \\rangle', 2],
    });
    expect(skipped).toEqual(['\\def\\weird#1.{#1}']);
  });

  it('keeps escaped percent signs and nested braces', () => {
    expect(stripTexComments('a\\% b % c')).toBe('a\\% b ');
    expect(macrosFromPreamble('\\newcommand{\\pct}{5\\%}\\newcommand{\\set}[1]{\\{ #1 \\}}').macros).toEqual({ pct: '5\\%', set: ['\\{ #1 \\}', 1] });
  });

  it('lets the deck override the project', () => {
    expect(effectiveMacros({ R: '\\mathbf{R}' }, { R: '\\mathbb{R}', E: '\\mathbb{E}' })).toEqual({ R: '\\mathbf{R}', E: '\\mathbb{E}' });
  });

  it('round-trips optional-argument defaults in the macros dialog text', () => {
    const text = formatMacros({ norm: ['\\lVert #2 \\rVert_{#1}', 2, '2'] });
    expect(text).toBe('\\norm[2][2] = \\lVert #2 \\rVert_{#1}');
    expect(parseMacros(text)).toEqual({ ok: true, macros: { norm: ['\\lVert #2 \\rVert_{#1}', 2, '2'] } });
  });
});

describe('loading the project of a deck', () => {
  let tmp = '';
  afterEach(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('finds project.toml above the bundle, reads the preamble and keeps a copy in the bundle', async () => {
    tmp = await mkdtemp(join(tmpdir(), 'combodeck-project-'));
    const deck = join(tmp, 'talks', 'icml.combodeck');
    await mkdir(join(tmp, 'paper'), { recursive: true });
    await mkdir(deck, { recursive: true });
    await writeFile(join(tmp, 'project.toml'), 'preamble = ["paper/macros.tex", "paper/missing.tex"]\nbib = "paper/refs.bib"\n');
    await writeFile(join(tmp, 'paper', 'macros.tex'), '\\newcommand{\\R}{\\mathbb{R}}\n');
    await writeFile(join(tmp, 'paper', 'refs.bib'), '@article{a, title={T}}\n');
    expect(findProjectFile(deck, {})).toBe(join(tmp, 'project.toml'));
    const loaded = await loadProject(deck, {});
    expect(loaded.status).toBe('ok');
    expect(loaded.macros).toEqual({ R: '\\mathbb{R}' });
    expect(loaded.references['a']).toEqual({ type: 'article', fields: { title: 'T' } });
    expect(loaded.warnings).toEqual(['paper/missing.tex: not found']);
    expect(loaded.files).toContain(join(tmp, 'paper', 'macros.tex'));
    expect(JSON.parse(await readFile(join(deck, PROJECT_SNAPSHOT), 'utf8'))).toEqual({ macros: { R: '\\mathbb{R}' }, citeStyle: 'author-year-footer', references: {} });
    // The entries the deck cites are kept with it.
    await saveCitedReferences(deck, loaded, ['a', 'nope']);
    expect(JSON.parse(await readFile(join(deck, PROJECT_SNAPSHOT), 'utf8')).references).toEqual({ a: { type: 'article', fields: { title: 'T' } } });
    // Without the project (the deck was copied elsewhere), the bundle's copy is used.
    await rm(join(tmp, 'project.toml'));
    expect(await loadProject(deck, {})).toMatchObject({ status: 'missing', macros: { R: '\\mathbb{R}' }, references: { a: { type: 'article' } } });
    // A deck that names its project file uses that one.
    await writeFile(join(tmp, 'paper', 'p.toml'), 'preamble = "macros.tex"\n');
    expect(await loadProject(deck, { project: '../../paper/p.toml' })).toMatchObject({ status: 'ok', path: join(tmp, 'paper', 'p.toml') });
  });
});
