/**
 * The Figures, Tables and Code guide, as slides (decision 0054): pictures, live pictures, tables,
 * code listings, theorem blocks and symbols. The steps ask for the user's own files, which become
 * trusted for the practice copy when picked (decision 0051), so the deck needs no files beside it.
 * The page is `docs/guide/figures.md`.
 */
import { guideKit, LEFT, MAIN_WIDTH } from '../guideKit.mjs';

export const title = 'Figures, Tables and Code in ComboDeck';
export const deckName = 'figures.combodeck';

export function steps() {
  const k = guideKit();

  k.cover('Figures, Tables and Code', 'The **Insert** tab adds pictures, tables, code listings and theorem blocks. A live picture or a live table follows a file on your computer, so a figure that your own script redraws stays up to date on the slide.');

  // ================================================================ 1 · Pictures
  k.page('picture', {
    heading: 'Add a picture',
    text: '**Picture** on the **Insert** tab adds a PNG, JPEG, SVG, GIF or PDF file. You can also drag a file, or a picture on a web page, onto the slide.',
    textHeight: 110,
    steps: [
      'Click **Picture** on the **Insert** tab and choose a picture on your computer.',
      'Drag a corner handle to resize the picture. It keeps its proportions.',
      'Double-click the picture to crop it, and drag the crop handles. Press Enter to finish.',
      'In the **Format** pane, **Fit** sets how the picture fills its box.',
    ],
    note: 'A picture added this way is copied into the deck, so the deck keeps it even if the file goes.',
  });

  // ================================================================ 2 · Live pictures
  k.page('live', {
    heading: 'Follow a figure file',
    text: 'A live picture follows a file outside the deck. When the file changes, for example when your plotting script saves it again, the slide shows the new version.',
    textHeight: 110,
    steps: [
      'Click **Live Picture** on the **Insert** tab and choose a figure on your computer.',
      'Change the file in another program and save it. The picture on the slide changes too.',
      'Right-click the picture and choose **Freeze Picture**. The picture now keeps its current version, and **Follow file** in the **Format** pane starts following the file again.',
      'The **Format** pane shows where the file is and whether the picture is up to date. **Convert to Static** copies the picture into the deck and stops following the file.',
    ],
    note: 'If the file goes missing, the slide keeps the last version and marks the picture.',
  });

  // ================================================================ 3 · Tables
  let y = k.page('table', {
    heading: 'Make a table',
    text: '**Table** on the **Insert** tab adds a table of the size you pick. The **Table** tab appears when a table is selected.',
    textHeight: 90,
    steps: [
      'Double-click a cell of the example table and type. Press Tab to go to the next cell.',
      'Click the **Table** tab. Click **Below** under **Rows & Columns** to add a row.',
      'Select two cells next to each other, and click **Merge**.',
      'Click **Banded Rows** under **Table Style** to shade every other row.',
    ],
    note: '**Live Table** on the **Insert** tab builds a table from a CSV, TSV or JSON file, and follows the file.',
  });
  k.add('table', {
    type: 'table',
    id: 'table-ex',
    name: 'Example table',
    x: LEFT,
    y,
    width: MAIN_WIDTH,
    height: 150,
    columns: [{ width: 187 }, { width: 160 }, { width: 160 }],
    data: [
      ['Method', 'Accuracy', 'Time (s)'],
      ['Baseline', '0.81', '12'],
      ['Ours', '0.86', '15'],
      ['', '', ''],
    ],
    style: { fontSize: 18, headerRow: true, borders: 'horizontal' },
  });

  // ================================================================ 4 · Code
  y = k.page('code', {
    heading: 'Show code',
    text: '**Code** on the **Insert** tab adds a code listing, colored for its language. Its lines never wrap.',
    textHeight: 70,
    steps: [
      'Double-click the example listing to edit its code. Click outside it to finish.',
      'In the **Format** pane, choose another **Language**, and turn **Line numbers** on.',
      'Click **Code** on the **Insert** tab to add a listing of your own.',
    ],
    note: 'Paste a Markdown code block on an empty part of the slide, and it becomes a listing in its language.',
  });
  k.add('code', {
    type: 'code',
    id: 'code-ex',
    name: 'Example listing',
    x: LEFT,
    y,
    width: MAIN_WIDTH,
    language: 'python',
    fontSize: 16,
    lineNumbers: false,
    source: 'for x, y in batches:\n    loss = criterion(model(x), y)\n    loss.backward()\n    optimizer.step()\n',
  });

  // ================================================================ 5 · Blocks
  y = k.page('block', {
    heading: 'Add a theorem or a proof',
    text: '**Block** ▾ on the **Insert** tab adds a theorem, lemma, definition, proof or algorithm. Blocks are numbered in the order of the slides.',
    textHeight: 90,
    steps: [
      'Click **Block** ▾ on the **Insert** tab and choose **Lemma**. It is numbered after the example theorem.',
      'Type the statement of the lemma. Equations work as in any text box.',
      'Click **Block** ▾ again and choose **Proof**. A proof ends with a square.',
    ],
    note: 'The colors of the blocks are set under **Code and blocks** in **Home › Theme**.',
  });
  k.add('block', {
    type: 'text',
    id: 'block-ex',
    name: 'Example theorem',
    x: LEFT,
    y,
    width: MAIN_WIDTH,
    height: 90,
    block: { kind: 'theorem', title: 'Cauchy–Schwarz' },
    style: { italic: true, fontSize: 20 },
    content: 'For all vectors $u$ and $v$: $|\\langle u, v \\rangle| \\le \\|u\\| \\, \\|v\\|$.',
  });

  // ================================================================ 6 · Symbols
  y = k.page('symbol', {
    heading: 'Reuse a drawing as a symbol',
    text: 'A symbol is a drawing that the deck keeps once and shows in many places. Change the symbol, and every copy changes with it.',
    textHeight: 90,
    steps: [
      'Select the circle and the label below it, and click **Make** under **Symbols** on the **Insert** tab.',
      'Click **Insert** ▾ in the **Symbols** group and choose the new symbol. A second copy appears.',
      'Select one copy. In the **Format** pane, type another name under **Text of Node label**. Each copy keeps its own text.',
      'To change every copy, draw the new look, select it, and choose the symbol in **Redefine** ▾ in the **Symbols** group.',
    ],
    note: '**Detach** turns one copy back into ordinary shapes.',
  });
  k.add('symbol', { type: 'ellipse', id: 'symbol-dot', name: 'Node', x: LEFT + 20, y, width: 80, height: 80, fill: 'accent1', stroke: { color: 'accent1', width: 1.5 } });
  k.add('symbol', { type: 'text', id: 'symbol-label', name: 'Node label', x: LEFT, y: y + 85, width: 120, height: 36, style: { fontSize: 18, align: 'center' }, content: 'Node' });

  k.quickRef([
    ['Add a picture', 'Click **Insert › Picture**, or drag a file onto the slide.'],
    ['Crop a picture', 'Double-click it and drag the crop handles.'],
    ['Follow a figure file', 'Click **Insert › Live Picture**.'],
    ['Keep a live picture as it is', 'Right-click it and choose **Freeze Picture**.'],
    ['Add a table', 'Click **Insert › Table** and pick its size.'],
    ['Go to the next cell', 'Press Tab.'],
    ['Add a code listing', 'Click **Insert › Code**.'],
    ['Add a theorem or a proof', 'Click **Insert › Block** ▾.'],
    ['Reuse a drawing', 'Select it and click **Insert › Make** under **Symbols**.'],
  ]);
  return k.steps;
}
