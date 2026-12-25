/** Insert › Block: theorem-like blocks, proofs, algorithms and code listings (decision 0014). */
import { blockPreset, DEFAULT_TEXT_STYLE, type BlockKind } from '@combodeck/core';
import { dispatch, select, startEditing, useEditor } from '../editor/store.ts';
import { insertLatex } from '../latex/latexCommands.ts';
import { expectTyping } from '../editor/appCommands.ts';

const state = () => useEditor.getState();

/** Insert an empty block of `kind` and start typing in it (left empty, it goes away again). */
export function insertBlock(kind: BlockKind): string | null {
  const s = state();
  if (!s.currentSlideId) return null;
  const { width: W, height: H } = s.deck.slideSize;
  const preset = blockPreset(kind);
  const width = W * 0.7;
  const object = {
    type: 'text',
    x: (W - width) / 2,
    y: H * 0.3,
    width,
    height: 60,
    autoHeight: true,
    padding: preset.padding,
    style: { ...DEFAULT_TEXT_STYLE, ...preset.style },
    block: preset.block,
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: `Insert ${kind}` });
  if (!r) return null;
  startEditing(r.id, null, true);
  // Keys typed while the editor mounts go into the block, not nowhere.
  expectTyping(r.id);
  return r.id;
}

const SAMPLE_CODE = 'def gradient_descent(f, grad, x, lr=0.1, steps=100):\n    for _ in range(steps):\n        x = x - lr * grad(x)\n    return x\n';

/** Insert a code listing (Python sample) in the middle of the slide and select it. */
export function insertCode(source = SAMPLE_CODE, language = 'python'): string | null {
  const s = state();
  if (!s.currentSlideId) return null;
  const { width: W, height: H } = s.deck.slideSize;
  const width = W * 0.7;
  const object = { type: 'code', x: (W - width) / 2, y: H * 0.3, width, source, language };
  const r = dispatch<{ id: string }>('object.add', { slide: s.currentSlideId, object }, { label: 'Insert code' });
  if (!r) return null;
  select([r.id]);
  return r.id;
}

const ALGORITHMIC = String.raw`\begin{algorithmic}[1]
\Require $f$, step size $\eta > 0$
\State $x \gets x_0$
\For{$t = 1, \dots, T$}
  \State $x \gets x - \eta \nabla f(x)$
\EndFor
\State \Return $x$
\end{algorithmic}`;

/** Insert an algorithm typeset by LaTeX (`algpseudocode`), for the paper's exact look. */
export function insertLatexAlgorithm(): string | null {
  return insertLatex(ALGORITHMIC, '\\usepackage{algpseudocode}');
}
