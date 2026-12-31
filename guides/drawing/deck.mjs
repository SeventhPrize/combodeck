/**
 * The Shapes and Drawing guide, as slides (decision 0054): shapes, lines and connectors, the Pen,
 * styles, arranging, repeating, placing precisely, combining shapes and clipping. The page is
 * `docs/guide/drawing.md`.
 */
import { guideKit, LEFT } from '../guideKit.mjs';

export const title = 'Shapes and Drawing in ComboDeck';
export const deckName = 'drawing.combodeck';

const LINE = { color: 'accent1', width: 1.5 };

export function steps() {
  const k = guideKit();
  const box = (slide, id, name, x, y, width, height, fill = 'light', more = {}) =>
    k.add(slide, { type: 'rect', id, name, x, y, width, height, fill, stroke: LINE, ...more });

  k.cover('Shapes and Drawing', 'The **Draw** tab holds the shapes, lines and drawing tools, and the settings for their style, order and alignment. This guide shows how to draw, style and arrange shapes, and how to place them precisely.');

  // ================================================================ 1 · Shapes
  let y = k.page('shapes', {
    heading: 'Draw a shape',
    text: 'The **Shapes** group on the **Draw** tab holds the drawing tools. Click a tool, or press its key with nothing selected, and drag on the slide.',
    textHeight: 90,
    steps: [
      'Click an empty part of the slide, so that nothing is selected. Press **R** and drag to draw a rectangle. Do the same with **O** for an oval.',
      'Hold Shift while you drag to draw a square or a circle.',
      'Choose 6 in the number next to **Polygon** on the **Draw** tab, then click **Polygon** and drag. The number next to **Star** sets its points in the same way.',
      'Select the example rectangle and drag its yellow handle to round its corners.',
      'Double-click a shape to type a label in it.',
    ],
  });
  box('shapes', 'shapes-rect', 'Example rectangle', LEFT, y + 10, 200, 110);

  // ================================================================ 2 · Lines and connectors
  y = k.page('lines', {
    heading: 'Draw lines and connectors',
    text: 'A line goes between two points. A connector goes between two shapes and follows them when they move.',
    textHeight: 90,
    steps: [
      'Click an empty part of the slide, press **L**, and drag to draw a line. Hold Shift to keep the line at a multiple of 45°. Do the same with **A** to draw an arrow.',
      'Click an empty part of the slide, press **C**, and drag from the left box to the right box. The ends of the connector attach to the boxes.',
      'Drag the right box down. The connector follows it.',
      'In the **Format** pane on the right, set **Routing** to **elbow**. The connector now turns at right angles.',
    ],
    note: 'The Format pane also sets the line\'s weight, dashes and arrowheads.',
  });
  box('lines', 'lines-a', 'Left box', LEFT, y + 20, 150, 80);
  box('lines', 'lines-b', 'Right box', LEFT + 330, y + 20, 150, 80);

  // ================================================================ 3 · Pen and points
  y = k.page('pen', {
    heading: 'Draw with the Pen',
    text: 'The **Pen** (P) draws straight and curved paths. **Freeform** (F) draws straight segments, and **Scribble** follows the mouse.',
    textHeight: 90,
    steps: [
      'Click an empty part of the slide and press **P**. Click to add a corner point, and drag to add a curved point. Click the first point to close the shape.',
      'Click an empty part of the slide, press **F**, and click a few points. Press Enter to finish an open path.',
      'Select the example path. In the **Format** pane, click **Edit points**. Drag a point to move it.',
      'Click **Done editing points** when you finish.',
    ],
    note: 'A rectangle, an oval or another shape also has **Edit points**, which turns it into a path.',
  });
  k.add('pen', {
    type: 'path',
    id: 'pen-path',
    name: 'Example path',
    closed: true,
    fill: 'light',
    stroke: LINE,
    points: [
      { x: LEFT + 20, y: y + 120 },
      { x: LEFT + 110, y: y + 20 },
      { x: LEFT + 230, y: y + 60 },
      { x: LEFT + 300, y: y + 140 },
      { x: LEFT + 150, y: y + 170 },
    ],
  });

  // ================================================================ 4 · Style
  y = k.page('style', {
    heading: 'Change the fill and the outline',
    text: 'The **Style** group on the **Draw** tab sets the fill, the outline and the text color. The **Format** pane holds more settings, such as gradients and dashes.',
    textHeight: 110,
    steps: [
      'Select the left box. Click **Fill** in the **Style** group and pick a color. Then pick an **Outline** color and type 4 as the outline weight.',
      'With the left box selected, press **Ctrl+Alt+C** (Copy Look). Select the right box and press **Ctrl+Alt+V** (Paste Look). The right box now looks like the left box.',
      'In the **Format** pane, under **Style**, type `Callout` as a new style name and click **Save style**. The theme keeps the look under that name.',
      'Draw another rectangle, and choose **Callout** under **Named style**.',
    ],
  });
  box('style', 'style-a', 'Left box', LEFT, y + 10, 200, 100);
  box('style', 'style-b', 'Right box', LEFT + 260, y + 10, 200, 100, 'accent2');

  // ================================================================ 5 · Arrange
  y = k.page('arrange', {
    heading: 'Align, order and group objects',
    text: 'The **Arrange** group on the **Draw** tab lines objects up, puts one in front of another, and groups them.',
    textHeight: 90,
    steps: [
      'Drag a box around the three circles to select them. Click **Align** ▾ and click **Align Middle**, then **Distribute Horizontally**.',
      'Select the square and press **Ctrl+Shift+]**, or click **Bring to Front** in the **Arrange** group. The square moves in front of the orange circle.',
      'Select the three circles again and press **Ctrl+G** to group them. Drag the group to move them together.',
      'Double-click a circle in the group to select it alone. Press Escape to leave the group.',
    ],
    note: 'Under **Align** ▾, **Relative to** chooses whether objects line up with each other or with the slide.',
  });
  const dot = (i, dx, dy, fill) =>
    k.add('arrange', { type: 'ellipse', id: `arrange-dot${i}`, name: `Circle ${i}`, x: LEFT + dx, y: y + dy, width: 70, height: 70, fill, stroke: LINE });
  box('arrange', 'arrange-square', 'Square', LEFT + 170, y + 50, 70, 70, 'light');
  dot(1, 0, 40, 'accent1');
  dot(2, 150, 10, 'accent2');
  dot(3, 380, 70, 'accent3');

  // ================================================================ 6 · Repeat
  y = k.page('repeat', {
    heading: 'Copy and repeat',
    text: 'Copies keep the same step from one to the next, so a row or a grid of shapes takes a few keys.',
    textHeight: 90,
    steps: [
      'Select the circle and press **Ctrl+D** to duplicate it. Drag the copy to the right.',
      'Press **Ctrl+D** again. The new copy sits the same distance to the right.',
      'Select the square and click **Repeat** in the **Transform** group. Set 2 rows and 4 columns and click **OK**.',
      'Rotate a shape by 15° with **Alt+>**, then press **F4**. F4 repeats the last move, rotation or resize on the selected objects.',
    ],
    note: 'Ctrl+drag drags a copy of the selection.',
  });
  k.add('repeat', { type: 'ellipse', id: 'repeat-dot', name: 'Circle', x: LEFT, y: y + 10, width: 50, height: 50, fill: 'accent2', stroke: LINE });
  box('repeat', 'repeat-square', 'Square', LEFT, y + 100, 50, 50, 'accent3');

  // ================================================================ 7 · Precision
  y = k.page('precise', {
    heading: 'Place objects precisely',
    text: 'The **View** tab shows a grid and guides, and measures distances. The **Position & Size** fields on the **Draw** tab take exact numbers.',
    textHeight: 110,
    steps: [
      'Press **Ctrl+\'** to show the grid. Click **Snap to Grid** on the **View** tab and drag the box. It moves in steps of the grid.',
      'Select the box and type 100 in the width field under **Position & Size** on the **Draw** tab.',
      'Click an empty part of the slide, press **U**, and drag from the box to the circle. ComboDeck shows the distance between them. Press Escape to finish.',
      'Select the box and press an arrow key to move it by one step. Shift moves it further, and Ctrl moves it less.',
    ],
    note: '**Arrow keys move** on the **View** tab sets the step. Holding Alt while you drag turns snapping off.',
  });
  box('precise', 'precise-box', 'Box', LEFT, y + 20, 120, 80);
  k.add('precise', { type: 'ellipse', id: 'precise-dot', name: 'Circle', x: LEFT + 300, y: y + 20, width: 80, height: 80, fill: 'accent2', stroke: LINE });

  // ================================================================ 8 · Combine
  y = k.page('combine', {
    heading: 'Combine shapes',
    text: 'The **Combine** group on the **Draw** tab makes one shape out of several overlapping shapes.',
    textHeight: 90,
    steps: [
      'Select both circles and click **Unite Shapes**. They become one shape.',
      'Press **Ctrl+Z**. With both circles selected, click **Subtract Front Shapes**. The front circle cuts a bite out of the back circle.',
      'Undo again and try **Intersect Shapes** and **Exclude Overlap**.',
    ],
    note: 'The **Path** group turns an outline into a filled shape (**Outline Stroke**), or any shape into a path with points (**Convert to Path**).',
  });
  k.add('combine', { type: 'ellipse', id: 'combine-back', name: 'Back circle', x: LEFT, y: y + 10, width: 150, height: 150, fill: 'accent1', stroke: LINE });
  k.add('combine', { type: 'ellipse', id: 'combine-front', name: 'Front circle', x: LEFT + 90, y: y + 10, width: 150, height: 150, fill: 'accent2', stroke: LINE });

  // ================================================================ 9 · Clip
  y = k.page('clip', {
    heading: 'Clip objects to a shape',
    text: 'A clipping mask shows the objects below a shape only inside that shape. The shape on top is the mask, and it is not drawn.',
    textHeight: 110,
    steps: [
      'Drag a box around the stripes and the star to select them all.',
      'Click **Clip** in the **Clip & Mask** group. The stripes show only inside the star.',
      'Double-click a stripe to select it inside the mask, and drag it.',
      'Select the masked group and click **Release** to undo the mask.',
    ],
    note: '**Mask** makes an opacity mask instead: where the shape on top is light, the objects show, and where it is dark, they fade.',
  });
  ['accent1', 'accent2', 'accent3', 'accent5'].forEach((fill, i) =>
    k.add('clip', { type: 'rect', id: `clip-stripe${i + 1}`, name: `Stripe ${i + 1}`, x: LEFT, y: y + 10 + 40 * i, width: 220, height: 40, fill }),
  );
  k.add('clip', { type: 'shape', id: 'clip-star', name: 'Star', kind: 'star', sides: 5, inner: 0.45, x: LEFT + 30, y: y + 5, width: 170, height: 165, fill: 'light', stroke: LINE });

  k.quickRef([
    ['Draw a rectangle, an oval or a text box', 'With nothing selected, press R, O or T, then drag on the slide.'],
    ['Draw a line, an arrow or a connector', 'With nothing selected, press L, A or C, then drag.'],
    ['Draw a path', 'With nothing selected, press P for the Pen or F for Freeform.'],
    ['Keep proportions or angles', 'Hold Shift while you drag.'],
    ['Copy the look of an object', 'Ctrl+Alt+C, then Ctrl+Alt+V on another object.'],
    ['Group or ungroup', 'Ctrl+G or Ctrl+Shift+G.'],
    ['Bring to front or send to back', 'Ctrl+Shift+] or Ctrl+Shift+[.'],
    ['Duplicate, or repeat the last move', 'Ctrl+D, or F4.'],
    ['Show the grid', 'Press Ctrl+\'.'],
    ['Measure a distance', 'With nothing selected, press U and drag.'],
  ]);
  return k.steps;
}
