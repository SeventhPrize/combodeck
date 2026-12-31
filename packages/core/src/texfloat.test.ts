import { describe, expect, it } from 'vitest';
import { LatexFloatSchema } from './schema.ts';
import { auxNumber, expandInputs, findFloat, floatDocument, maskComments, paperLabels, paperParts, paperRegions, stripCaptions } from './texfloat.ts';

const PAPER = String.raw`\documentclass{article}
\usepackage{graphicx}
\begin{document}
Text before. % a comment with \label{nope}
\begin{figure}[t]
  \centering
  \begin{minipage}{0.4\linewidth}\includegraphics{a}\end{minipage}
  \caption{Loss curves.\label{fig:loss}}
\end{figure}
% combodeck:begin ablation
\begin{table}[h]
\caption[Short]{Ablation {with} braces}\label{tab:abl}
\begin{tabular}{ll}a & b\end{tabular}
\end{table}
% combodeck:end
\begin{lstlisting}[language=Python, label=lst:sgd]
x = 1  # 100% done
\end{lstlisting}
\begin{align}
a &= b \label{eq:ab}
\end{align}
\end{document}
`;

const AUX = String.raw`\relax
\newlabel{fig:loss}{{3}{5}{Loss curves}{figure.3}{}}
\newlabel{tab:abl}{{2.1}{6}}
\bibcite{smith}{4}
\@writefile{lof}{\contentsline}
`;

const float = (f: object) => LatexFloatSchema.parse(f);

describe('live LaTeX floats (decision 0025)', () => {
  it('finds floats by label, by region and in listings, ignoring comments', () => {
    const body = paperParts(PAPER)!.body;
    const fig = findFloat(body, { label: 'fig:loss' })!;
    expect(fig.env).toBe('figure');
    expect(fig.source).toMatch(/^\\begin\{figure\}\[t\][\s\S]*\\end\{figure\}$/);
    expect(findFloat(body, { region: 'ablation' })).toMatchObject({ env: 'table' });
    expect(findFloat(body, { label: 'lst:sgd' })).toMatchObject({ env: 'lstlisting' });
    expect(findFloat(body, { label: 'eq:ab' })).toMatchObject({ env: 'align' });
    expect(findFloat(body, { label: 'nope' })).toBeNull();
    expect(paperLabels(body).map((l) => l.label)).toEqual(['fig:loss', 'tab:abl', 'eq:ab']);
    expect(paperLabels(body)[0]).toMatchObject({ env: 'figure', caption: 'Loss curves.' });
    expect(paperRegions(body)).toEqual(['ablation']);
    expect(maskComments('a % b\n\\% c')).toBe('a    \n\\% c');
  });

  it('strips captions with nested braces and reads numbers from the aux', () => {
    const table = findFloat(paperParts(PAPER)!.body, { region: 'ablation' })!.source;
    expect(stripCaptions(table)).not.toMatch(/caption|Ablation/);
    expect(stripCaptions(table)).toContain('\\label{tab:abl}');
    expect(auxNumber(AUX, 'fig:loss')).toBe('3');
    expect(auxNumber(AUX, 'tab:abl')).toBe('2.1');
    expect(auxNumber(AUX, 'eq:none')).toBeUndefined();
  });

  it('builds a document with the paper preamble, its numbers and preview cropping', () => {
    const parts = paperParts(PAPER)!;
    const fig = findFloat(parts.body, { label: 'fig:loss' })!;
    const doc = floatDocument({ preamble: parts.preamble, source: fig.source, env: fig.env, float: float({ label: 'fig:loss' }), aux: AUX });
    expect(doc.tex).toMatch(/^\\documentclass\{article\}/);
    expect(doc.tex).toContain('\\usepackage[active,tightpage,floats]{preview}');
    expect(doc.tex).toContain('\\expandafter\\def\\csname thefigure\\endcsname{3}');
    expect(doc.tex).toContain('\\bibcite{smith}{4}');
    expect(doc.tex).not.toContain('@writefile');
    expect(doc.tex).not.toContain('\\begin{preview}'); // a float: preview crops it by itself
    expect(doc.tex.split('\n')[doc.sourceLine - 1]).toBe('\\begin{figure}[t]');
    // A region takes its number from the label inside; an equation is wrapped in a preview.
    const tab = findFloat(parts.body, { region: 'ablation' })!;
    expect(floatDocument({ preamble: parts.preamble, source: tab.source, env: tab.env, float: float({ region: 'ablation', caption: false }), aux: AUX }).tex).toContain('thetable\\endcsname{2.1}');
    const eq = findFloat(parts.body, { label: 'eq:ab' })!;
    const eqDoc = floatDocument({ preamble: parts.preamble, source: eq.source, env: eq.env, float: float({ label: 'eq:ab', width: 'box' }), boxWidth: 302 });
    expect(eqDoc.tex).toContain('\\begin{preview}');
    expect(eqDoc.tex).toContain('\\setlength\\textwidth{300bp}');
  });

  it('expands \\input files', async () => {
    const files: Record<string, string> = { 'sec/intro': 'Intro \\input{deep}', deep: 'DEEP' };
    expect(await expandInputs('A \\input{sec/intro} B % \\input{gone}', async (n) => files[n])).toBe('A Intro DEEP B % \\input{gone}');
  });

  it('requires a label or a region', () => {
    expect(LatexFloatSchema.safeParse({}).success).toBe(false);
    expect(LatexFloatSchema.safeParse({ label: 'a', region: 'b' }).success).toBe(false);
  });
});
