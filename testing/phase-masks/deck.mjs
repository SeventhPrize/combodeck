/**
 * The mask tutorial (panel review): a handful of slides that teach clipping and opacity masks by
 * doing, so the user can judge them. Each slide has finished examples, loose objects to make one
 * from, numbered steps and a feedback box. `pnpm sandbox masks` builds it in
 * ~/combodeck-sandbox/phase-masks.
 */
import { cp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const title = 'ComboDeck mask tutorial';
export const deckName = 'masks.combodeck';

const here = dirname(fileURLToPath(import.meta.url));
const STEPS = { x: 600, y: 20, width: 340, height: 330 };
const FEEDBACK = { x: 600, y: 362, width: 340, height: 158 };
const PICTURE = 'assets/landscape.svg';

/** The phase 3 deck's theme and files, and a picture to mask. */
export async function prepare({ root, deck }) {
  await cp(join(here, '..', 'phase-3', 'files'), root, { recursive: true });
  await writeFile(join(deck, 'assets', 'landscape.svg'), landscapeSvg());
  const file = join(deck, 'deck.json');
  const json = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, `${JSON.stringify({ ...json, theme: '../theme.json' }, null, 2)}\n`);
}

/** The command script that fills the deck. */
export function steps() {
  const s = [];
  const add = (slide, object) => s.push({ command: 'object.add', args: { slide, object } });
  let last;
  const slide = (id) => {
    s.push({ command: 'slide.add', args: { id, ...(last ? { after: last } : {}) } });
    last = id;
  };
  const heading = (id, text) =>
    add(id, { type: 'text', id: `${id}-title`, x: 36, y: 24, width: 540, height: 40, style: { fontSize: 24, bold: true, fontFamily: 'heading', color: 'accent1' }, content: text });
  const stepsBox = (id, list) =>
    add(id, {
      type: 'text',
      id: `${id}-steps`,
      name: 'Steps',
      ...STEPS,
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
      placeholder: 'Your feedback on this slide: click here and type.',
      content: '',
    });
  const text = (slideId, id, x, y, width, content, style = {}) =>
    add(slideId, { type: 'text', id, x, y, width, height: 30, style: { fontSize: 15, ...style }, content });
  const caption = (slideId, id, x, y, width, content) => text(slideId, id, x, y, width, content, { fontSize: 12, color: 'muted', align: 'center' });
  const page = (id, head, list) => {
    slide(id);
    heading(id, head);
    stepsBox(id, list);
    feedback(id);
  };
  const picture = (id, x, y, width = 240, height = 120) => ({ type: 'image', id, name: 'Picture', x, y, width, height, src: PICTURE });
  const fade = (stops, extra = {}) => ({ kind: 'linear', angle: 0, stops, ...extra });
  const W = '#ffffff';
  const K = '#000000';

  // ================================================================ 0 · Start
  slide('welcome');
  heading('welcome', 'Masks, step by step');
  text(
    'welcome',
    'welcome-text',
    36,
    84,
    540,
    [
      'A **mask** decides which parts of other objects show. It is a group whose **topmost object is the mask**: that object is not drawn, it only shapes or fades the objects under it.',
      '',
      'ComboDeck has two kinds, both in **Draw › Clip & Mask**:',
      '',
      '- **Clip**: the others show only inside the mask shape, with a hard edge.',
      '- **Mask** (an opacity mask): the others fade where the mask is dark or see-through. A gradient on top gives a soft fade.',
      '',
      'Each slide has finished examples to click, loose objects to make your own from, numbered steps on the right and a dashed box for your feedback.',
      '',
      'This is a copy made for testing; change anything. To start again, close the app and run `pnpm sandbox masks --reset`.',
    ].join('\n'),
  );
  feedback('welcome', { x: 600, y: 20, width: 340, height: 500 });

  // ================================================================ 1 · What a mask does
  page('m-what', 'M1 · What a mask does', [
    '**M1.1** On the left are a picture and an oval, apart. On the right is the same pair made into a clipping mask: the oval was put on top of the picture, then both were selected and grouped with **Clip**.',
    '**M1.2** Click the masked picture on the right. The Format panel shows a **Group** section with **Clipping mask** ticked.',
    '**M1.3** Open the Layers panel. The group holds two objects: the oval on top (the mask) and the picture under it.',
    '**M1.4** Untick **Clipping mask** in the panel. The oval comes back as a plain shape on top of the picture. Tick it again.',
  ]);
  add('m-what', picture('m1-picture', 36, 110, 200, 100));
  add('m-what', { type: 'ellipse', id: 'm1-oval', name: 'Oval', x: 36, y: 230, width: 130, height: 110, fill: 'accent1' });
  caption('m-what', 'm1-cap1', 36, 350, 200, 'The parts: a picture and an oval');
  add('m-what', {
    type: 'group',
    id: 'm1-clip',
    name: 'Picture in an oval',
    clip: true,
    children: [picture('m1-clip-picture', 290, 160, 280, 140), { type: 'ellipse', id: 'm1-clip-oval', name: 'Mask oval', x: 330, y: 160, width: 200, height: 140, fill: 'accent1' }],
  });
  caption('m-what', 'm1-cap2', 300, 350, 260, 'The oval on top clips the picture');
  text('m-what', 'm1-arrow', 250, 200, 40, '→', { fontSize: 28, color: 'muted' });

  // ================================================================ 2 · Clipping mask
  page('m-clip', 'M2 · Make a clipping mask', [
    '**M2.1** Drag the star onto the picture, so it covers the part you want to keep. The mask must be **in front**: if the star is behind, use **Bring to Front**.',
    '**M2.2** Select both: drag a box around them, or click one and Shift+click the other.',
    '**M2.3** Click **Draw › Clip & Mask › Clip**. The picture now shows only inside the star, and the two are one group.',
    '**M2.4** Move the group: the picture and its star move together. Resize it: both scale.',
    '**M2.5** Undo (Ctrl+Z) takes you back to the loose star and picture in one step.',
  ]);
  add('m-clip', picture('m2-picture', 36, 110, 300, 150));
  add('m-clip', { type: 'shape', id: 'm2-star', name: 'Star', kind: 'star', sides: 5, inner: 0.45, x: 380, y: 120, width: 160, height: 152, fill: 'accent5' });
  caption('m-clip', 'm2-cap', 36, 290, 540, 'Your turn: the star and the picture are loose.');
  add('m-clip', {
    type: 'group',
    id: 'm2-done',
    name: 'Finished example',
    clip: true,
    children: [picture('m2-done-picture', 230, 330, 180, 90), { type: 'shape', id: 'm2-done-star', name: 'Mask star', kind: 'star', sides: 5, inner: 0.45, x: 270, y: 325, width: 100, height: 95, fill: 'accent5' }],
  });
  caption('m-clip', 'm2-cap2', 200, 425, 240, 'What you should end up with');

  // ================================================================ 3 · Fading with a gradient
  page('m-fade', 'M3 · Fade with a gradient', [
    '**M3.1** The rectangle on the right has a gradient from **white** (left) to **black** (right). Drag it onto the picture so it covers it.',
    '**M3.2** Select both, then click **Draw › Clip & Mask › Mask**. Where the rectangle was white the picture shows fully; where it was black the picture is gone; grey is in between.',
    '**M3.3** The rectangle is not drawn any more: it only fades. Click the group and look at the Group section: **Opacity mask** is ticked.',
    '**M3.4** Try the finished example at the bottom: it fades the picture into the slide from top to bottom.',
  ]);
  add('m-fade', picture('m3-picture', 36, 100, 260, 130));
  add('m-fade', { type: 'rect', id: 'm3-fader', name: 'White to black', x: 320, y: 100, width: 260, height: 130, fill: W, gradient: fade([{ offset: 0, color: W }, { offset: 1, color: K }]), stroke: { color: 'muted', width: 0.75, dash: 'solid', cap: 'butt', join: 'miter' } });
  caption('m-fade', 'm3-cap', 36, 240, 540, 'Your turn: the picture and a white-to-black rectangle.');
  add('m-fade', {
    type: 'group',
    id: 'm3-done',
    name: 'Fades downwards',
    mask: { mode: 'luminance', invert: false },
    children: [picture('m3-done-picture', 160, 290, 280, 140), { type: 'rect', id: 'm3-done-fader', name: 'Mask gradient', x: 160, y: 290, width: 280, height: 140, fill: W, gradient: fade([{ offset: 0.2, color: W }, { offset: 1, color: K }], { angle: 90 }) }],
  });
  caption('m-fade', 'm3-cap2', 160, 440, 280, 'Finished: the picture fades out at the bottom');

  // ================================================================ 4 · Light vs opaque
  page('m-modes', 'M4 · Light or opaque', [
    'An opacity mask reads its top object one of two ways, set in the Group section under **The others show**.',
    '**M4.1** Left: **Where the mask is light**. The mask has three bands, white, grey and dark grey, so the picture shows fully, half, and barely.',
    '**M4.2** Right: **Where the mask is opaque**. The mask is a dark blue that fades to **see-through** (its gradient stop has 0% opacity). Its color does not matter, only how solid it is.',
    '**M4.3** Click the right group and switch it to **Where the mask is light**: the picture goes dim, because dark blue is not light. Switch it back.',
    '**M4.4** Rule of thumb: use light for black-and-white masks and pictures as masks; use opaque when the mask is colored and fades to transparent.',
  ]);
  add('m-modes', {
    type: 'group',
    id: 'm4-light',
    name: 'Mask by lightness',
    mask: { mode: 'luminance', invert: false },
    children: [
      picture('m4-light-picture', 36, 150, 260, 130),
      {
        type: 'rect',
        id: 'm4-light-bands',
        name: 'Three grey bands',
        x: 36,
        y: 150,
        width: 260,
        height: 130,
        fill: W,
        gradient: fade([
          { offset: 0, color: W },
          { offset: 0.333, color: W },
          { offset: 0.333, color: '#808080' },
          { offset: 0.667, color: '#808080' },
          { offset: 0.667, color: '#262626' },
          { offset: 1, color: '#262626' },
        ]),
      },
    ],
  });
  caption('m-modes', 'm4-cap1', 36, 295, 260, 'Light: white, grey, dark grey bands');
  add('m-modes', {
    type: 'group',
    id: 'm4-alpha',
    name: 'Mask by opacity',
    mask: { mode: 'alpha', invert: false },
    children: [
      picture('m4-alpha-picture', 316, 150, 260, 130),
      { type: 'rect', id: 'm4-alpha-fader', name: 'Blue fading to clear', x: 316, y: 150, width: 260, height: 130, fill: '#1f3a93', gradient: fade([{ offset: 0, color: '#1f3a93' }, { offset: 1, color: '#1f3a93', opacity: 0 }]) },
    ],
  });
  caption('m-modes', 'm4-cap2', 316, 295, 260, 'Opaque: dark blue fading to see-through');

  // ================================================================ 5 · Invert
  page('m-invert', 'M5 · Invert: spotlight and vignette', [
    '**M5.1** **Invert the mask** swaps what shows and what hides.',
    '**M5.2** Left, a **spotlight**: a dark rectangle masked by a soft white oval, with Invert ticked. The rectangle shows everywhere except the oval, so the picture behind looks lit in the middle.',
    '**M5.3** Click the dark overlay and untick **Invert the mask**: now only the oval is dark. Tick it again.',
    '**M5.4** Right, a **vignette**: the picture masked by a radial gradient, white in the middle and black at the edges, so it fades into the slide. Tick Invert on it: the middle disappears instead.',
  ]);
  add('m-invert', picture('m5-spot-picture', 36, 150, 260, 130));
  add('m-invert', {
    type: 'group',
    id: 'm5-spot',
    name: 'Spotlight overlay',
    mask: { mode: 'luminance', invert: true },
    children: [
      { type: 'rect', id: 'm5-spot-dark', name: 'Dark overlay', x: 36, y: 150, width: 260, height: 130, fill: K, fillOpacity: 0.7 },
      { type: 'ellipse', id: 'm5-spot-oval', name: 'Soft oval', x: 101, y: 160, width: 130, height: 110, fill: W, gradient: { kind: 'radial', stops: [{ offset: 0, color: W }, { offset: 0.6, color: W }, { offset: 1, color: K }] } },
    ],
  });
  caption('m-invert', 'm5-cap1', 36, 295, 260, 'Spotlight: an inverted soft oval');
  add('m-invert', {
    type: 'group',
    id: 'm5-vignette',
    name: 'Vignette',
    mask: { mode: 'luminance', invert: false },
    children: [
      picture('m5-vig-picture', 316, 150, 260, 130),
      { type: 'rect', id: 'm5-vig-fader', name: 'Radial gradient', x: 316, y: 150, width: 260, height: 130, fill: W, gradient: { kind: 'radial', stops: [{ offset: 0, color: W }, { offset: 0.55, color: W }, { offset: 1, color: K }] } },
    ],
  });
  caption('m-invert', 'm5-cap2', 316, 295, 260, 'Vignette: a radial gradient');

  // ================================================================ 6 · Editing later
  page('m-edit', 'M6 · Change a mask later', [
    '**M6.1** Double-click the masked picture (or click **Edit inside the group** in the panel). The rest of the slide dims; you are now inside the group.',
    '**M6.2** Click where the mask is. Because the mask is not drawn, the easiest way to pick it is the Layers panel: it is the **topmost** row.',
    '**M6.3** Move or resize the mask: the faded part follows. Change its gradient in the Fill section, for example move a stop, and watch the fade change.',
    '**M6.4** Press Esc to leave the group.',
    '**M6.5** To undo the mask for good, select the group and click **Draw › Clip & Mask › Release**: the mask becomes a normal shape again, on top of the picture.',
  ]);
  add('m-edit', {
    type: 'group',
    id: 'm6-group',
    name: 'Picture with a side fade',
    mask: { mode: 'luminance', invert: false },
    children: [
      picture('m6-picture', 60, 110, 480, 240),
      { type: 'rect', id: 'm6-fader', name: 'Mask gradient', x: 60, y: 110, width: 480, height: 240, fill: W, gradient: fade([{ offset: 0, color: K }, { offset: 0.3, color: W }, { offset: 0.7, color: W }, { offset: 1, color: K }]) },
    ],
  });
  caption('m-edit', 'm6-cap', 60, 360, 480, 'Faded at both sides: edit the mask to change where it fades');

  // ================================================================ Wrap-up
  slide('end');
  heading('end', 'Overall impressions');
  text(
    'end',
    'end-text',
    36,
    84,
    540,
    [
      'Before you finish, think about masks as a whole:',
      '',
      '- Was it clear that the **topmost** object is the mask?',
      '- Are **Clip** and **Mask** the right names, and in the right place on the Draw tab?',
      '- Was **The others show** (light or opaque) easy to understand?',
      '- Was it easy to find and change the mask once it was made?',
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
