/**
 * The panel review deck (after the ribbon review, decision 0034): one slide per panel and per kind
 * of object the Format panel shows, then the Layers panel, the notes pane, the slide list and the
 * pane edges. Each slide has the objects to select, a panel of numbered checks and a feedback box.
 * `pnpm sandbox panels` builds it in ~/combodeck-sandbox/phase-panels.
 */
import { cp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const title = 'ComboDeck panel review deck';
export const deckName = 'panels.combodeck';

const here = dirname(fileURLToPath(import.meta.url));
const CHECKS = { x: 600, y: 20, width: 340, height: 300 };
const FEEDBACK = { x: 600, y: 332, width: 340, height: 188 };
const LINE = { color: 'accent1', width: 2, dash: 'solid', cap: 'round', join: 'round' };

/**
 * The phase 3 deck's files (theme, bibliography, TeX setup, CSV) and its picture, plus a copy of
 * the picture for the live picture to follow.
 */
export async function prepare({ root, deck }) {
  await cp(join(here, '..', 'phase-3', 'files'), root, { recursive: true });
  const svg = landscapeSvg();
  await writeFile(join(deck, 'assets', 'landscape.svg'), svg);
  await writeFile(join(root, 'live-figure.svg'), svg);
  const file = join(deck, 'deck.json');
  const json = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, `${JSON.stringify({ ...json, theme: '../theme.json' }, null, 2)}\n`);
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
  const checks = (id, list) =>
    add(id, {
      type: 'text',
      id: `${id}-checks`,
      name: 'Checks',
      ...CHECKS,
      autoHeight: false,
      autofit: 'shrink',
      fill: 'light',
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 13, lineHeight: 1.3 },
      content: list.join('\n\n'),
    });
  const feedback = (id, box = FEEDBACK) =>
    add(id, {
      type: 'text',
      id: `${id}-ufb`,
      name: 'Your feedback',
      ...box,
      autoHeight: false,
      autofit: 'shrink',
      stroke: { color: 'accent2', width: 1.5, dash: 'dash', cap: 'butt', join: 'miter' },
      padding: { top: 10, right: 12, bottom: 10, left: 12 },
      style: { fontSize: 13, color: 'accent2' },
      placeholder: 'Your feedback on this panel: click here and type (ufb).',
      content: '',
    });
  const text = (slideId, id, x, y, width, content, style = {}, extra = {}) =>
    add(slideId, { type: 'text', id, x, y, width, height: 30, style: { fontSize: 15, ...style }, content, ...extra });
  const note = (slideId, content, y = 470) => text(slideId, `${slideId}-hint`, 36, y, 540, content, { fontSize: 13, color: 'muted' });
  /** A review slide: title, checks, a feedback box and its section. */
  const page = (id, head, list, sectionName, opts = {}) => {
    slide(id, opts);
    if (sectionName) section(id, sectionName);
    heading(id, head);
    checks(id, list);
    feedback(id);
  };
  const rect = (slideId, id, x, y, width, height, fill, extra = {}) => add(slideId, { type: 'rect', id, x, y, width, height, fill, ...extra });
  const oval = (slideId, id, x, y, width, height, fill, extra = {}) => add(slideId, { type: 'ellipse', id, x, y, width, height, fill, ...extra });

  // ================================================================ Start
  page(
    'welcome',
    'ComboDeck panel review',
    [
      '**Sections of this deck**',
      '{agenda}',
      '**W.1** Each slide shows one panel, or what the Format panel shows for one kind of object. Select the objects the checks name, then look at the panel on the right of the window.',
      '**W.2** Write your feedback in the dashed box on each slide, and quote the check numbers, like **F2.3**. It is saved with this copy of the deck.',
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
      'The ribbon review is done; this deck is the panel review. While you go through it, look for things like these:',
      '',
      '- the order of the sections, and whether the ones you use most come first',
      '- labels, units and boxes that do not line up, or take more room than they need',
      '- sections that repeat what the ribbon already has, or that you would expect but are missing',
      '- wording that is vague, too long, or different from the ribbon',
      '- how the panel looks when it is narrow, and when a section is folded',
      '',
      'This deck is a copy made for testing, so change anything you like. To start again from a fresh copy, close the app and run `pnpm sandbox panels --reset` in the repository folder.',
    ].join('\n'),
  );

  // ================================================================ Format panel
  // A hidden parent, so the Slide panel has inherited objects to list.
  slide('f-parent', { hidden: true });
  section('f-parent', 'Format panel');
  rect('f-parent', 'f-parent-band', 0, 520, 960, 20, 'accent1');
  text('f-parent', 'f-parent-text', 36, 490, 300, 'From the parent slide', { fontSize: 12, color: 'muted' });

  page(
    'f-slide',
    'F1 · The Slide panel',
    [
      '**F1.1** Click an empty part of the slide, so nothing is selected. The Format panel shows the slide: its number, its parent slide and whether it starts a section.',
      '**F1.2** Open the Parent slide list. This slide inherits from a hidden slide, whose band and caption appear at the bottom here.',
      '**F1.3** Look at the list of inherited objects, and hide one of them on this slide only.',
      '**F1.4** Type a name in Starts section, and see the slide list group the slides under it. Clear it again.',
    ],
    undefined,
    { parent: 'f-parent' },
  );
  note('f-slide', 'Nothing to select on this slide: the Slide panel shows when nothing is selected.', 90);

  page('f-rect', 'F2 · A rectangle: position, fill and outline', [
    '**F2.1** Select the rectangle. Look at Position and size: the small 9-point picker, X over Y, W over H, and the chain beside W and H. Turn the chain on and change the width.',
    '**F2.2** Pick another point in the 9-point picker and change X: that point of the rectangle moves to the new X.',
    '**F2.3** Below them, look at the rotation field with its angle icon and preset list, and the two flip buttons.',
    '**F2.4** Look at the Style, Fill, Outline and Opacity sections. Switch Fill to a linear gradient and back to solid.',
    '**F2.5** Below Opacity, look at the Text section for the words inside the rectangle, and at Edit points.',
    '**F2.6** Click a section\'s title to fold it, and click again to open it. Which sections would you keep folded?',
  ], undefined);
  rect('f-rect', 'f2-rect', 60, 110, 280, 160, 'accent1', { cornerRadius: 10, stroke: { color: 'text', width: 2, dash: 'solid', cap: 'butt', join: 'miter' }, text: { content: 'Words inside a rectangle' } });

  page('f-oval', 'F3 · Ovals, rings and slices', [
    '**F3.1** Select the ring. Its Format panel matches the rectangle\'s; look for anything that should differ for an oval.',
    '**F3.2** Drag the ring\'s inner yellow handle to the center: it snaps back to a whole oval. Undo.',
    '**F3.3** Select the pie slice and press the two flip buttons in Position and size. Each stays pressed while the slice is flipped.',
    '**F3.4** Should the hole and the slice angles also be numbers in the panel, beside the handles? Say so in your feedback.',
  ]);
  oval('f-oval', 'f3-ring', 60, 100, 180, 180, 'accent2', { hole: 0.5 });
  oval('f-oval', 'f3-pie', 300, 100, 180, 180, 'accent3', { startAngle: 0, endAngle: 270, stroke: { color: 'text', width: 1.5, dash: 'solid', cap: 'butt', join: 'miter' } });

  page('f-shapes', 'F4 · Preset shapes', [
    '**F4.1** Select the block arrow and look at its Block arrow section: direction, shaft, head and corner radius.',
    '**F4.2** Select the polygon and the star in turn and look at their sections: the number of sides or points and the other settings.',
    '**F4.3** Compare these sections with the yellow handles on each shape. Do the names match what the handles do?',
  ]);
  add('f-shapes', { type: 'shape', id: 'f4-arrow', kind: 'blockArrow', x: 40, y: 110, width: 200, height: 90, fill: 'accent2' });
  add('f-shapes', { type: 'shape', id: 'f4-polygon', kind: 'polygon', sides: 6, x: 280, y: 100, width: 120, height: 104, fill: 'accent4' });
  add('f-shapes', { type: 'shape', id: 'f4-star', kind: 'star', sides: 5, inner: 0.45, x: 430, y: 100, width: 120, height: 114, fill: 'accent5' });

  page('f-line', 'F5 · Lines', [
    '**F5.1** Select the line. Its first section gives the two ends as X and Y, instead of Position and size.',
    '**F5.2** Look at Line style: color, weight, dashes, caps and the arrowheads at each end. Change the start arrowhead.',
    '**F5.3** Does the line\'s panel feel consistent with the rectangle\'s on F2?',
  ]);
  add('f-line', { type: 'line', id: 'f5-line', x1: 60, y1: 260, x2: 520, y2: 120, endArrow: 'triangle', stroke: { color: 'accent1', width: 3, dash: 'dash', cap: 'butt', join: 'miter' } });

  page('f-path', 'F6 · Paths and Edit points', [
    '**F6.1** Select the path and look at its Path section: the corners and Edit points.',
    '**F6.2** Click Edit points. Select one point and look at what the panel offers for it, such as Corner point and Smooth point.',
    '**F6.3** Click Done editing points, and see the panel go back.',
  ]);
  add('f-path', {
    type: 'path',
    id: 'f6-path',
    closed: true,
    fill: '#cfe3f3',
    stroke: LINE,
    points: [
      { x: 80, y: 120 },
      { x: 300, y: 100 },
      { x: 380, y: 240 },
      { x: 200, y: 300 },
      { x: 90, y: 230 },
    ],
  });

  page('f-connector', 'F7 · Connectors', [
    '**F7.1** Select the connector between the two boxes and look at its Connector section and its Routing: straight or elbow.',
    '**F7.2** Move one of the boxes and see the connector follow. Then look at the panel again.',
  ]);
  rect('f-connector', 'f7-a', 60, 120, 140, 70, 'accent1', { text: { content: 'Data' } });
  rect('f-connector', 'f7-b', 380, 260, 140, 70, 'accent3', { text: { content: 'Model' } });
  add('f-connector', { type: 'connector', id: 'f7-link', from: { object: 'f7-a', anchor: 'right' }, to: { object: 'f7-b', anchor: 'left' }, routing: 'elbow', stroke: LINE, endArrow: 'triangle', points: [{ x: 200, y: 155 }, { x: 380, y: 295 }] });

  page('f-text', 'F8 · Text boxes', [
    '**F8.1** Select the text box. Look at the Text box section: margins, vertical alignment, autofit and the paragraph settings.',
    '**F8.2** Look at the Style section with its named styles, and save this box\'s look as a new style.',
    '**F8.3** Click into the text and select a word: does the panel change while you edit text? Should it?',
  ]);
  text('f-text', 'f8-text', 60, 110, 420, 'A text box with a few lines in it, so spacing and margins show.\n\nA second paragraph.', { fontSize: 18 }, { height: 160, autoHeight: false, fill: 'light' });

  page('f-block', 'F9 · Blocks', [
    '**F9.1** Select the theorem block and look at the Block section: kind, title and number.',
    '**F9.2** Change the kind to Definition and back, and see the block\'s look follow.',
  ]);
  s.push({ command: 'slide.addMarkdown', args: { slide: 'f-block', x: 60, y: 110, width: 460, fontSize: 18, markdown: '> [!theorem] Convergence\n> Gradient descent with a small enough step converges \\cite{boyd04}.' } });

  page('f-picture', 'F10 · Pictures and live pictures', [
    '**F10.1** Select the picture on the left. Look at the Picture section: where the picture comes from and how it fills its box.',
    '**F10.2** Press Flip Horizontal in Position and size and see the picture mirrored.',
    '**F10.3** Select the live picture on the right. Its section is called Live picture: the file it follows (Source), its Status and when the file was Modified.',
  ]);
  add('f-picture', { type: 'image', id: 'f10-picture', x: 40, y: 110, width: 250, height: 125, src: 'assets/landscape.svg' });
  add('f-picture', { type: 'image', id: 'f10-live', x: 320, y: 110, width: 250, height: 125, live: { path: '../live-figure.svg' } });

  page('f-table', 'F11 · Tables and live tables', [
    '**F11.1** Select the table on the top and look at the Table section: borders, the header and band fills, the border color and width, and the font size.',
    '**F11.2** Click one cell and look at what the panel shows for a cell.',
    '**F11.3** Select the live table below it, which follows people.csv. Look at its live table settings.',
  ]);
  add('f-table', {
    type: 'table',
    id: 'f11-table',
    x: 40,
    y: 100,
    width: 500,
    height: 120,
    data: [
      ['Method', 'Accuracy', 'Time (s)'],
      ['SGD', '0.882', '41.2'],
      ['Adam', '0.913', '38.7'],
    ],
  });
  add('f-table', { type: 'table', id: 'f11-live', x: 40, y: 260, width: 500, live: { path: '../people.csv' } });

  page('f-latex', 'F12 · LaTeX drawings', [
    '**F12.1** Select the drawing and look at the LaTeX section: the source, the preamble, the scale and Compile.',
    '**F12.2** Change a color in the source and compile it again.',
  ]);
  add('f-latex', {
    type: 'latex',
    id: 'f12-latex',
    x: 60,
    y: 110,
    width: 300,
    height: 140,
    scale: 1.5,
    preamble: '\\usepackage{tikz}',
    source: '\\begin{tikzpicture}\\draw[->, thick] (0,0) -- (2.5,0); \\draw[->, thick] (0,0) -- (0,1.2); \\draw[blue, thick] (0,0.1) .. controls (1,1.4) .. (2.4,0.3);\\end{tikzpicture}',
  });

  page('f-code', 'F13 · Code listings', [
    '**F13.1** Select the listing and look at the Code section: language, font size and line numbers.',
    '**F13.2** Change the language and see the colors change.',
  ]);
  add('f-code', { type: 'code', id: 'f13-code', x: 40, y: 110, width: 500, language: 'python', fontSize: 15, lineNumbers: true, source: 'def step(w, g, lr=0.1):\n    """One step of gradient descent."""\n    return w - lr * g\n' });

  page('f-refs', 'F14 · References', [
    '**F14.1** Select the references list and look at the References section: its font and size.',
    '**F14.2** The list shows every source cited in the deck; slide F9 cites one.',
  ]);
  add('f-refs', { type: 'references', id: 'f14-refs', x: 40, y: 110, width: 520, height: 120, fontSize: 14 });

  page('f-symbol', 'F15 · Symbols', [
    '**F15.1** Select the card, which is a symbol, and look at its Symbol section: the symbol it shows and its text.',
    '**F15.2** Is it clear from the panel which symbol this is, and what you can change on this card alone?',
  ]);
  rect('f-symbol', 'f15-card-bg', 60, 120, 200, 110, 'light', { cornerRadius: 8, stroke: { color: 'accent1', width: 1.5, dash: 'solid', cap: 'butt', join: 'miter' } });
  text('f-symbol', 'f15-card-name', 70, 160, 180, 'Ada', { fontSize: 22, bold: true, align: 'center' });
  s.push({ command: 'symbol.create', args: { slide: 'f-symbol', ids: ['f15-card-bg', 'f15-card-name'], name: 'Card', symbol: 'symbol-card' } });

  page('f-group', 'F16 · Groups, clipping and opacity masks', [
    '**F16.1** Select the plain group on the left and look at the Group section: the Clipping mask and Opacity mask boxes. Double-click the group to edit the objects inside it.',
    '**F16.2** Select the clipped picture in the middle: its Group section has Clipping mask on.',
    '**F16.3** Select the faded rectangle on the right: an opacity mask. Look at The others show and Invert the mask.',
  ]);
  rect('f-group', 'f16-g1', 40, 120, 90, 70, 'accent3');
  oval('f-group', 'f16-g2', 90, 160, 80, 80, 'accent4');
  s.push({ command: 'object.group', args: { slide: 'f-group', ids: ['f16-g1', 'f16-g2'], id: 'f16-group', name: 'A group' } });
  add('f-group', {
    type: 'group',
    id: 'f16-clip',
    name: 'Clipped picture',
    clip: true,
    children: [
      { type: 'image', id: 'f16-clip-picture', x: 200, y: 110, width: 200, height: 140, src: 'assets/landscape.svg' },
      { type: 'ellipse', id: 'f16-clip-shape', x: 230, y: 115, width: 140, height: 130, fill: 'accent1' },
    ],
  });
  add('f-group', {
    type: 'group',
    id: 'f16-mask',
    name: 'Faded rectangle',
    mask: { mode: 'luminance', invert: false },
    children: [
      { type: 'rect', id: 'f16-mask-rect', x: 430, y: 120, width: 140, height: 120, fill: 'accent2' },
      { type: 'rect', id: 'f16-mask-fade', x: 430, y: 120, width: 140, height: 120, fill: '#ffffff', gradient: { kind: 'linear', angle: 0, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] } },
    ],
  });

  page('f-multi', 'F17 · Several objects at once', [
    '**F17.1** Drag across the three objects to select them all. The panel names how many are selected and shows only the sections they share.',
    '**F17.2** Change the fill and the outline for all of them at once.',
    '**F17.3** Rotate them with the Rotate by field, and flip them with the flip buttons.',
  ]);
  rect('f-multi', 'f17-rect', 50, 120, 140, 90, 'accent1');
  oval('f-multi', 'f17-oval', 220, 120, 120, 120, 'accent3');
  add('f-multi', { type: 'shape', id: 'f17-star', kind: 'star', x: 370, y: 120, width: 120, height: 114, fill: 'accent5' });

  // ================================================================ Other panels
  page(
    'o-layers',
    'O1 · The Layers panel',
    [
      '**O1.1** Switch the right-hand panel from Format to Layers. Look at the list of objects on this slide, back to front.',
      '**O1.2** Rename a layer by double-clicking its name, and try its hide and lock boxes. Drag a layer to change the order.',
      '**O1.3** Look at the From the parent slide list at the bottom, and switch back to Format.',
    ],
    'Other panels',
    { parent: 'f-parent' },
  );
  rect('o-layers', 'o1-back', 60, 110, 200, 140, 'accent1', { name: 'Back card' });
  rect('o-layers', 'o1-front', 140, 170, 200, 140, 'accent3', { name: 'Front card' });

  page('o-notes', 'O2 · The speaker notes pane', [
    '**O2.1** Open the notes pane with the ▴ Notes bar under the slide. It holds this slide\'s notes, with math.',
    '**O2.2** Type in it, and drag its top edge to make it taller.',
    '**O2.3** Drag its top edge all the way down to close it again. Does the bar left behind read clearly as a way to open the notes?',
  ]);
  s.push({ command: 'slide.setNotes', args: { id: 'o-notes', notes: 'These are the speaker notes for slide O2. They can hold math too: $\\nabla f(x) = 0$.' } });

  page('o-slides', 'O3 · The slide list', [
    '**O3.1** Look at the slide list on the left: the thumbnails, the numbers, the section names and the child slides indented under their parents.',
    '**O3.2** Drag a slide to a new place and look at the line that shows where it will go; drop it back.',
    '**O3.3** Are the section names, the Hidden badges and the indents of child slides clear at a glance?',
  ]);

  page('o-edges', 'O4 · Pane edges and the status bar', [
    '**O4.1** Drag the edge of the slide list all the way shut: a thin Slides bar takes its place. Click it to open the list again. Do the same with the Format panel.',
    '**O4.2** Drag the edge between the slide and each panel to make the panel wider and narrower. Look at the Format panel at its narrowest.',
    '**O4.3** Look at the status bar at the bottom: slide number, saving, zoom and Fit.',
  ]);

  // ================================================================ Wrap-up
  slide('end');
  section('end', 'Wrap-up');
  heading('end', 'E · Overall impressions');
  text(
    'end',
    'end-text',
    36,
    84,
    540,
    [
      'Before you finish, think about the panels as a whole:',
      '',
      '- Is the order of the sections right for how you work?',
      '- Which sections would you fold away and never open?',
      '- What is in the panel that belongs in the ribbon, or the other way round?',
      '',
      'When you are done, close the app and tell me in chat. I will read the feedback on every slide.',
    ].join('\n'),
  );
  feedback('end', { x: 600, y: 20, width: 340, height: 500 });

  return s;
}

function landscapeSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5ff"/><stop offset="1" stop-color="#e8f4ff"/></linearGradient></defs>
  <rect width="600" height="300" fill="url(#sky)"/>
  <circle cx="470" cy="80" r="38" fill="#ffd166"/>
  <path d="M0 230 L140 120 L250 210 L360 100 L600 240 L600 300 L0 300 Z" fill="#5b8c5a"/>
  <path d="M0 260 L180 190 L330 250 L470 180 L600 260 L600 300 L0 300 Z" fill="#3d6b3c"/>
</svg>
`;
}
