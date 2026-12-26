/**
 * The Phase 2 test deck (M13–M24): one slide per feature area, each with the objects to try and a
 * panel of numbered checks. `pnpm sandbox 2` builds it in ~/combodeck-sandbox/phase-2 from the
 * files beside this script and opens it in the app.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

export const title = 'ComboDeck Phase 2 test deck';
export const deckName = 'phase-2.combodeck';

const PANEL = { x: 600, y: 20, width: 340, height: 500 };

/** Write the pictures the slides use into the deck's assets folder. */
export async function prepare({ deck }) {
  await writeFile(join(deck, 'assets', 'landscape.svg'), landscapeSvg());
  await writeFile(join(deck, 'assets', 'moving-bar.gif'), movingBarGif());
}

/** The command script that fills the deck. */
export function steps({ root }) {
  const s = [];
  const add = (slide, object) => s.push({ command: 'object.add', args: { slide, object } });
  let last;
  const slide = (id, opts = {}) => {
    s.push({ command: 'slide.add', args: { id, ...(last ? { after: last } : {}), ...opts } });
    last = id;
  };
  const section = (id, name) => s.push({ command: 'slide.setSection', args: { id, section: name } });
  const heading = (id, text) =>
    add(id, { type: 'text', id: `${id}-title`, x: 36, y: 24, width: 540, height: 40, style: { fontSize: 24, bold: true, fontFamily: 'heading', color: 'accent1' }, content: text });
  const panel = (id, md) =>
    add(id, {
      type: 'text',
      id: `${id}-checks`,
      name: 'Checks',
      ...PANEL,
      autoHeight: false,
      fill: 'light',
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 13, lineHeight: 1.3 },
      // A blank line between checks keeps them apart.
      content: md.replace(/\n(?=\*\*)/g, '\n\n'),
    });
  const text = (slideId, id, x, y, width, content, style = {}, extra = {}) =>
    add(slideId, { type: 'text', id, x, y, width, height: 30, style: { fontSize: 16, ...style }, content, ...extra });
  /** A content slide on the master: title, checks panel and its section. */
  const page = (id, head, checks, sectionName, opts = {}) => {
    slide(id, { parent: 'master', ...opts });
    if (sectionName) section(id, sectionName);
    heading(id, head);
    panel(id, checks);
  };

  // ---- Master: the footer every content slide shows (sections and fields, M16).
  slide('master', { hidden: true });
  add('master', {
    type: 'text',
    id: 'footer',
    x: 36,
    y: 2,
    width: 540,
    height: 20,
    style: { fontSize: 12, color: 'muted' },
    content: '{section} · slide {slideNumber} of {slideCount} · ComboDeck Phase 2 test deck',
  });

  // ---- Welcome
  page(
    'welcome',
    'ComboDeck Phase 2 test deck',
    [
      '**Sections of this deck**',
      '{agenda}',
      '**W.1** The list above is an agenda. It should list every section of the deck, with this slide\'s section at full strength and the others dimmed.',
      '**W.2** The line above each slide\'s title comes from the hidden slide named master. In the slide list, the master slide should carry a Hidden badge.',
    ].join('\n'),
    'Start here',
  );
  text(
    'welcome',
    'welcome-text',
    36,
    84,
    540,
    [
      'This deck is a copy made for testing, so change anything you like. AutoSave writes your changes into this copy and never into the repository.',
      '',
      'Each slide tests one milestone of Phase 2. The gray panel on the right of each slide lists the checks, numbered like **14.3**. Please quote those numbers when you send feedback.',
      '',
      'The sandbox folder that holds this deck also holds the files the slides use: `theme.json`, `project.toml`, `refs.bib`, `paper.tex`, `people.csv`, `results.json`, `results.tsv`, `plot.py`, `paste-me.md` and `structures.md`. Open them in a text editor when a check asks you to.',
      '',
      'To start again from a fresh copy, close the app and run `pnpm sandbox 2 --reset` in the repository folder.',
    ].join('\n'),
    { fontSize: 16 },
  );

  // ---- M13: feedback batch
  page(
    'm13-drawing',
    'M13 · Drawing, text in paths, web pictures',
    [
      '**13.1** Choose Insert › Rectangle and drag in the empty space at the bottom left of this slide. The rectangle should show while you drag, before you release the mouse. Try the oval, line and polygon tools the same way.',
      '**13.2** Double-click the orange block arrow and type a label. Then double-click the blue freeform shape and type a label in it as well. Each label should stay inside its shape.',
      '**13.3** Drag the code listing and the LaTeX box by their middles. Each one should move just as a rectangle does.',
      '**13.4** Open a web page with a picture in your browser, and drag the picture onto this slide. The picture should be copied into the deck, and its Picture panel should show the address it came from.',
    ].join('\n'),
    'M13 · Feedback batch',
  );
  add('m13-drawing', { type: 'shape', id: 'm13-arrow', kind: 'blockArrow', x: 40, y: 90, width: 220, height: 90, fill: 'accent2' });
  add('m13-drawing', {
    type: 'path',
    id: 'm13-freeform',
    closed: true,
    fill: '#cfe3f3',
    stroke: { color: 'accent1', width: 2 },
    points: [
      { x: 330, y: 92 },
      { x: 520, y: 110 },
      { x: 560, y: 190 },
      { x: 450, y: 230 },
      { x: 300, y: 200 },
    ],
  });
  add('m13-drawing', { type: 'code', id: 'm13-code', x: 40, y: 260, width: 240, language: 'python', fontSize: 13, lineNumbers: true, source: 'def step(w, g, lr=0.1):\n    return w - lr * g\n' });
  add('m13-drawing', {
    type: 'latex',
    id: 'm13-latex',
    x: 320,
    y: 260,
    width: 200,
    height: 90,
    scale: 1.5,
    preamble: '\\usepackage{tikz}',
    source: '\\begin{tikzpicture}\\draw[->, thick] (0,0) -- (2.5,0); \\draw[->, thick] (0,0) -- (0,1.2); \\draw[blue, thick] (0,0.1) .. controls (1,1.4) .. (2.4,0.3);\\end{tikzpicture}',
  });

  page(
    'm13-tables',
    'M13 · Table rules, column drag, slide list',
    [
      '**13.5** Click the table, then drag the line between its first and second columns. The first column should widen while the second one narrows, and the table should keep its overall width.',
      '**13.6** Click a cell in the first column and open the Table tab. Set Vertical lines to "Between columns", and then set Column lines to "Right side". Compare the result with a LaTeX column spec such as l|rr.',
      '**13.7** Select this slide in the slide list and choose Home › Child Slide twice. Each new child slide should appear after the earlier children of this slide, and the slide list should mark it as a child.',
      '**13.8** Delete the two child slides you made, or keep them for later checks.',
    ].join('\n'),
  );
  add('m13-tables', {
    type: 'table',
    id: 'm13-table',
    x: 40,
    y: 100,
    width: 480,
    height: 120,
    data: [
      ['Method', 'Accuracy', 'Time (s)'],
      ['SGD', '$0.882$', '41.2'],
      ['Adam', '$0.913$', '38.7'],
      ['Lion', '$0.907$', '35.1'],
    ],
  });

  // ---- M14: shapes and precision
  page(
    'm14-shapes',
    'M14 · Adjustable shapes and the pen',
    [
      '**14.1** Select the block arrow. Drag its yellow handles to change the thickness of the shaft and the length of the head. Then select the star and drag its yellow handle to change the inner radius.',
      '**14.2** Select the rectangle at the bottom left and drag one of its corner-rounding handles. Every corner should round together.',
      '**14.3** Select the zigzag shape and choose Edit points in its Path panel. Drag the rounding handle at one corner: only that corner should round.',
      '**14.4** Choose Insert › Pen. Click to place corner points, or press and drag to place a curved point with handles. Press Enter to finish the path, or click the first point to close it.',
    ].join('\n'),
    'M14 · Shapes and precision',
  );
  add('m14-shapes', { type: 'shape', id: 'm14-arrow', kind: 'blockArrow', x: 40, y: 90, width: 220, height: 100, fill: 'accent1' });
  add('m14-shapes', { type: 'shape', id: 'm14-star', kind: 'star', sides: 5, inner: 0.45, x: 300, y: 80, width: 130, height: 130, fill: 'accent5' });
  add('m14-shapes', { type: 'shape', id: 'm14-hex', kind: 'polygon', sides: 6, x: 460, y: 95, width: 100, height: 100, fill: 'accent3' });
  add('m14-shapes', { type: 'rect', id: 'm14-rect', x: 40, y: 260, width: 190, height: 120, fill: 'light', stroke: { color: 'accent1', width: 2 } });
  add('m14-shapes', {
    type: 'path',
    id: 'm14-zigzag',
    closed: true,
    fill: '#f6d6c2',
    stroke: { color: 'accent2', width: 2 },
    points: [
      { x: 280, y: 380 },
      { x: 320, y: 260 },
      { x: 370, y: 340 },
      { x: 420, y: 250 },
      { x: 470, y: 340 },
      { x: 540, y: 270 },
      { x: 540, y: 380 },
    ],
  });

  page(
    'm14-precision',
    'M14 · Repeating, isolating, measuring',
    [
      '**14.5** Select the small blue square and press Ctrl+D. Move the copy a little to the right and turn it with its rotation handle. Press Ctrl+D a few more times: each new copy should sit the same distance and angle from the one before.',
      '**14.6** Select the orange square, drag it down a little, and press F4 (Home › Again) twice. The square should move the same distance each time.',
      '**14.7** Select the green dot and choose Repeat on the Home tab. Ask for 3 rows and 5 columns with gaps of 6 pt. The copies should form a grid.',
      '**14.8** Double-click the group at the right. The rest of the slide should fade, and you can now select one shape inside the group. Press Escape to leave the group.',
      '**14.9** Choose View › Measure and drag between two shapes. The readout should show the length, the horizontal and vertical distances and the angle.',
    ].join('\n'),
  );
  add('m14-precision', { type: 'rect', id: 'm14-square', x: 40, y: 100, width: 50, height: 50, fill: 'accent1' });
  add('m14-precision', { type: 'rect', id: 'm14-move', x: 40, y: 200, width: 50, height: 50, fill: 'accent2' });
  add('m14-precision', { type: 'ellipse', id: 'm14-dot', x: 40, y: 300, width: 28, height: 28, fill: 'accent3' });
  add('m14-precision', { type: 'rect', id: 'm14-g-rect', x: 380, y: 110, width: 160, height: 100, fill: 'light', stroke: { color: 'accent1', width: 2 } });
  add('m14-precision', { type: 'ellipse', id: 'm14-g-oval', x: 420, y: 140, width: 80, height: 40, fill: 'accent6' });
  s.push({ command: 'object.group', args: { slide: 'm14-precision', ids: ['m14-g-rect', 'm14-g-oval'], id: 'm14-group', name: 'Group to isolate' } });

  // ---- M15: text and math
  page(
    'm15-text',
    'M15 · Fitting text, display math, pictures',
    [
      '**15.1** The left box shrinks its text when it overflows. Type more words into it: the text should get smaller to stay inside, and its Text box panel should say at what percentage the text is shown.',
      '**15.2** The middle box sizes its text to fill the box. Drag its handles: the text should grow and shrink with the box.',
      '**15.3** In the box at the right, an equation alone on its line is centered as display math, while the one inside a sentence stays inline. Type a new equation alone on a line to check this.',
      '**15.4** The picture uses Fit "Cover" and keeps the red sun in view. Make the picture box narrower, then change "Keep in view across" in its panel and watch which part stays.',
      '**15.5** Open `paste-me.md`, copy all of it, and paste it into a new text box. Bold, lists and math should arrive formatted.',
      '**15.6** Choose Theme… on the Design tab. The dialog should say that this deck follows `../theme.json`. Change accent1 in that file with a text editor: the blue on every slide should change.',
    ].join('\n'),
    'M15 · Text and math',
  );
  add('m15-text', {
    type: 'text',
    id: 'm15-shrink',
    x: 36,
    y: 84,
    width: 150,
    height: 150,
    autoHeight: false,
    autofit: 'shrink',
    fill: 'light',
    style: { fontSize: 18 },
    content: 'This box shrinks its text when the text overflows. Keep typing here to watch the words get smaller.',
  });
  add('m15-text', { type: 'text', id: 'm15-fit', x: 200, y: 84, width: 150, height: 150, autoHeight: false, autofit: 'fit', fill: 'light', verticalAlign: 'middle', style: { fontSize: 18, align: 'center' }, content: 'Fit me' });
  add('m15-text', {
    type: 'text',
    id: 'm15-math',
    x: 366,
    y: 84,
    width: 210,
    height: 150,
    style: { fontSize: 15 },
    content: 'Alone on its line:\n$x^2 + y^2 = r^2$\nInside a sentence, $a^2 + b^2$ stays inline.',
  });
  add('m15-text', { type: 'image', id: 'm15-cover', x: 36, y: 270, width: 330, height: 200, src: 'assets/landscape.svg', fit: 'cover', focus: { x: 0.85, y: 0.4 } });

  // ---- M16: beamer and TeX
  page(
    'm16-steps',
    'M16 · Build steps that restyle',
    [
      '**16.1** Select this slide and choose Slide Show › From Current Slide. Click twice: the first claim should dim, then the second should dim while the third turns the alert color. The slide number should stay the same for all three steps.',
      '**16.2** The words "line search" turn the alert color on the second step, because the alert mark in the text starts at step 2.',
      '**16.3** Select the second step in the slide list. Its slide panel lists the inherited objects: click the ⋯ beside the third claim and choose Dimmed, Alerted or Bolded, then check the third step too.',
      '**16.4** Choose File › Export › Handout. The PDF should hold only the last step of this frame.',
    ].join('\n'),
    'M16 · Beamer and TeX',
  );
  text('m16-steps', 'm16-claim1', 40, 110, 520, '1. Gradient descent needs a step size.', { fontSize: 22 });
  text('m16-steps', 'm16-claim2', 40, 170, 520, '2. A step that is too large diverges.', { fontSize: 22 });
  text('m16-steps', 'm16-claim3', 40, 230, 520, '3. A \\alert<2>{line search} picks the step for you.', { fontSize: 22 });
  slide('m16-steps-2', { parent: 'm16-steps' });
  s.push({ command: 'slide.restyle', args: { slide: 'm16-steps-2', ids: ['m16-claim1'], props: { opacity: 0.3 } } });
  slide('m16-steps-3', { parent: 'm16-steps-2' });
  s.push({ command: 'slide.restyle', args: { slide: 'm16-steps-3', ids: ['m16-claim2'], props: { opacity: 0.3 } } });
  s.push({ command: 'slide.restyle', args: { slide: 'm16-steps-3', ids: ['m16-claim3'], props: { alert: true } } });

  page(
    'm16-equations',
    'M16 · Equation numbers and citations',
    [
      '**16.5** The two labeled equations should be numbered (1) and (2), and the update rule should show its tag (GD). The sentence below them should read "Equation (2) is the gradient of (1)".',
      '**16.6** Double-click the first equation and change its label to eq:other. The references to it should turn into ??. Undo afterwards.',
      '**16.7** The citations use the APA style with notes: (Boyd & Vandenberghe, 2004, Chapter 9) and (see Knuth, 1984, p. 3). The slide\'s footer area should list the references it cites.',
      '**16.8** In `project.toml`, change cite_style to "vancouver" and save. The citations should become numbers, and the references box should list them in order. Change it back afterwards.',
    ].join('\n'),
  );
  text(
    'm16-equations',
    'm16-eqs',
    36,
    76,
    540,
    [
      'The loss and its gradient have labels, so they are numbered:',
      '$$L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} \\ell_i(\\theta) \\label{eq:loss}$$',
      '$$\\nabla L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} \\nabla \\ell_i(\\theta) \\label{eq:grad}$$',
      'The update rule has its own tag:',
      '$$\\theta_{t+1} = \\theta_t - \\eta \\nabla L(\\theta_t) \\tag{GD}$$',
      'Equation \\eqref{eq:grad} is the gradient of \\eqref{eq:loss}.',
    ].join('\n'),
    { fontSize: 16 },
  );
  text(
    'm16-equations',
    'm16-cites',
    36,
    330,
    540,
    'Gradient methods are classical \\cite[ch. 9]{boyd04}, and Adam \\cite{kingma15} adapts the step size. On typesetting, \\cite[see][p. 3]{knuth84}.',
    { fontSize: 15 },
  );
  add('m16-equations', { type: 'references', id: 'm16-refs', x: 36, y: 400, width: 540, height: 70, fontSize: 11 });

  page(
    'm16-sections',
    'M16 · Sections and cross-slide references',
    [
      '**16.9** The text on this slide refers to equation \\eqref{eq:loss} on the previous slide, and the number should match.',
      '**16.10** Select this slide. In the slide panel, type "Extra section" into Starts section. The footer of this slide and the agenda on the first slide should show the new section. Undo afterwards.',
      '**16.11** The slide list should show the section titles above the slides that start them.',
    ].join('\n'),
  );
  text('m16-sections', 'm16-xref', 36, 100, 540, 'The loss \\eqref{eq:loss} was defined on the previous slide, and its gradient is \\eqref{eq:grad}.', { fontSize: 20 });

  // ---- M17: Markdown structures and speaker notes
  page(
    'm17-markdown',
    'M17 · Markdown structures and notes',
    [
      '**17.1** Open `structures.md`, copy all of it, click an empty part of this slide, and paste. You should get a text box, a table, a Python code listing and a theorem block, stacked in a column.',
      '**17.2** Start editing a new text box and paste the same text. The first paragraph should go into the box, and the rest should arrive below it as objects.',
      '**17.3** Choose View › Notes. The notes pane under the slide should show this slide\'s speaker notes, with an equation. Edit them.',
      '**17.4** Choose File › Export › Notes. Each page of the PDF should show a slide with its notes below it.',
    ].join('\n'),
    'M17 · Markdown and notes',
  );
  s.push({
    command: 'slide.setNotes',
    args: { id: 'm17-markdown', notes: 'Remind the audience of the loss $L(\\theta) = \\frac{1}{n}\\sum_i \\ell_i(\\theta)$.\n- Pause after the table.\n- Mention that **notes** keep their formatting.' },
  });

  // ---- M18: named styles and symbols
  page(
    'm18-styles',
    'M18 · Named styles and symbols',
    [
      '**18.1** The two boxes at the top follow the named style "callout" from `theme.json`. Change its stroke color in that file and save: both boxes should change.',
      '**18.2** Change the fill of the left box in its panel. Its Style section should now say None, and the box should keep its look.',
      '**18.3** Select the right box, type a name under Named style, and press Save style. Then link the left box to the new style with the Named style menu.',
      '**18.4** The three cards are instances of the symbol "Card", each with its own name. Select one card and change its text in the Symbol panel: only that card should change.',
      '**18.5** Detach one card (Insert › Symbols › Detach), recolor its rectangle, select its pieces, and choose Insert › Symbols › Redefine › Card. All three cards should take the new color and keep their own names.',
      '**18.6** The code listing and the theorem heading take their colors from the theme.',
    ].join('\n'),
    'M18 · Styles and symbols',
  );
  add('m18-styles', { type: 'rect', id: 'm18-box1', x: 36, y: 80, width: 255, height: 60, text: 'Linked to "callout"' });
  add('m18-styles', { type: 'rect', id: 'm18-box2', x: 315, y: 80, width: 255, height: 60, text: 'Also linked' });
  s.push({ command: 'object.applyStyle', args: { slide: 'm18-styles', ids: ['m18-box1', 'm18-box2'], style: 'callout' } });
  add('m18-styles', { type: 'rect', id: 'm18-card-bg', x: 36, y: 165, width: 170, height: 90, cornerRadius: 10, fill: 'accent1' });
  add('m18-styles', { type: 'text', id: 'm18-card-name', name: 'Name', x: 46, y: 190, width: 150, height: 40, autoHeight: false, verticalAlign: 'middle', style: { fontSize: 20, bold: true, color: '#ffffff', align: 'center' }, content: 'Ada' });
  s.push({ command: 'symbol.create', args: { slide: 'm18-styles', ids: ['m18-card-bg', 'm18-card-name'], name: 'Card', symbol: 'symbol-card' } });
  s.push({ command: 'symbol.place', args: { slide: 'm18-styles', symbol: 'symbol-card', id: 'm18-card2', x: 220, y: 165, width: 170, height: 90 } });
  s.push({ command: 'symbol.setText', args: { slide: 'm18-styles', id: 'm18-card2', child: 'm18-card-name', text: 'Grace' } });
  s.push({ command: 'symbol.place', args: { slide: 'm18-styles', symbol: 'symbol-card', id: 'm18-card3', x: 404, y: 165, width: 170, height: 90 } });
  s.push({ command: 'symbol.setText', args: { slide: 'm18-styles', id: 'm18-card3', child: 'm18-card-name', text: 'Katherine' } });
  add('m18-styles', { type: 'code', id: 'm18-code', x: 36, y: 280, width: 260, language: 'python', fontSize: 13, source: 'def greet(name):\n    return f"Hello, {name}"\n' });
  add('m18-styles', {
    type: 'text',
    id: 'm18-thm',
    x: 310,
    y: 280,
    width: 265,
    height: 80,
    block: { kind: 'theorem', title: 'Theme colors' },
    style: { fontSize: 14, italic: true },
    content: 'The heading color of this block comes from the theme.',
  });

  // ---- M19: data merge
  page(
    'm19-merge',
    'M19 · Data merge and print sheets',
    [
      '**19.1** The badge slides after this one are made from `people.csv`, one per row, and the slide list names them after the name column. Grace has 2 copies, so she gets two badges, and Hedy has 0 copies, so she gets none.',
      '**19.2** Add a row to `people.csv` in a text editor and save. A new badge slide should appear within a second.',
      '**19.3** Select the hidden slide named badge in the slide list and change the color of its frame. Every badge should change. The Data merge section of the slide panel should show the source file and the number of slides.',
      '**19.4** The italic note appears only on the badges whose note column has text.',
      '**19.5** Choose File › Export › Sheet. Pick A4, a 3 mm bleed and crop marks, and open the PDF: the badges should be laid out side by side at their exact size.',
    ].join('\n'),
    'M19 · Data merge',
  );
  slide('badge', { hidden: true });
  add('badge', { type: 'rect', id: 'badge-frame', x: 24, y: 24, width: 912, height: 492, cornerRadius: 24, fill: 'light', stroke: { color: 'accent1', width: 8 } });
  text('badge', 'badge-name', 60, 150, 840, '{{name}}', { fontSize: 72, bold: true, align: 'center', color: 'accent1' });
  text('badge', 'badge-role', 60, 260, 840, '{{role}}', { fontSize: 36, align: 'center' });
  text('badge', 'badge-note', 60, 330, 840, '{{note}}', { fontSize: 24, italic: true, align: 'center', color: 'accent2' });
  text('badge', 'badge-count', 60, 450, 840, 'Badge {{#}} of {{##}}', { fontSize: 18, align: 'center', color: 'muted' });
  s.push({ command: 'slide.merge', args: { id: 'badge', source: '../people.csv', key: 'name', copies: 'copies', text: readFileSync(join(root, 'people.csv'), 'utf8') } });

  // ---- M20: live data
  page(
    'm20-values',
    'M20 · Live values and figure scripts',
    [
      '**20.1** The text at the top shows numbers read from `results.json` and `results.tsv`. Change the accuracy in `results.json` and save: the percentage should update.',
      '**20.2** Choose Insert › Value… and pick a value from `results.tsv`. A new number should be inserted that follows the file.',
      '**20.3** The bar chart is drawn by `plot.py` at the size of its box. Select it and press Run script in its panel. Resize the box and run it again: the bars and labels should keep their size in points.',
      '**20.4** Tick "Run this deck\'s scripts by themselves…" in the chart\'s panel. Resizing the box, or changing an accuracy in `results.tsv`, should now redraw the chart by itself.',
    ].join('\n'),
    'M20 · Live data',
  );
  text(
    'm20-values',
    'm20-value',
    36,
    76,
    540,
    'Test accuracy from results.json: **{{../results.json#/test/acc | .1%}}**\nAdam\'s loss from results.tsv: **{{../results.tsv#/adam/loss | .3f}}**',
    { fontSize: 18 },
  );
  add('m20-values', {
    type: 'image',
    id: 'm20-plot',
    x: 36,
    y: 160,
    width: 420,
    height: 260,
    live: { path: '../plot.svg', script: { command: 'python plot.py', inputs: ['../results.tsv'] } },
  });

  page(
    'm20-tables',
    'M20 · Live tables and paper floats',
    [
      '**20.5** The top table reads the list at /runs in `results.json`. It is sorted by accuracy, the best accuracy is bold, the runner-up is underlined, and each accuracy shows its standard deviation.',
      '**20.6** The lower table reads `results.tsv`, keeps the three lowest losses, and colors the loss column. Edit either file and save: the tables should follow.',
      '**20.7** The LaTeX box at the lower right shows Table 1 of `paper.tex`, with the paper\'s number and caption. Change a number in `paper.tex` and save: the box should recompile and show the change.',
    ].join('\n'),
  );
  add('m20-tables', {
    type: 'table',
    id: 'm20-json',
    x: 36,
    y: 80,
    width: 420,
    live: {
      path: '../results.json',
      pointer: '/runs',
      columns: [
        { name: 'optimizer', label: 'Optimizer' },
        { name: 'acc', label: 'Accuracy', format: 'percent', decimals: 1, std: 'acc_std', best: 'max', second: true },
        { name: 'loss', label: 'Loss', format: 'fixed', decimals: 3, best: 'min' },
      ],
      sort: { column: 'acc', descending: true },
    },
  });
  add('m20-tables', {
    type: 'table',
    id: 'm20-tsv',
    x: 36,
    y: 290,
    width: 240,
    live: {
      path: '../results.tsv',
      columns: [{ name: 'optimizer', label: 'Optimizer' }, { name: 'loss', label: 'Loss', format: 'fixed', decimals: 3, colorScale: { low: '#ffffff', high: '#e69f00' } }],
      sort: { column: 'loss' },
      limit: 3,
    },
  });
  add('m20-tables', { type: 'latex', id: 'm20-float', x: 300, y: 290, width: 270, height: 150, scale: 1, source: '' });
  s.push({ command: 'latex.setFloat', args: { slide: 'm20-tables', id: 'm20-float', float: { label: 'tab:main' } } });

  // ---- M21: media
  page(
    'm21-media',
    'M21 · Video and animated GIF',
    [
      '**21.1** The picture at the left is an animated GIF of a moving bar. The editor shows one frame. Change "Frame shown when not playing" in its panel and watch the editor and the thumbnail change.',
      '**21.2** Start the show from this slide (Slide Show › From Current Slide). The GIF should play and loop.',
      '**21.3** Choose Insert › Video and pick any .mp4 or .webm file you have. In its panel, pick a frame with the preview, and try Autoplay, Start at and Stop at. In the show, click the video to play it.',
      '**21.4** Export this slide as a PDF. The GIF and the video should show the frames you picked.',
    ].join('\n'),
    'M21 · Media',
  );
  add('m21-media', { type: 'image', id: 'm21-gif', x: 40, y: 100, width: 400, height: 200, fit: 'fill', src: 'assets/moving-bar.gif' });

  // ---- M22: Illustrator depth
  page(
    'm22-format',
    'M22 · Gradients, merging, outline stroke',
    [
      '**22.1** Select the rectangle at the top left. In its Fill section, Fill type is a linear gradient: change the angle, add a color stop, and press "Reverse the gradient". Then select the oval and move the center of its radial gradient.',
      '**22.2** Select both circles. A Shape Format tab appears in the ribbon: try Unite, Intersect, Subtract and Exclude, undoing after each one. Exclude should leave a hole where the circles overlap.',
      '**22.3** Select the dashed arrow and choose Shape Format › Outline Stroke. The arrow should become filled shapes that look the same, dashes and arrowhead included.',
    ].join('\n'),
    'M22 · Illustrator depth',
  );
  add('m22-format', {
    type: 'rect',
    id: 'm22-grad-rect',
    x: 36,
    y: 90,
    width: 220,
    height: 110,
    gradient: { kind: 'linear', angle: 0, stops: [{ offset: 0, color: 'accent1' }, { offset: 1, color: '#ffffff' }] },
  });
  add('m22-format', {
    type: 'ellipse',
    id: 'm22-grad-oval',
    x: 300,
    y: 90,
    width: 200,
    height: 110,
    gradient: { kind: 'radial', center: { x: 0.35, y: 0.35 }, radius: 0.7, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: 'accent2' }] },
  });
  add('m22-format', { type: 'ellipse', id: 'm22-c1', x: 40, y: 250, width: 140, height: 140, fill: 'accent1' });
  add('m22-format', { type: 'ellipse', id: 'm22-c2', x: 120, y: 250, width: 140, height: 140, fill: 'accent3' });
  add('m22-format', { type: 'line', id: 'm22-dash', x1: 310, y1: 270, x2: 550, y2: 380, stroke: { color: 'text', width: 5, dash: 'dash' }, endArrow: 'triangle' });

  page(
    'm22-convert',
    'M22 · Text to outlines, recolor, masks',
    [
      '**22.4** Select the text box at the top left and choose Shape Format › Text to Outlines. The letters, the bullet, the underline and the equation should look exactly the same, but the result is a path and its text can no longer be edited.',
      '**22.5** Select the group of colored shapes and choose Recolor… on the Shape Format tab. The dialog should list each color. Change one color and apply the change.',
      '**22.6** Drag the gradient rectangle on the right onto the four stripes so that it covers them. Select the stripes and the gradient rectangle, and choose Shape Format › Opacity Mask. The stripes should fade from left to right. In the Group panel, set "The others show" to the other option and tick "Invert the mask".',
    ].join('\n'),
  );
  add('m22-convert', {
    type: 'text',
    id: 'm22-text',
    x: 36,
    y: 80,
    width: 300,
    height: 120,
    style: { fontSize: 20 },
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Outlines', marks: [{ type: 'bold' }] }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'An ' }, { type: 'text', text: 'underlined', marks: [{ type: 'underline' }] }, { type: 'text', text: ' word' }] }],
            },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'Math: ' }, { type: 'inlineMath', attrs: { latex: '\\sqrt{x^2 + 1}', inline: true } }] },
      ],
    },
  });
  add('m22-convert', { type: 'rect', id: 'm22-r1', x: 380, y: 90, width: 60, height: 60, fill: 'accent1' });
  add('m22-convert', { type: 'ellipse', id: 'm22-r2', x: 450, y: 90, width: 60, height: 60, fill: 'accent2' });
  add('m22-convert', { type: 'shape', id: 'm22-r3', kind: 'star', x: 520, y: 90, width: 60, height: 60, fill: '#009e73', stroke: { color: 'accent1', width: 2 } });
  s.push({ command: 'object.group', args: { slide: 'm22-convert', ids: ['m22-r1', 'm22-r2', 'm22-r3'], id: 'm22-colors', name: 'Colored shapes' } });
  ['accent1', 'accent2', 'accent3', 'accent5'].forEach((c, i) =>
    add('m22-convert', { type: 'rect', id: `m22-stripe${i + 1}`, x: 40, y: 250 + i * 50, width: 250, height: 40, fill: c }),
  );
  add('m22-convert', {
    type: 'rect',
    id: 'm22-fade',
    x: 310,
    y: 250,
    width: 250,
    height: 190,
    gradient: { kind: 'linear', angle: 0, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] },
  });

  // ---- M23: laser cutting
  page(
    'm23-cut',
    'M23 · Laser-cut export',
    [
      '**23.1** The next slide, m23-plate, is a drawing for a laser cutter: red lines cut, the blue text engraves, and the green dashed line scores. Choose File › Export › Cut File, pick SVG, export only that slide, and tick the hairline box.',
      '**23.2** A notice should say that the picture on that slide was left out. Open the SVG in a browser: it should be 960 × 540 pt in millimeters, with one group per color.',
      '**23.3** Export the same slide as DXF and open it in a CAD viewer or Inkscape if you have one. Each color should be its own layer, named by its hex code.',
      '**23.4** In a terminal in the repository folder, run `pnpm combodeck export <deck> --cut svg --slides m23-plate -o out`, with the path of this deck in place of <deck>.',
    ].join('\n'),
    'M23 · Laser cutting',
  );
  text('m23-cut', 'm23-note', 36, 100, 540, 'The plate is on its own slide, with no master and no panel, so that only the drawing is cut.', { fontSize: 18 });
  slide('m23-plate');
  add('m23-plate', { type: 'rect', id: 'm23-outline', x: 80, y: 80, width: 520, height: 320, cornerRadius: 20, fill: 'none', stroke: { color: '#ff0000', width: 1 } });
  add('m23-plate', { type: 'ellipse', id: 'm23-hole1', x: 110, y: 110, width: 30, height: 30, fill: 'none', stroke: { color: '#ff0000', width: 1 } });
  add('m23-plate', { type: 'ellipse', id: 'm23-hole2', x: 540, y: 110, width: 30, height: 30, fill: 'none', stroke: { color: '#ff0000', width: 1 } });
  add('m23-plate', { type: 'shape', id: 'm23-star', kind: 'star', sides: 6, inner: 0.55, x: 430, y: 200, width: 130, height: 130, fill: 'none', stroke: { color: '#ff0000', width: 1 } });
  add('m23-plate', { type: 'text', id: 'm23-label', x: 120, y: 200, width: 300, height: 50, style: { fontSize: 36, bold: true, color: '#0000ff' }, content: 'ComboDeck' });
  add('m23-plate', { type: 'line', id: 'm23-score', x1: 120, y1: 300, x2: 400, y2: 300, stroke: { color: '#00a000', width: 1, dash: 'dash' } });
  add('m23-plate', { type: 'image', id: 'm23-picture', x: 660, y: 80, width: 220, height: 120, src: 'assets/landscape.svg' });

  // ---- M24: fixes from the Phase 2 feedback
  page(
    'm24-panels',
    'M24 · Panes, ribbon and fonts',
    [
      '**24.1** Drag the border between the slide list and the slide to the right: the list and its thumbnails should grow. Drag the left border of the properties panel too. Show the notes with View › Notes (they now start hidden) and drag the top of the notes pane. Double-click a border to restore its size. The sizes should be kept after you close and reopen the app.',
      '**24.2** Click through the ribbon tabs and rest the pointer on a few buttons. The slide should not move up or down.',
      '**24.3** Select the text box at the left. No label in the properties panel should be covered by its field, and the panel should not scroll sideways. Click the heading "Position and size" to fold that section, and click it again to open it.',
      '**24.4** Click into the text box at the left and select a word. Open the font size list with the small arrow beside the size, and pick 40. The up and down arrows beside the size should step it by 1 pt. The font menu should end with a group named "Fonts on this computer".',
    ].join('\n'),
    'M24 · Feedback fixes',
  );
  text('m24-panels', 'm24-text', 36, 110, 280, 'Select a word in this sentence and change its size.', { fontSize: 20 });

  page(
    'm24-colors',
    'M24 · Fill, outline and colors',
    [
      '**24.5** Select the outlined rectangle. In the Outline section, the Width field should have up and down arrows.',
      '**24.6** In the Fill section of the rectangle, set Fill type to "No fill". The fill color field should go away, and the rectangle should show only its outline. Set Fill type back to "Solid color": the rectangle\'s earlier color should return.',
      '**24.7** Open the rectangle\'s outline color. The picker should offer theme colors, standard colors, recent colors (after you have picked a few), colors used in this deck, an eyedropper and More colors. Open Design › Theme… and click the swatch beside a palette color: the same picker should open.',
    ].join('\n'),
  );
  add('m24-colors', { type: 'rect', id: 'm24-box', x: 360, y: 110, width: 180, height: 120, fill: 'accent6', stroke: { color: 'accent1', width: 3 } });

  page(
    'm24-shapes',
    'M24 · Shapes and measuring',
    [
      '**24.8** Choose Insert › Polygon and drag out a wide box. The hexagon should have six equal sides. Resize it on a side handle and on a corner handle: it should stay regular. Set Sides to 5 in its panel: the pentagon should be regular too. Untick "Keep the polygon regular" and stretch it.',
      '**24.9** Select the block arrow and drag its yellow rounding handle: the two corners at the arrow\'s butt should round, and the head should stay sharp. Rest the pointer on each yellow handle to read what it does.',
      '**24.10** Choose View › Measure. Click the red circle: the readout should give an area of 3.14159 in² and a perimeter of 6.28 in. Click the black line: its length should be 3 in. Click the blue curve to see its length. Drag between two points to measure a distance, as before. A readout near the right edge should stay on the slide.',
      '**24.11** Double-click the group at the bottom left to edit inside it, and drag its oval. The oval should follow the pointer and stay where you drop it.',
      '**24.12** Select the circle and choose Repeat on the Home tab. The dialog should be titled "Repeat", and no field should cover its label.',
    ].join('\n'),
  );
  add('m24-shapes', { type: 'shape', id: 'm24-arrow', kind: 'blockArrow', x: 36, y: 100, width: 200, height: 80, fill: 'accent1' });
  add('m24-shapes', { type: 'ellipse', id: 'm24-circle', x: 300, y: 90, width: 144, height: 144, fill: '#e03c31' });
  add('m24-shapes', { type: 'line', id: 'm24-line', x1: 36, y1: 260, x2: 252, y2: 260, stroke: { color: '#000000', width: 3 } });
  add('m24-shapes', {
    type: 'path',
    id: 'm24-curve',
    closed: false,
    smooth: true,
    points: [
      { x: 300, y: 300 },
      { x: 380, y: 250 },
      { x: 460, y: 320 },
      { x: 540, y: 260 },
    ],
    fill: 'none',
    stroke: { color: 'accent1', width: 3 },
  });
  add('m24-shapes', { type: 'rect', id: 'm24-g-rect', x: 36, y: 330, width: 160, height: 110, fill: 'light' });
  add('m24-shapes', { type: 'ellipse', id: 'm24-g-oval', x: 70, y: 360, width: 90, height: 50, fill: 'accent2' });
  s.push({ command: 'object.group', args: { slide: 'm24-shapes', ids: ['m24-g-rect', 'm24-g-oval'], id: 'm24-group', name: 'Group to edit' } });

  page(
    'm24-slides',
    'M24 · Child slides, citations and text',
    [
      '**24.13** Slides on the master are no longer indented in the slide list. Select this slide and click Child Slide twice. The second click, made on the new child, should add a second child of this slide rather than a grandchild.',
      '**24.14** Click the second child in the slide list and press Tab: it should nest under the first child and move to the right. Press Shift+Tab to lift it back. Promote and Demote are also on the Home tab.',
      '**24.15** Go to the slide m16-equations, which cites three references. On the Insert tab, set Citation style to IEEE, then to Nature, then to "From the project". The citations and the reference list should follow each time.',
      '**24.16** With nothing selected on a child slide, the slide panel lists the inherited objects. Each should take one line, with a small ⋯ menu that offers Same look, Dimmed, Alerted and Bolded. The object\'s name previews the look you pick.',
      '**24.17** In the text box below, put the cursor at the end of the equation line, press Enter and type a sentence. While you type, the equation should stay centered on its own line with the sentence below it.',
      '**24.18** Go to the slide m22-convert. The four stripes should now be visible beside the gradient rectangle.',
    ].join('\n'),
  );
  text('m24-slides', 'm24-eq', 36, 110, 520, 'An equation alone on its line:\n\n$e^{i\\pi} + 1 = 0$', { fontSize: 20 });

  // ---- Feedback
  page(
    'feedback',
    'Sending feedback',
    [
      '**F.1** Note each problem with the number of its check, what you did and what you saw. A screenshot helps when something looks wrong.',
      '**F.2** Wording counts too: if a label, a tooltip or a message reads badly, quote it.',
    ].join('\n'),
    'Feedback',
  );
  text(
    'feedback',
    'feedback-text',
    36,
    90,
    540,
    'That is all of Phase 2. Phase 3 polishes the app: presenter tools, keyboard shortcuts, a visual pass over the whole interface, speed on large decks, a user guide with templates, and PowerPoint export.',
    { fontSize: 18 },
  );
  return s;
}

/** A wide landscape with a red sun at the right, for the cover-fit check. */
function landscapeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5ff"/><stop offset="1" stop-color="#e8f4ff"/></linearGradient></defs>
  <rect width="600" height="300" fill="url(#sky)"/>
  <path d="M0 220 L120 150 L220 210 L330 130 L460 200 L600 160 L600 300 L0 300 Z" fill="#4f8a5b"/>
  <circle cx="510" cy="110" r="34" fill="#e03c31"/>
  <text x="510" y="166" font-family="sans-serif" font-size="16" text-anchor="middle" fill="#7a1f1a">focus</text>
  <text x="40" y="60" font-family="sans-serif" font-size="16" fill="#1d4f7a">left edge</text>
</svg>
`;
}

/** An 8 × 4 animated GIF: a blue bar moving across a white strip, eight frames of 0.25 s. */
function movingBarGif() {
  const w = 8;
  const h = 4;
  // Logical screen with a 4-colour global table: white, blue, orange (unused), light gray.
  const bytes = [...Buffer.from('GIF89a'), w, 0, h, 0, 0xf1, 0, 0, 255, 255, 255, 0, 114, 178, 230, 159, 0, 230, 230, 230];
  bytes.push(0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (let f = 0; f < w; f++) {
    const pixels = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels.push(x === f ? 1 : y === h - 1 ? 3 : 0);
    bytes.push(0x21, 0xf9, 4, 0, 25, 0, 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0, w, 0, h, 0, 0);
    // Minimum code size 2: a clear code (4) before every pixel keeps every code 3 bits wide.
    const codes = [];
    for (const p of pixels) codes.push(4, p);
    codes.push(5);
    const data = [];
    let acc = 0;
    let bits = 0;
    for (const c of codes) {
      acc |= c << bits;
      bits += 3;
      while (bits >= 8) {
        data.push(acc & 0xff);
        acc >>= 8;
        bits -= 8;
      }
    }
    if (bits > 0) data.push(acc & 0xff);
    bytes.push(2);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255);
      bytes.push(chunk.length, ...chunk);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return Buffer.from(bytes);
}
