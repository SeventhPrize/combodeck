// Spike S2: inline MathJax math inside a TipTap text box.
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useState } from 'react';
import { nextFrames } from './harness.ts';
import { InlineMath } from '../text/mathNodes.tsx';
import { fontFilesLoaded, loadPreamble, renderUncached } from '../text/mathjax.ts';

const PREAMBLE = String.raw`\newcommand{\norm}[1]{\left\lVert #1 \right\rVert} \DeclareMathOperator{\Tr}{Tr}`;

/** Typical slide math, used for timing. */
const TIMING_SET = [
  'x',
  String.raw`x^2 + y^2 = z^2`,
  String.raw`\frac{a}{b}`,
  String.raw`\sum_{i=1}^n x_i`,
  String.raw`\int_0^1 f(x)\,dx`,
  String.raw`\mathbb{E}[X] = \mu`,
  String.raw`\theta^\star = \operatorname*{arg\,min}_\theta \mathcal{L}(\theta)`,
  String.raw`\nabla_\theta \ell(f_\theta(x), y)`,
  String.raw`\mathbf{A}\mathbf{x} = \mathbf{b}`,
  String.raw`\Pr(Y=1 \mid X) = \sigma(w^\top x)`,
  String.raw`\lVert x \rVert_2 \le 1`,
  String.raw`\begin{pmatrix} a & b \\ c & d \end{pmatrix}`,
  String.raw`\mathcal{O}(n \log n)`,
  String.raw`\alpha, \beta, \gamma, \delta, \epsilon`,
  String.raw`\max_{x \in \mathcal{X}} c^\top x \text{ s.t. } Ax \le b`,
  String.raw`\lim_{n\to\infty} \left(1 + \frac{1}{n}\right)^n = e`,
  String.raw`p(\theta \mid \mathcal{D}) \propto p(\mathcal{D} \mid \theta)\, p(\theta)`,
  String.raw`\hat{y} = \operatorname{softmax}(W h + b)`,
  String.raw`\mathbb{R}^{d \times d}`,
  String.raw`\sqrt{\frac{1}{n}\sum_i (x_i - \bar{x})^2}`,
];

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? NaN;
}

export function SpikeS2() {
  const [ready, setReady] = useState<{ coldMs: number; preambleError: boolean } | null>(null);
  const editor = useEditor({
    extensions: [StarterKit, InlineMath],
    content: '<p>Inline math test: </p>',
  });

  useEffect(() => {
    const t0 = performance.now();
    void loadPreamble(PREAMBLE).then((r) => setReady({ coldMs: performance.now() - t0, preambleError: r.error }));
  }, []);

  useEffect(() => {
    if (!editor) return;
    const box = () => document.querySelector('.s2-box .ProseMirror');
    window.__spike = {
      ready: async () => {
        while (!document.querySelector('[data-s2-ready="true"]')) await new Promise((r) => setTimeout(r, 50));
        return true;
      },
      focusEnd: () => editor.commands.focus('end'),
      insertMath: (latex: string) =>
        editor.chain().focus('end').insertContent([{ type: 'text', text: ' and ' }, { type: 'inlineMath', attrs: { latex } }]).run(),
      mathNodes: () =>
        [...document.querySelectorAll<HTMLElement>('.s2-box .math-node')].map((el) => ({
          latex: el.dataset['latex'],
          rendered: el.dataset['rendered'],
          error: el.classList.contains('error'),
        })),
      waitMath: async () => {
        for (let i = 0; i < 100; i++) {
          const nodes = [...document.querySelectorAll<HTMLElement>('.s2-box .math-node')];
          if (nodes.every((n) => n.dataset['rendered'] === 'true')) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        await nextFrames();
        return true;
      },
      measureBaseline: () => {
        const root = box();
        if (!root) return null;
        // Plain-text baseline: top of the last "x" character's line box + the font's ascent.
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let lastX: { node: Text; offset: number } | null = null;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = n as Text;
          const i = t.data.lastIndexOf('x');
          if (i >= 0) lastX = { node: t, offset: i };
        }
        if (!lastX) return null;
        const range = document.createRange();
        range.setStart(lastX.node, lastX.offset);
        range.setEnd(lastX.node, lastX.offset + 1);
        const r = range.getBoundingClientRect();
        const style = getComputedStyle(lastX.node.parentElement ?? root);
        const ctx = document.createElement('canvas').getContext('2d');
        if (!ctx) return null;
        ctx.font = `${style.fontSize} ${style.fontFamily}`;
        const m = ctx.measureText('x');
        const textBaseline = r.top + m.fontBoundingBoxAscent;
        const fontPx = parseFloat(style.fontSize);
        const out: Record<string, number | null> = { fontPx, textBaseline };
        const xNode = root.querySelector('.math-node[data-latex="x"] [data-mml-node="mi"]');
        out['mathXInkBottomMinusBaseline'] = xNode ? xNode.getBoundingClientRect().bottom - textBaseline : null;
        const fracNode = [...root.querySelectorAll<HTMLElement>('.math-node')].find(
          (el) => el.dataset['latex'] === String.raw`\frac{a}{b}`,
        );
        const bar = fracNode?.querySelector('[data-mml-node="mfrac"] rect') ?? null;
        // Baseline of the fraction's own line: the text node right after it (" and ").
        let wrapper: HTMLElement | null | undefined = fracNode;
        while (wrapper?.parentElement && wrapper.parentElement.tagName !== 'P') wrapper = wrapper.parentElement;
        const after = wrapper?.nextSibling;
        if (bar && after instanceof Text && after.length > 2) {
          const ar = document.createRange();
          ar.setStart(after, 1);
          ar.setEnd(after, 2);
          const lineBaseline = ar.getBoundingClientRect().top + m.fontBoundingBoxAscent;
          const br = bar.getBoundingClientRect();
          const axis = lineBaseline - 0.25 * fontPx; // math axis ≈ 0.25 em above the baseline
          out['fracBarCenterMinusAxis'] = br.top + br.height / 2 - axis;
        } else out['fracBarCenterMinusAxis'] = null;
        return out;
      },
      timing: async () => {
        const warm: number[] = [];
        for (let pass = 0; pass < 3; pass++) {
          for (const latex of TIMING_SET) warm.push((await renderUncached(latex)).ms);
        }
        return {
          coldFirstRenderMs: ready?.coldMs ?? null,
          expressions: TIMING_SET.length * 3,
          medianMs: percentile(warm, 0.5),
          p95Ms: percentile(warm, 0.95),
          maxMs: Math.max(...warm),
        };
      },
      mathCenter: (index: number) => {
        const el = document.querySelectorAll('.s2-box .math-node .math-render')[index];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      },
      popoverState: () => {
        const pop = document.querySelector('.math-popover');
        const ta = pop?.querySelector('textarea');
        return {
          open: pop !== null,
          value: ta?.value ?? null,
          focused: document.activeElement === ta,
          previewHasSvg: pop?.querySelector('.math-preview svg') !== null && pop !== null,
        };
      },
      fontLoads: () => fontFilesLoaded(),
    };
    return () => {
      delete window.__spike;
    };
  }, [editor, ready]);

  return (
    <div className="spike-s2" data-s2-ready={ready ? 'true' : 'false'}>
      <div className="spike-toolbar">
        <strong>Spike S2</strong>
        <span>Type math between dollar signs; click an equation to edit its source.</span>
        {ready && (
          <span>
            MathJax ready in {ready.coldMs.toFixed(0)} ms{ready.preambleError ? ' (preamble error!)' : ''}
          </span>
        )}
      </div>
      <div className="s2-page">
        <div className="textbox s2-box">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
