/**
 * The Equations guide, as slides: one task per slide, on the built-in layout Title, Text and
 * Sidebar (decision 0053). The text box explains the task, an example below it can be clicked and
 * changed, and the sidebar lists the steps to try. `pnpm sandbox guide-equations` builds it in
 * ~/combodeck-sandbox/guide-equations and opens it. The same material, as a page to read, is
 * `docs/guide/equations.md`.
 */
export const title = 'Equations in ComboDeck';
export const deckName = 'equations.combodeck';

/** Where the text box starts on a 960 × 540 slide: Title, Text and Sidebar, and the other layouts (layouts.ts). */
const TEXT_TOP = 88;
const BODY_TOP = 127;
const LEFT = 48;
const MAIN_WIDTH = 507;

/** The command script that fills the deck. */
export function steps() {
  const s = [];
  const run = (command, args) => s.push({ command, args });
  const update = (slide, id, props) => run('object.update', { slide, id, props });
  let last;

  /**
   * A slide on the Title, Text and Sidebar layout. `text` fills the text box, which is cut to
   * `textHeight` so that an example fits below it; `steps` fill the sidebar under the heading
   * `head`, and `note` follows them. Returns where an example can start.
   */
  const page = (id, { heading, text, textHeight = 80, head = 'Try it', steps: list, note }) => {
    run('slide.add', { id, layout: 'titleSidebar', ...(last ? { after: last } : {}) });
    last = id;
    update(id, `${id}-title`, { content: heading, style: { fontFamily: 'heading', fontSize: 28, bold: true, color: 'accent1' } });
    update(id, `${id}-text`, { content: text, height: textHeight });
    const sidebar = [`**${head}**`, list.map((step, i) => `${i + 1}. ${step}`).join('\n'), ...(note ? [note] : [])];
    update(id, `${id}-sidebar`, { content: sidebar.join('\n') });
    return TEXT_TOP + textHeight + 16;
  };
  /** An example to click and change: a white card with a thin border. */
  const example = (slide, id, y, content, height = 60) =>
    run('object.add', {
      slide,
      object: {
        type: 'text',
        id,
        name: 'Example',
        x: LEFT,
        y,
        width: MAIN_WIDTH,
        height,
        stroke: { color: 'muted', width: 1 },
        padding: { top: 12, right: 14, bottom: 12, left: 14 },
        style: { fontSize: 20, lineHeight: 1.4 },
        content,
      },
    });

  // The deck's own macros, used on the Macros slide.
  run('deck.setMacros', { macros: { R: '\\mathbb{R}', norm: ['\\left\\lVert #1 \\right\\rVert', 1] } });

  // ================================================================ Cover
  let y = page('cover', {
    heading: 'Equations',
    text: 'ComboDeck draws TeX math in text boxes and table cells as you type.',
    textHeight: 56,
    head: 'How to use this guide',
    steps: [
      'Each slide walks through one task.',
      'The examples on the left are real equations. Click them and change them.',
      'The steps on the right say what to try on the examples.',
      'This deck is your own copy, so you can change anything in it.',
    ],
  });
  example('cover', 'cover-eq', y, '$$\\hat\\beta = (X^\\top X)^{-1} X^\\top y$$', 80);

  // ================================================================ 1 · Type math
  y = page('type', {
    heading: 'Type math as you write',
    text: 'Type TeX between dollar signs, the same way as in LaTeX. The equation appears when you type the closing dollar sign.',
    steps: [
      'Double-click the example text box to edit its text.',
      'Click at the end of the sentence and type `$x^2$`.',
      'Type `It costs $5 and $10.` The dollar signs stay as text, because the second dollar sign follows a space.',
      'Press Escape to stop editing the text box.',
    ],
  });
  example('type', 'type-ex', y, 'The loss $L(\\theta) = \\frac{1}{n}\\sum_i \\ell_i(\\theta)$ falls as training runs.', 70);

  // ================================================================ 2 · Insert from the ribbon
  page('insert', {
    heading: 'Insert an equation from the ribbon',
    text: '**Equation** on the **Insert** tab makes a new equation and opens the equation editor. In the equation editor, you type the TeX source and see a preview.\n\nThe shortcut is **Ctrl+Shift+4**, the key with the dollar sign.',
    textHeight: 150,
    steps: [
      'Click an empty part of the slide, so that nothing is selected.',
      'On the **Insert** tab, click **Equation**. A new text box appears in the middle of the slide, with the equation editor under it.',
      'Type `e^{i\\pi} + 1 = 0`. The preview shows the result as you type.',
      'Press Enter to apply the source. To cancel instead, press Escape.',
      'Double-click this slide\'s title and press Ctrl+Shift+4. While you edit text, the new equation goes in at the cursor.',
    ],
  });

  // ================================================================ 3 · Change an equation
  y = page('change', {
    heading: 'Change an equation',
    text: 'Each equation keeps its TeX source. To change an equation, edit its text box and click the equation.',
    steps: [
      'Double-click the example text box, then click the equation after the colon. The equation editor opens with the TeX source.',
      'Change `\\le` to `<`. The preview changes as you type.',
      'Press Enter to apply the change. Clicking outside the equation editor also applies it.',
      'Click the equation again, change the source, and press Escape. The equation keeps its old source.',
      'Move the cursor onto the equation with the arrow keys. The equation editor opens. To leave the equation, use the Left/Right arrow keys to navigate out of the equation editor.',
    ],
  });
  example('change', 'change-ex', y, 'For all vectors $u, v$: $|\\langle u, v \\rangle| \\le \\|u\\| \\|v\\|$.', 70);

  // ================================================================ 4 · Display equations
  y = page('display', {
    heading: 'Display equations',
    text: 'If a paragraph consists of an equation and nothing else, it will be centered and drawn in display style, the same way `$$...$$` displays in LaTeX.',
    textHeight: 100,
    steps: [
      'Double-click the example text box and click the middle equation.',
      'In the equation editor, tick **Keep this equation in the line of text**. The equation becomes smaller, like math inside a sentence.',
      'Untick the box to make it a display equation again.',
      'On a new line, type `$$\\int_0^1 x\\,dx$$`. A line that starts and ends with two dollar signs becomes a display equation.',
    ],
  });
  example('display', 'display-ex', y, 'The ridge estimate is\n\n$\\hat\\beta_\\lambda = (X^\\top X + \\lambda I)^{-1} X^\\top y$\n\nfor any $\\lambda > 0$.', 150);

  // ================================================================ 5 · Numbers and references
  y = page('numbers', {
    heading: 'Number equations and refer to them',
    text: 'A display equation with `\\label{…}` gets a number label. To show that number in text, type `\\eqref{…}`.',
    steps: [
      'The example equation has the label `eq:mean`, so it is numbered (1).',
      'Double-click the example text box. At the end of the sentence, type `See \\eqref{eq:mean}.` The reference becomes (1) when you type the closing brace.',
      'Type `\\ref{eq:mean}` to show the number without parentheses.',
      'Click the equation and add `\\tag{*}` to its source. The equation shows (*) instead of (1), and the references change to match.',
      'Double-click a reference to edit it as text.',
    ],
    note: 'ComboDeck numbers equations in slide order. A reference to a label that no equation has shows ??.',
  });
  example('numbers', 'numbers-ex', y, '$$\\mathbb{E}[X] = \\sum_x x \\, p(x) \\label{eq:mean}$$\n\nEquation \\eqref{eq:mean} defines the mean.', 130);

  // ================================================================ 6 · Macros
  y = page('macros', {
    heading: 'Macros for the whole deck',
    text: 'A macro in the **Math macros** dialog works in every equation of the deck. This deck defines `\\R` and `\\norm`.',
    steps: [
      'On the **Insert** tab, click **Macros**. The **Math macros** dialog lists the deck\'s macros, one per line.',
      'Add the line `\\E = \\mathbb{E}` and click **OK**.',
      'Double-click the example text box and type `$\\E[X]$`.',
      'For a macro with arguments, put the number of arguments in brackets after its name: `\\norm[1] = \\left\\lVert #1 \\right\\rVert`.',
    ],
    note: 'To link macros from a LaTeX paper: put a `project.toml` that names the paper\'s preamble beside the deck. Add the LaTeX project folder in **File › Trusted Folders**.',
  });
  example('macros', 'macros-ex', y, 'For $x \\in \\R^n$, the length of $x$ is $\\norm{x}$.', 70);

  // ================================================================ 7 · Full LaTeX
  page('full', {
    heading: 'When MathJax cannot draw an equation',
    text: 'ComboDeck draws equations with MathJax, which covers LaTeX math and the AMS packages. For other packages, ComboDeck can compile an equation with the LaTeX installed on your computer.\n\nSkip this slide if you do not have LaTeX installed on your computer.',
    textHeight: 190,
    steps: [
      'On the **Insert** tab, click **Equation** and type `|x_n| \\le 1 \\quad \\emph{for every}\\ n`. MathJax does not know `\\emph`, the LaTeX command for emphasized text, so the equation editor says that MathJax cannot render it.',
      'Tick **Render with full LaTeX**. ComboDeck compiles the equation with LaTeX and shows the MathJax version until LaTeX finishes.',
      'For a command from another package, load the package in the paper\'s preamble, which `project.toml` names.',
      'For a TikZ picture or a LaTeX table, click **LaTeX** on the **Insert** tab instead. It makes a LaTeX box, which compiles a whole LaTeX snippet with the paper\'s preamble.',
    ],
  });

  // ================================================================ 8 · Quick reference
  run('slide.add', { id: 'keys', layout: 'title', after: last });
  update('keys', 'keys-title', { content: 'Quick reference', style: { fontFamily: 'heading', fontSize: 28, bold: true, color: 'accent1' } });
  run('object.add', {
    slide: 'keys',
    object: {
      type: 'table',
      id: 'keys-table',
      name: 'Quick reference',
      x: LEFT,
      y: BODY_TOP,
      width: 864,
      height: 288,
      columns: [{ width: 280 }, { width: 584 }],
      data: [
        ['To do this', 'Do this'],
        ['Write an equation in text', 'Type `$…$`.'],
        ['Write a display equation', 'Type `$$…$$` on a line of its own.'],
        ['Insert a new equation', 'Click **Insert › Equation**, or press Ctrl+Shift+4.'],
        ['Change an equation', 'Double-click its text box, then click the equation.'],
        ['Number an equation', 'Add `\\label{key}` to a display equation.'],
        ['Refer to an equation', 'Type `\\eqref{key}`, or `\\ref{key}` for the number alone.'],
        ['Define macros for the deck', 'Click **Insert › Macros**.'],
        ['Use a command that MathJax lacks', 'Tick **Render with full LaTeX** in the equation editor.'],
      ],
      style: { fontSize: 16, headerRow: true, borders: 'horizontal' },
    },
  });
  return s;
}
