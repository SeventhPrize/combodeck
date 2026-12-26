/**
 * The Phase 3 review deck (M29): a tour of every ribbon tab, menu, picker, panel and dialog in the
 * app, for the aesthetic review, followed by the Phase 3 features (M25–M28). Each slide has the
 * objects to work on, a panel of numbered checks and an empty box for the reviewer's notes.
 * `pnpm sandbox 3` builds it in ~/combodeck-sandbox/phase-3 from the files beside this script.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const title = 'ComboDeck Phase 3 review deck';
export const deckName = 'phase-3.combodeck';

const PANEL = { x: 600, y: 20, width: 340, height: 500 };
const NOTES = { x: 36, y: 462, width: 540, height: 58 };

/** Write the picture the slides use into the deck's assets folder. */
export async function prepare({ deck }) {
  await writeFile(join(deck, 'assets', 'landscape.svg'), landscapeSvg());
}

/** The command script that fills the deck. */
export function steps() {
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
  const panel = (id, checks) =>
    add(id, {
      type: 'text',
      id: `${id}-checks`,
      name: 'Checks',
      ...PANEL,
      autoHeight: false,
      autofit: 'shrink',
      fill: 'light',
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 13, lineHeight: 1.3 },
      // A blank line between checks keeps them apart.
      content: checks.join('\n\n'),
    });
  const notes = (id) =>
    add(id, {
      type: 'text',
      id: `${id}-ufb`,
      name: 'Your notes',
      ...NOTES,
      autoHeight: false,
      style: { fontSize: 12, color: 'accent2' },
      placeholder: 'Click here and type your notes on this slide (ufb).',
      content: '',
    });
  const text = (slideId, id, x, y, width, content, style = {}, extra = {}) =>
    add(slideId, { type: 'text', id, x, y, width, height: 30, style: { fontSize: 16, ...style }, content, ...extra });
  /** A review slide on the master: title, checks, a notes box and its section. */
  const page = (id, head, checks, sectionName, opts = {}) => {
    slide(id, { parent: 'master', ...opts });
    if (sectionName) section(id, sectionName);
    heading(id, head);
    panel(id, checks);
    notes(id);
  };
  const rect = (slideId, id, x, y, width, height, fill, extra = {}) => add(slideId, { type: 'rect', id, x, y, width, height, fill, ...extra });
  const oval = (slideId, id, x, y, width, height, fill, extra = {}) => add(slideId, { type: 'ellipse', id, x, y, width, height, fill, ...extra });

  // ---- Master: the footer every review slide shows.
  slide('master', { hidden: true });
  add('master', {
    type: 'text',
    id: 'footer',
    x: 36,
    y: 2,
    width: 540,
    height: 20,
    style: { fontSize: 12, color: 'muted' },
    content: '{section} · slide {slideNumber} of {slideCount} · ComboDeck Phase 3 review deck',
  });

  // ---- Welcome
  page(
    'welcome',
    'ComboDeck Phase 3 review deck',
    [
      '**Sections of this deck**',
      '{agenda}',
      '**W.1** Each slide sends you to one part of the app: a ribbon tab, a set of pickers and menus, a panel or a group of dialogs. The checks on the right say what to open. Look at each thing they name, and note anything that looks off.',
      '**W.2** Write your notes in the box at the bottom left of each slide, and quote the check numbers, like **R3.2**. The notes are saved with this copy of the deck.',
    ],
    'Start here',
  );
  text(
    'welcome',
    'welcome-text',
    36,
    84,
    540,
    [
      'This deck is for the aesthetic review: the visual pass over the whole interface. While you go through it, look for things like these:',
      '',
      '- the alignment and spacing of buttons, labels and fields',
      '- icons that are unclear, the wrong size or inconsistent with their neighbours',
      '- wording that is vague, too long, or inconsistent between places',
      '- colors, borders and shadows that clash or look unfinished',
      '- how controls look when they are hovered, pressed, disabled or focused',
      '- menus and pop-ups that open in an odd place or get cut off',
      '',
      'The last section has hands-on checks for the Phase 3 features: the keyboard shortcuts, the presenting tools, the starter layouts and the speed on long decks.',
      '',
      'This deck is a copy made for testing, so change anything you like. To start again from a fresh copy, close the app and run `pnpm sandbox 3 --reset` in the repository folder.',
    ].join('\n'),
    { fontSize: 15 },
  );

  // ================================================================ Ribbon
  page(
    'r-file',
    'R1 · Title bar, quick access and the File tab',
    [
      '**R1.1** Look at the top row: the ComboDeck name, the AutoSave switch, the Save, Undo and Redo buttons, and the tab names. Turn AutoSave off and on again.',
      '**R1.2** Open the File tab. Hover over each button and read its tooltip, which ends with the button\'s shortcut where it has one.',
      '**R1.3** Choose Open and Save As, look at each window that opens, and then cancel it.',
      '**R1.4** In the Export group, look at the PNG resolution list beside the PNG button. Then choose Sheet and Cut File and look at their dialogs; cancel both.',
      '**R1.5** Choose PDF, Handout and Notes, look at each save window, and cancel it (or save the file and look at the result).',
      '**R1.6** In the Help group, choose Shortcuts and then Commands. Slide D1 looks at both more closely.',
    ],
    'Ribbon',
  );
  text('r-file', 'r-file-text', 36, 84, 540, 'The File tab has no objects to work on. Leave this slide selected while you go through the checks.', { fontSize: 15, color: 'muted' });

  page(
    'r-home-1',
    'R2 · Home: clipboard, slides and arrange',
    [
      '**R2.1** Open the Home tab and look at the whole tab with nothing selected (click an empty part of the slide). Most buttons should be greyed out. Then select the blue rectangle and look again.',
      '**R2.2** Look at the Slides group: New Slide, the ▾ arrow beside it, Child Slide, and the Duplicate Slide, Delete Slide and Hide Slide buttons with Promote and Demote beside them. Open the ▾ menu and look at the layout sketches.',
      '**R2.3** Select the blue rectangle and try Front, Back, Forward and Backward in the Arrange group.',
      '**R2.4** Select both shapes (Shift+click) and try Group and Ungroup. Then try Clip with the oval in front, and Release.',
      '**R2.5** Select the oval and choose Repeat. Look at the Repeat dialog, make three copies, and then try Again.',
      '**R2.6** Try Cut, Copy, Paste and Duplicate in the Clipboard group, and Undo and Redo.',
    ],
  );
  rect('r-home-1', 'r2-rect', 60, 110, 200, 130, 'accent1');
  oval('r-home-1', 'r2-oval', 190, 170, 150, 150, 'accent2');

  page(
    'r-home-2',
    'R3 · Home: font, paragraph and align',
    [
      '**R3.1** Click into the text box on the left and select a word. Look at the Font group: the font list, the size field with its ▾ list, the grow and shrink buttons, and the style buttons.',
      '**R3.2** Open the font list. It groups the fonts under Theme fonts, Fonts that travel with the deck and Fonts on this computer.',
      '**R3.3** Open the font color picker in the Font group and look at it. Slide P1 looks at the color picker more closely.',
      '**R3.4** Look at the Paragraph group: bullets, numbering, indent and the four alignments. Try each one on the text.',
      '**R3.5** Select the three small squares and look at the Align group, including the Align relative to list. Try a few alignments.',
    ],
  );
  text(
    'r-home-2',
    'r3-text',
    36,
    84,
    300,
    'A paragraph of text to format. Select a word and try the buttons in the Font group.\n\n- A bullet item\n- Another bullet item\n  - A nested item',
    { fontSize: 16 },
    { height: 220, autoHeight: false },
  );
  for (const [i, c] of ['accent3', 'accent4', 'accent5'].entries()) rect('r-home-2', `r3-sq${i + 1}`, 380 + i * 60, 110 + i * 45, 45, 45, c);

  page(
    'r-insert',
    'R4 · The Insert tab',
    [
      '**R4.1** Open the Insert tab and look at every group: Tables, Pictures, Text, Citations, Shapes, Connectors and Symbols.',
      '**R4.2** Open the Table button\'s size picker and move over the grid. Insert a 3 × 3 table in the empty space on the left.',
      '**R4.3** Open the Block menu and look at the list of block kinds. Insert a theorem block.',
      '**R4.4** Choose Value and look at the Value dialog; cancel it. Look at the Citation style list in the Citations group.',
      '**R4.5** Choose Polygon and look at the list of sides that appears beside it. Draw a polygon, a star and a block arrow.',
      '**R4.6** Choose each item of the Shapes and Connectors groups in turn. A note about the tool appears at the top of the slide; look at each note. Press Escape to put a tool away.',
      '**R4.7** Look at the two Symbols menus (they list no symbols until a deck has some; slide A2 has one).',
    ],
  );

  page(
    'r-design',
    'R5 · The Design tab',
    [
      '**R5.1** Open the Design tab and look at it: Slide size, Theme, Masters, Math and Document.',
      '**R5.2** Choose Custom… under Slide size and look at the dialog. Cancel it.',
      '**R5.3** Choose Theme… and look at the Theme dialog: its color rows, font choices and buttons. Cancel it. Slide D1 opens it again.',
      '**R5.4** Choose Macros… and look at the Macros dialog. Cancel it.',
      '**R5.5** Look at the Units list in the Document group. Switch the units to centimeters and look at the Position and size section of a selected shape, then switch back to inches.',
    ],
  );
  rect('r-design', 'r5-rect', 60, 110, 220, 140, 'accent1', { cornerRadius: 10 });

  page(
    'r-view',
    'R6 · The View tab',
    [
      '**R6.1** Open the View tab and look at the Grid, Guides, Measure, Show and Nudge groups.',
      '**R6.2** Turn on Show Grid, change the Spacing field, and turn on Snap to Grid. Then turn the grid off.',
      '**R6.3** Add a vertical and a horizontal guide, drag them, then use Show to hide and show them. Choose Clear to remove them.',
      '**R6.4** Choose Measure and drag across the slide. Look at the measuring line and its readout, and the note at the top of the slide.',
      '**R6.5** Turn the speaker notes pane on and off with the button in the Show group.',
      '**R6.6** Look at the Arrow keys move field in the Nudge group.',
    ],
  );
  rect('r-view', 'r6-rect', 80, 120, 160, 100, 'accent3');
  oval('r-view', 'r6-oval', 300, 240, 140, 140, 'accent4');

  page(
    'r-show',
    'R7 · The Slide Show tab',
    [
      '**R7.1** Open the Slide Show tab and look at its three buttons: From Beginning, From Current Slide and Presenter View.',
      '**R7.2** Choose From Current Slide and look at the slide show for a moment: the slide number in the corner and the mouse pointer. Press Escape.',
      '**R7.3** Slide F2 goes through the presenting tools and the presenter view.',
    ],
  );

  page(
    'r-shape-format',
    'R8 · The Shape Format tab',
    [
      '**R8.1** Select one of the two overlapping shapes. A Shape Format tab appears after the other tabs; open it and look at it.',
      '**R8.2** Select both overlapping shapes and try each button in Merge Shapes: Unite, Intersect, Subtract and Exclude (undo after each one).',
      '**R8.3** Select the word ABC and choose Text to Outlines; select the line and choose Outline Stroke. Undo both.',
      '**R8.4** Select the group of colored circles and choose Recolor. Look at the Recolor dialog and cancel it.',
      '**R8.5** Look at the Mask group: select the picture and the oval in front of it, and choose Mask. Then Release the mask.',
    ],
  );
  rect('r-shape-format', 'r8-a', 50, 90, 130, 100, 'accent1');
  oval('r-shape-format', 'r8-b', 120, 120, 120, 120, 'accent2');
  text('r-shape-format', 'r8-word', 290, 90, 180, 'ABC', { fontSize: 54, bold: true }, { height: 70 });
  add('r-shape-format', { type: 'line', id: 'r8-line', x1: 290, y1: 190, x2: 520, y2: 190, stroke: { color: 'accent1', width: 6, dash: 'solid', cap: 'round', join: 'round' } });
  for (const [i, c] of ['#d55e00', '#0072b2', '#009e73'].entries()) oval('r-shape-format', `r8-c${i}`, 290 + i * 55, 220, 45, 45, c);
  s.push({ command: 'object.group', args: { slide: 'r-shape-format', ids: ['r8-c0', 'r8-c1', 'r8-c2'], id: 'r8-colors', name: 'Colored circles' } });
  add('r-shape-format', { type: 'image', id: 'r8-picture', x: 50, y: 300, width: 220, height: 110, src: 'assets/landscape.svg' });
  oval('r-shape-format', 'r8-mask', 100, 290, 120, 120, 'accent4');

  page(
    'r-table',
    'R9 · The Table tab',
    [
      '**R9.1** Click a cell of the table. A Table tab appears; open it and look at it with the table selected.',
      '**R9.2** Try the Rows & Columns buttons: insert a row above and below, a column left and right, and delete them again.',
      '**R9.3** Select two cells (drag across them) and try Merge and Split.',
      '**R9.4** Try the Alignment buttons, including the decimal one on the Accuracy column.',
      '**R9.5** In the Style group, turn the header row, first column and banded rows on and off. Open the Borders, Vertical lines and Column lines lists and try a few settings.',
      '**R9.6** The Live group is greyed out: this table does not come from a file.',
    ],
  );
  add('r-table', {
    type: 'table',
    id: 'r9-table',
    x: 40,
    y: 100,
    width: 480,
    height: 140,
    data: [
      ['Method', 'Accuracy', 'Time (s)'],
      ['SGD', '0.882', '41.2'],
      ['Adam', '0.913', '38.7'],
      ['Lion', '0.9071', '35.1'],
    ],
  });

  // ================================================================ Pickers and menus
  page(
    'p-color',
    'P1 · The color picker and gradients',
    [
      '**P1.1** Select the rectangle. In the Fill section of the Format panel, open the color picker. Look at the theme colors, the standard colors, the recent colors, the color field and the eyedropper.',
      '**P1.2** Pick a color with the eyedropper from the picture. Type a color like #336699 into the color field.',
      '**P1.3** Open the outline color picker in the Line section. Turn the outline off with No outline and on again.',
      '**P1.4** Change the fill to a linear gradient, then to a radial one. Look at the gradient stops, the angle field and how a stop is added and removed. Change the fill back to a solid color.',
      '**P1.5** Open the font color picker for the text box. It should look the same as the fill picker.',
    ],
    'Pickers and menus',
  );
  rect('p-color', 'p1-rect', 50, 100, 220, 150, 'accent1', { stroke: { color: 'text', width: 2, dash: 'solid', cap: 'butt', join: 'miter' } });
  add('p-color', { type: 'image', id: 'p1-picture', x: 300, y: 100, width: 260, height: 130, src: 'assets/landscape.svg' });
  text('p-color', 'p1-text', 50, 290, 500, 'A line of text whose color you can change.', { fontSize: 20 });

  page(
    'p-numbers',
    'P2 · Number fields, presets and the position grid',
    [
      '**P2.1** Select the star. Look at the Position and size section: the fields, their up and down arrows, and the small grid of nine points beside them with the Lock box under it.',
      '**P2.2** Click a different point of the grid. The X and Y fields should change to that point of the star.',
      '**P2.3** Open the ▾ list beside Rotation and pick 45°. Select the star and the oval together and look at the Rotate by list.',
      '**P2.4** Click into a size field, press the up and down arrow keys, and scroll the mouse wheel over it.',
      '**P2.5** Select the text box and open the ▾ list of font sizes in the Text section. Compare it with the size list on the Home tab.',
    ],
  );
  add('p-numbers', { type: 'shape', id: 'p2-star', kind: 'star', sides: 5, inner: 0.45, x: 60, y: 100, width: 150, height: 150, fill: 'accent5' });
  oval('p-numbers', 'p2-oval', 260, 120, 120, 120, 'accent3');
  text('p-numbers', 'p2-text', 60, 300, 400, 'Text whose size you can change.', { fontSize: 20 });

  // A hidden slide for the inherited look menu: the master's footer plus two claims.
  slide('look-base', { parent: 'master', hidden: true });
  text('look-base', 'look-claim1', 36, 100, 520, 'A claim from the parent slide.', { fontSize: 22 });
  text('look-base', 'look-claim2', 36, 160, 520, 'A second claim from the parent slide.', { fontSize: 22 });
  rect('look-base', 'look-box', 36, 230, 200, 90, 'accent1', { text: { content: 'A shape with text', style: { fontSize: 16, color: '#ffffff' } } });
  page(
    'p-menus',
    'P3 · Menus beside the panels',
    [
      '**P3.1** With nothing selected, open the Layers tab of the side panel. Under From the parent slide, each inherited object has a ⋯ button. Open one and look at the menu: Same look, Dimmed, Alerted and Bolded.',
      '**P3.2** Choose Dimmed for the first claim, Alerted for the second and Bolded for the shape. Look at how each name in the list previews its look.',
      '**P3.3** Click into the text box below, press Ctrl+Shift+4 and type an equation. Look at the TeX field under the equation, then press Enter.',
      '**P3.4** Open the Home › New Slide ▾ layout menu and the Insert › Block menu once more and compare them with these menus: they should share one look.',
    ],
    undefined,
    { parent: 'look-base' },
  );
  text('p-menus', 'p3-text', 36, 360, 520, 'Put an equation here: ', { fontSize: 18 });

  // ================================================================ Panels
  page(
    'a-slide',
    'A1 · The slide list, the slide panel and the status bar',
    [
      '**A1.1** Click an empty part of this slide. The Format panel shows the slide: Parent, Hidden, Starts section, Data merge, and the size, object count and id. Look at each control.',
      '**A1.2** Look at the slide list: the numbers, the section names above some slides, the Hidden badge on hidden slides, and the ↳ numbers and indents of child slides (slide F2 has one).',
      '**A1.3** Drag the edge between the slide list and the slide to widen and narrow the list. Drag a slide in the list and look at the line that shows where it will go; drop it back.',
      '**A1.4** Look at the status bar at the bottom: the slide count, the save state, the zoom slider, the percentage and Fit.',
      '**A1.5** Drag the edge between the slide and the Format panel to resize the panel.',
    ],
    'Panels',
  );

  page(
    'a-objects-1',
    'A2 · The Format panel for shapes, lines and text',
    [
      '**A2.1** Select each object on this slide in turn and look at its Format panel from top to bottom: the block arrow, the line with an arrowhead, the freeform path, the text box, the group and the symbol (the card).',
      '**A2.2** For the block arrow, look at the shape section and its adjustment fields. For the line, look at the Line style section with its dashes and arrowheads.',
      '**A2.3** For the path, look at the Path section and its Edit points button. For the group, look at the Group section.',
      '**A2.4** For the card, look at the Symbol section. The Insert tab\'s Symbols menus now list the card.',
      '**A2.5** For the text box, look at the Text box section (margins, vertical alignment, autofit) and the Style section with its named styles.',
    ],
  );
  add('a-objects-1', { type: 'shape', id: 'a2-arrow', kind: 'blockArrow', x: 40, y: 90, width: 180, height: 80, fill: 'accent2' });
  add('a-objects-1', { type: 'line', id: 'a2-line', x1: 250, y1: 130, x2: 420, y2: 100, endArrow: 'triangle', stroke: { color: 'accent1', width: 3, dash: 'dash', cap: 'butt', join: 'miter' } });
  add('a-objects-1', {
    type: 'path',
    id: 'a2-path',
    closed: true,
    fill: '#cfe3f3',
    stroke: { color: 'accent1', width: 2, dash: 'solid', cap: 'round', join: 'round' },
    points: [
      { x: 450, y: 90 },
      { x: 560, y: 110 },
      { x: 540, y: 190 },
      { x: 470, y: 170 },
    ],
  });
  text('a-objects-1', 'a2-text', 40, 210, 220, 'A text box with two lines of text in it.', { fontSize: 16 }, { height: 60, autoHeight: false, fill: 'light' });
  rect('a-objects-1', 'a2-g1', 300, 220, 80, 60, 'accent3');
  oval('a-objects-1', 'a2-g2', 340, 250, 70, 70, 'accent4');
  s.push({ command: 'object.group', args: { slide: 'a-objects-1', ids: ['a2-g1', 'a2-g2'], id: 'a2-group', name: 'A group' } });
  rect('a-objects-1', 'a2-card-bg', 430, 220, 140, 80, 'light', { cornerRadius: 8, stroke: { color: 'accent1', width: 1.5, dash: 'solid', cap: 'butt', join: 'miter' } });
  text('a-objects-1', 'a2-card-name', 440, 245, 120, 'Ada', { fontSize: 18, bold: true, align: 'center' });
  s.push({ command: 'symbol.create', args: { slide: 'a-objects-1', ids: ['a2-card-bg', 'a2-card-name'], name: 'Card', symbol: 'symbol-card' } });

  page(
    'a-objects-2',
    'A3 · The Format panel for other objects',
    [
      '**A3.1** Select the picture and look at the Picture section: cropping, fit and the source path.',
      '**A3.2** Select the code listing and look at the Code section: language, font size and line numbers.',
      '**A3.3** Select the LaTeX drawing and look at the LaTeX section with its source, preamble and the Compile button.',
      '**A3.4** Select the theorem block and look at the Block section (kind, title, number).',
      '**A3.5** Select the references list at the bottom and look at the References section.',
    ],
  );
  add('a-objects-2', { type: 'image', id: 'a3-picture', x: 36, y: 80, width: 200, height: 100, src: 'assets/landscape.svg' });
  add('a-objects-2', { type: 'code', id: 'a3-code', x: 260, y: 80, width: 300, language: 'python', fontSize: 13, lineNumbers: true, source: 'def step(w, g, lr=0.1):\n    return w - lr * g\n' });
  add('a-objects-2', {
    type: 'latex',
    id: 'a3-latex',
    x: 36,
    y: 200,
    width: 200,
    height: 90,
    scale: 1.5,
    preamble: '\\usepackage{tikz}',
    source: '\\begin{tikzpicture}\\draw[->, thick] (0,0) -- (2.5,0); \\draw[->, thick] (0,0) -- (0,1.2); \\draw[blue, thick] (0,0.1) .. controls (1,1.4) .. (2.4,0.3);\\end{tikzpicture}',
  });
  s.push({
    command: 'slide.addMarkdown',
    args: { slide: 'a-objects-2', x: 260, y: 190, width: 300, fontSize: 15, markdown: '> [!theorem] Convergence\n> Gradient descent with a small enough step converges \\cite{boyd04}.' },
  });
  add('a-objects-2', { type: 'references', id: 'a3-refs', x: 36, y: 380, width: 540, height: 70, fontSize: 11 });

  page(
    'a-layers',
    'A4 · Layers and speaker notes',
    [
      '**A4.1** Open the Layers tab of the side panel. Look at the rows, their lock and hide boxes, and the names. Rename a layer by double-clicking its name.',
      '**A4.2** Drag a layer to a new place in the list and watch the slide.',
      '**A4.3** Turn on View › Notes. The notes pane under the slide holds this slide\'s notes; look at it and type in it. Drag its top edge to make it taller.',
      '**A4.4** Go back to slide P3 and look at the From the parent slide list in the Layers tab once more.',
    ],
  );
  rect('a-layers', 'a4-back', 50, 100, 260, 180, 'light', { name: 'Background card' });
  oval('a-layers', 'a4-dot', 100, 140, 90, 90, 'accent2', { name: 'Orange dot' });
  text('a-layers', 'a4-label', 200, 160, 140, 'A label', { fontSize: 18 }, { name: 'Label' });
  rect('a-layers', 'a4-bar', 340, 120, 30, 160, 'accent1', { name: 'Bar' });
  s.push({ command: 'slide.setNotes', args: { id: 'a-layers', notes: 'These are the speaker notes for slide A4. They can hold math too: $\\nabla f(x) = 0$.' } });

  // ================================================================ Dialogs
  page(
    'd-dialogs',
    'D1 · Dialogs and the keyboard card',
    [
      '**D1.1** Press F1. Look at the keyboard shortcuts card: its groups, columns and key labels. Press Escape.',
      '**D1.2** Press Ctrl+Shift+P to open the command palette. Type "slide", move through the list with the arrow keys, and look at the greyed-out commands. Press Escape.',
      '**D1.3** Open Design › Theme… once more and change a color, look at the slide behind it, and cancel.',
      '**D1.4** Select the rectangle and choose Home › Repeat. Look at the dialog\'s fields and its preview. Cancel.',
      '**D1.5** Click at the end of the text box, after "is", and choose Insert › Value. Look at the file and value choices (results.json in the sandbox folder has values). Insert a value, or cancel.',
      '**D1.6** Choose File › Sheet and File › Cut File once more and look at every field. Cancel both.',
      '**D1.7** Every dialog should close with Escape and keep the keyboard inside it while open.',
    ],
    'Dialogs',
  );
  rect('d-dialogs', 'd1-rect', 60, 110, 120, 80, 'accent1');
  text('d-dialogs', 'd1-text', 60, 230, 400, 'The accuracy is ', { fontSize: 18 });

  // ================================================================ Phase 3 features
  page(
    'f-keys',
    'F1 · Keyboard shortcuts (M25)',
    [
      '**F1.1** Press Ctrl+T for a new slide, then Ctrl+Shift+T for a child slide of it. Delete both (Delete in the slide list).',
      '**F1.2** Press Alt+→ and Alt+← to go to the next and previous slides; Page Down and Page Up do the same.',
      '**F1.3** Click the slide, then press Tab and Shift+Tab to step through the objects. Press Alt+> and Alt+< to rotate the selected one by 15°.',
      '**F1.4** Select the blue rectangle, press Ctrl+Alt+C to copy its look, select the oval and press Ctrl+Alt+V.',
      '**F1.5** Ctrl+drag the oval to drag a copy of it. Ctrl+] and Ctrl+[ move an object forward and backward.',
      '**F1.6** Click an empty part of the slide and press R, then drag: the rectangle tool. Try O, L, T and U too; Escape ends a tool.',
      '**F1.7** In the text box, try Ctrl+Shift+X (strike), Ctrl+= (subscript), Ctrl+Shift+8 (bullets), Ctrl+E (center) and Ctrl+\\ (clear formatting).',
      '**F1.8** Hover over ribbon buttons: tooltips end with the shortcut, like New Slide (Ctrl+T).',
    ],
    'Phase 3 features',
  );
  rect('f-keys', 'f1-rect', 60, 100, 140, 90, 'accent1', { stroke: { color: 'text', width: 3, dash: 'dash', cap: 'butt', join: 'miter' } });
  oval('f-keys', 'f1-oval', 250, 100, 110, 110, 'accent3');
  text('f-keys', 'f1-text', 60, 250, 480, 'Some text to try the text keys on: H2O and x2.', { fontSize: 20 });

  page(
    'f-show',
    'F2 · Presenting tools and presenter view (M26)',
    [
      '**F2.1** Press Shift+F5 to present from this slide. Press Ctrl+P and draw on the slide with the pen; press H and drag a highlight box; press Ctrl+L and move the laser pointer.',
      '**F2.2** Go to the next slide and back: each slide keeps its own ink. Press E to erase the ink on a slide. Press Ctrl+A for the normal arrow: a click goes to the next slide again.',
      '**F2.3** Press Escape, then Alt+F5 for presenter view. Look at the timer, the slide count, the buttons, the next slide and the notes (with math). With a second screen, the audience sees the slide there.',
      '**F2.4** Draw with the pen in presenter view: the ink shows on the audience screen too. Press Escape to end.',
      '**F2.5** The next slide is a child slide (a build step) of this one, with one more line.',
    ],
  );
  text('f-show', 'f2-claim1', 36, 90, 520, '- Gradient descent: $x_{k+1} = x_k - \\eta \\nabla f(x_k)$', { fontSize: 20 }, { height: 40 });
  text('f-show', 'f2-claim2', 36, 140, 520, '- With $\\eta \\le 1/L$, $f(x_k)$ decreases at every step.', { fontSize: 20 }, { height: 40 });
  s.push({
    command: 'slide.setNotes',
    args: { id: 'f-show', notes: '- Start from the update rule $x_{k+1} = x_k - \\eta \\nabla f(x_k)$.\n- Ask the audience what happens when $\\eta$ is too large.\n\nThen go on to the next step.' },
  });
  slide('f-show-2', { parent: 'f-show' });
  text('f-show-2', 'f2-claim3', 36, 190, 520, '- The rate is $O(1/k)$ for convex $f$.', { fontSize: 20, color: 'accent2' }, { height: 40 });
  s.push({ command: 'slide.setNotes', args: { id: 'f-show-2', notes: 'The second step adds the rate.' } });

  page(
    'f-layouts',
    'F3 · Starter layouts and equations (M28)',
    [
      '**F3.1** Open Home › New Slide ▾ and choose Title and Two Columns. The new slide has a title box and two column boxes, each with a prompt and a dashed edge.',
      '**F3.2** Select the title box and type a title. The prompt and the dashed edge go away. In the slide list and the slide show, empty boxes show nothing.',
      '**F3.3** Try the other layouts: Blank, Title Only, Title and Body, Title and Three Columns. Delete the slides afterwards.',
      '**F3.4** In the text box below, press Ctrl+Shift+4 and type $x^2$ with the dollar signs, then press Enter. The equation should show x² without dollar signs.',
      '**F3.5** Tell me which other layouts you want (a title slide, a section header, two columns with headings, text beside a figure, a theorem slide, a large equation, a full-slide figure).',
    ],
  );
  text('f-layouts', 'f3-text', 36, 100, 520, 'An equation: ', { fontSize: 20 });

  page(
    'f-speed',
    'F4 · Speed on a long deck (M27)',
    [
      '**F4.1** Optional. Close the app. In the repository folder, run `pnpm perf --keep`. It builds a 100-slide deck, times the app on it and prints where the deck is.',
      '**F4.2** Open that deck with `COMBODECK_DECK=<path> pnpm dev` (put the printed path in place of <path>). Scroll through the slide list, step through the slides with Alt+→, drag an object and type in a text box. Everything should feel as quick as in this deck.',
      '**F4.3** Present it with F5 and step through: each slide should come up at once.',
    ],
  );
  text(
    'f-speed',
    'f4-text',
    36,
    90,
    540,
    'On the development machine, a 100-slide deck went from about 170 ms to 50 ms per slide change, and from 33 ms to 18 ms per typed character (decision 0033).',
    { fontSize: 16, color: 'muted' },
    { height: 60 },
  );

  // ---- The end
  page(
    'end',
    'That is the whole interface',
    [
      '**E.1** When you are done, close the app. Your notes are saved in this copy of the deck. Tell me in chat that the review is done, and I will read the notes from every slide.',
      '**E.2** Anything you noticed outside the slides (start-up, window title, the file windows), add it here.',
    ],
    'The end',
  );
  text(
    'end',
    'end-text',
    36,
    90,
    540,
    'After the aesthetic review come the user guide (with templates) and PowerPoint export.',
    { fontSize: 18 },
  );
  return s;
}

/** A wide landscape with a red sun at the right. */
function landscapeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5ff"/><stop offset="1" stop-color="#e8f4ff"/></linearGradient></defs>
  <rect width="600" height="300" fill="url(#sky)"/>
  <path d="M0 220 L120 150 L220 210 L330 130 L460 200 L600 160 L600 300 L0 300 Z" fill="#4f8a5b"/>
  <circle cx="510" cy="110" r="34" fill="#e03c31"/>
</svg>
`;
}
