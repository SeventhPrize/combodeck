/**
 * The Getting Started guide, as slides: one task per slide, on the built-in layout Title, Text and
 * Sidebar (decision 0053), in the form of the Equations guide. Help › Example Slides › Getting
 * Started opens a practice copy (decision 0054); `pnpm sandbox guide-getting-started` builds it in
 * ~/combodeck-sandbox/guide-getting-started and opens it. The same material, as a page to read, is
 * `docs/guide/getting-started.md`.
 */
export const title = 'Getting Started with ComboDeck';
export const deckName = 'getting-started.combodeck';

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
  const add = (slide, object) => run('object.add', { slide, object });
  let last;

  /**
   * A slide on the Title, Text and Sidebar layout. `text` fills the text box, which is cut to
   * `textHeight` so that examples fit below it; `steps` fill the sidebar under the heading `head`,
   * and `note` follows them. Returns where examples can start.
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
  /** A text box to click and change: a white card with a thin border. */
  const example = (slide, id, y, content, height = 60, width = MAIN_WIDTH, x = LEFT) =>
    add(slide, {
      type: 'text',
      id,
      name: 'Example',
      x,
      y,
      width,
      height,
      stroke: { color: 'muted', width: 1 },
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 20, lineHeight: 1.4 },
      content,
    });
  /** A rectangle or an oval to move and change. */
  const shape = (slide, id, name, type, x, y, width, height, fill) =>
    add(slide, { type, id, name, x, y, width, height, fill, stroke: { color: 'text', width: 1.5 } });

  // ================================================================ Cover
  page('cover', {
    heading: 'Getting Started',
    text: 'ComboDeck is a slide editor with TeX math, exact positions and figures that stay linked to their files. This guide covers the basics: the window, slides, text, shapes, saving and presenting.',
    textHeight: 120,
    head: 'How to use this guide',
    steps: [
      'Each slide walks through one task.',
      'The steps on the right say what to try. Try them on the examples on the left.',
      'This deck is a practice copy, so you can change anything in it. To keep it, use **File › Save As**.',
      'More guides are under **Help** in the top-right corner of the window.',
    ],
  });

  // ================================================================ 1 · The window
  page('window', {
    heading: 'The ComboDeck window',
    text: [
      '- The **ribbon** at the top holds the buttons, on the tabs Home, Draw, Insert, Review and View.',
      '- The **slide list** on the left shows every slide in order.',
      '- The **slide** you are editing is in the middle.',
      '- The **Format** pane on the right shows the settings of what is selected.',
      '- The **status bar** at the bottom shows whether the deck is saved, and the zoom.',
    ].join('\n'),
    textHeight: 300,
    steps: [
      'Click each tab of the ribbon to see its buttons. A **Table** tab appears while a table is selected.',
      'Drag the edge between the slide list and the slide to make the slide list wider.',
      'Press **Ctrl+Shift+N** to show the speaker notes under the slide. Press it again to hide them.',
      'Press **Ctrl+0** to fit the slide to the window.',
    ],
  });

  // ================================================================ 2 · Slides
  page('slides', {
    heading: 'Add and arrange slides',
    text: 'The **New Slide** icon on the **Home** tab adds a blank slide after the one you are on. **New Slide** ▾, under the icon, offers layouts, which place boxes for a title and text on the new slide.',
    textHeight: 150,
    steps: [
      'On the **Home** tab, click **New Slide** ▾ and choose **Title and Body**.',
      'Click **Click to add title** on the new slide and type a title. Press Escape to stop editing.',
      'In the slide list, drag the new slide above this one.',
      'Right-click the new slide in the slide list. The menu can duplicate, hide or delete it.',
      'Press **Ctrl+T** to add a blank slide.',
    ],
  });

  // ================================================================ 3 · Text
  const textY = page('text', {
    heading: 'Type and format text',
    text: 'Double-click a text box to type in it. The **Font** and **Paragraph** groups on the **Home** tab format the selected text.',
    steps: [
      'Double-click the example text box and type a sentence at the end.',
      'Select a word and press **Ctrl+B** to make it bold.',
      'Start a new line with `- ` (a hyphen and a space). The line becomes a bulleted list.',
      'Press Escape to stop editing. The text box stays selected.',
      'Press **Ctrl+>** a few times to make all the text in the box larger.',
    ],
  });
  example('text', 'text-ex', textY, 'Slides show one idea at a time.\nThis box grows as you type.', 110);

  // ================================================================ 4 · Shapes
  const shapeY = page('shapes', {
    heading: 'Draw shapes and add pictures',
    text: 'The **Draw** tab has the shapes. Click a shape, then drag on the slide to draw it. **Picture** on the **Insert** tab adds a picture from a file.',
    textHeight: 100,
    steps: [
      'On the **Draw** tab, click **Rectangle**, then drag on the empty part of the slide.',
      'Click an empty part of the slide, press **O**, and drag to draw an oval. Each shape has a key, which shows when you point at its button.',
      'Hold Shift while you drag to draw a square or a circle.',
      'Click the new rectangle. In the **Format** pane, change its fill color under **Fill**.',
      'Right-click the rectangle to see what else you can do with it.',
    ],
  });
  shape('shapes', 'shapes-a', 'Example square', 'rect', LEFT + 40, shapeY + 20, 120, 120, 'accent1');
  shape('shapes', 'shapes-b', 'Example circle', 'ellipse', LEFT + 220, shapeY + 20, 120, 120, 'accent2');

  // ================================================================ 5 · Move and place exactly
  const moveY = page('move', {
    heading: 'Move and place objects exactly',
    text: 'Drag an object to move it, and drag a handle to resize it. To give a size or position as a number, use **Position and size** in the **Format** pane.',
    textHeight: 100,
    steps: [
      'Drag the example rectangle. Lines appear when it lines up with the other shape or the slide.',
      'Press the arrow keys to move the rectangle a little at a time. Hold Shift to move it further.',
      'In the **Format** pane, under **Position and size**, type `2` in **W** and press Enter. The rectangle becomes 2 inches wide.',
      'Click a dot in the square of nine dots. **X** and **Y** then give that point of the rectangle.',
      'To use centimeters or points, change **Units** on the **View** tab.',
    ],
  });
  shape('move', 'move-a', 'Example rectangle', 'rect', LEFT + 40, moveY + 20, 180, 100, 'accent1');
  shape('move', 'move-b', 'Example oval', 'ellipse', LEFT + 300, moveY + 20, 110, 100, 'accent3');

  // ================================================================ 6 · Undo and commands
  page('commands', {
    heading: 'Undo, and find any command',
    text: 'Every change can be undone. If you do not know where a button is, search for it by name.',
    textHeight: 80,
    steps: [
      'Click this slide\'s title and press Delete. Then press **Ctrl+Z** to bring the title back. **Ctrl+Y** redoes the change.',
      'Press **Ctrl+Shift+P** and type `oval`. Press Enter to choose the Oval tool.',
      'Press **F1** to see every keyboard shortcut. Press Escape to close the list.',
      'Point at a ribbon button to see its full name and its keyboard shortcut.',
    ],
  });

  // ================================================================ 7 · Save
  page('save', {
    heading: 'Saving your deck',
    text: 'ComboDeck saves every change as you make it. A deck is one file, which ends in `.cdh`.\n\n**File** in the top-left corner shows where the deck is saved, and holds Save As, Open, Open Recent and the export commands.',
    textHeight: 160,
    steps: [
      'Click **File**. The top line shows this deck\'s file, in a temporary folder.',
      'Click **Save As** and choose a folder, to keep your own copy of this guide.',
      'Untick **AutoSave** in **File** to save only when you press **Ctrl+S**.',
      'To start a deck of your own, press **Ctrl+N**. It opens in a new window.',
    ],
    note: 'This practice copy is deleted when you close its window, unless you save it elsewhere with Save As.',
  });

  // ================================================================ 8 · Present
  page('present', {
    heading: 'Present your slides',
    text: '**Present** in the top-right corner starts the slide show from the slide you are on. Its arrow offers **From Beginning** and **Presenter View**, which shows your notes and the next slide on your own screen.',
    textHeight: 150,
    steps: [
      'Press **F5** to start the show from the first slide.',
      'Press the Right arrow key or click to go to the next slide. Press the Left arrow key to go back.',
      'Press **Ctrl+L** for a laser pointer and **Ctrl+P** for a pen. Press **E** to erase the ink.',
      'Press Escape to end the show.',
    ],
  });

  // ================================================================ 9 · Quick reference
  run('slide.add', { id: 'keys', layout: 'title', after: last });
  update('keys', 'keys-title', { content: 'Quick reference', style: { fontFamily: 'heading', fontSize: 28, bold: true, color: 'accent1' } });
  add('keys', {
    type: 'table',
    id: 'keys-table',
    name: 'Quick reference',
    x: LEFT,
    y: BODY_TOP,
    width: 864,
    height: 320,
    columns: [{ width: 300 }, { width: 564 }],
    data: [
      ['To do this', 'Do this'],
      ['Add a slide', 'Click **Home › New Slide**, or press Ctrl+T.'],
      ['Edit the text in a box', 'Double-click the text box.'],
      ['Draw a shape', 'Click a shape on the **Draw** tab, then drag on the slide.'],
      ['Place an object exactly', 'Use **Position and size** in the **Format** pane.'],
      ['Undo or redo', 'Press Ctrl+Z or Ctrl+Y.'],
      ['Find a command by name', 'Press Ctrl+Shift+P.'],
      ['See every keyboard shortcut', 'Press F1.'],
      ['Save the deck somewhere else', 'Click **File › Save As**.'],
      ['Start the slide show', 'Press F5, or Shift+F5 from the current slide.'],
    ],
    style: { fontSize: 16, headerRow: true, borders: 'horizontal' },
  });
  return s;
}
