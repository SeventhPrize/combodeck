# Shapes and Drawing

The **Draw** tab holds the shapes, lines and drawing tools, and the settings for their style, order
and alignment. This page shows how to draw, style and arrange shapes, and how to place them
precisely.

To try each step on example slides, click **Help › Example Slides › Shapes and Drawing**.

## Draw a shape

The **Shapes** group on the **Draw** tab holds the drawing tools. Click a tool and drag on the
slide. To use a tool's key instead, click an empty part of the slide first, so that nothing is
selected, then press the key and drag. With an object selected, the key types into the object's
text instead.

| Key | Tool |
|---|---|
| T | Text Box |
| R | Rectangle |
| O | Oval |
| L | Line |
| A | Arrow |
| C | Connector |
| P | Pen |
| F | Freeform |
| U | Measure |
| V | Back to selecting objects |

- Hold Shift while you drag to draw a square or a circle, or to keep a line at a multiple of 45°.
- The number next to **Polygon** sets the sides of the next polygon, and the number next to
  **Star** sets the points of the next star.
- Some shapes have a yellow handle. For example, the yellow handle of a rectangle rounds its
  corners.
- Double-click a closed shape to type a label in it.

## Draw lines and connectors

A line goes between two points. A connector goes between two shapes: drag from one shape to
another, and the ends of the connector attach to them. When a shape moves, its connectors follow
it. In the **Format** pane on the right, **Routing** makes a connector straight or turn at right
angles (**elbow**). **Elbow Connector** in the **Shapes** group draws an elbow connector from the
start.

The **Format** pane also sets the weight, dashes and arrowheads of a line.

## Draw with the Pen

The **Pen** (P) draws straight and curved paths. Click to add a corner point, and drag to add a
curved point. Click the first point to close the shape, or press Enter to finish an open path.

**Freeform** (F) draws straight segments: click each corner point, and click the first point to
close the shape. **Scribble** follows the mouse as you drag.

To change a path, select it and click **Edit points** in the **Format** pane, or double-click an
open path. Drag a point to move it. Click **Done editing points** when you finish. A rectangle, an
oval or another shape also has **Edit points**, which turns it into a path.

## Change the fill and the outline

The **Style** group on the **Draw** tab has three rows:

| Row | What it sets |
|---|---|
| **Fill** | The color inside a shape. **No fill** leaves it empty. |
| **Outline** | The color and weight (in points) of the outline. |
| **Text color** | The color and size of the text in the selected objects. |

The icon at the start of each row opens its full settings: gradients and opacity for the fill,
dashes, ends and corners for the outline, and the font. The same settings are in the **Format**
pane. **Recolor** lists the colors of the selected objects, and changes each color you pick to a
new one.

### Copy the look of an object

**Ctrl+Alt+C** (Copy Look) copies the fill, outline and text style of the selected object, and
**Ctrl+Alt+V** (Paste Look) gives that look to the objects you select next.

### Named styles

A named style keeps a look in the theme, so that objects that follow it change together. To make
one, select an object, type a name under **Style** in the **Format** pane, and click **Save style**.
To use it, choose its name under **Named style**. To change a style, give an object the new look
and save it under the same name: every object that follows the style changes with it. Changing
the fill, outline or text style of one object unlinks that object from its style. **Home › Theme**
lists the named styles of the deck and removes them.

## Align, order and group objects

The **Arrange** group on the **Draw** tab lines objects up, puts one in front of another, and
groups them.

- **Align** ▾ lines up the selected objects by their left edges, centers, right edges, tops,
  middles or bottoms, and spaces them evenly with **Distribute Horizontally** and **Distribute
  Vertically**. **Relative to** chooses whether objects line up with each other (**Selection**) or
  with the slide (**Slide**). **Keep spacing** moves the selection as one block.
- The two rows of buttons beside **Front** and **Back** change which object is in front.
- **Group** (Ctrl+G) makes the selected objects into one group, and **Ungroup** (Ctrl+Shift+G)
  splits it up again. Double-click an object in a group to select it alone, and press Escape to
  leave the group.

| Key | What it does |
|---|---|
| Ctrl+Shift+] | Bring to Front |
| Ctrl+] | Bring Forward |
| Ctrl+[ | Send Backward |
| Ctrl+Shift+[ | Send to Back |
| Ctrl+G | Group |
| Ctrl+Shift+G | Ungroup |

The **Layers** tab of the pane on the right lists the objects on the slide, from front to back.

## Copy and repeat

| To do this | Do this |
|---|---|
| Duplicate the selection | Press Ctrl+D. Move the copy, and the next Ctrl+D places a new copy the same distance and angle from the last one. |
| Drag a copy | Hold Ctrl while you drag. |
| Make a grid of copies | Click **Repeat** in the **Transform** group, and set the rows, the columns and the gaps. |
| Repeat the last move, rotation or resize | Press F4, or click **Repeat Transform** in the **Transform** group. |
| Rotate by 15° | Press Alt+< or Alt+>. |
| Flip | Click **Flip** ▾ in the **Transform** group. |

## Place objects precisely

- **Position & Size** on the **Draw** tab takes exact numbers for the position and size of the
  selected object. The **Format** pane has the same fields, with a choice of which point of the
  object the position refers to.
- **View › Show Grid** (Ctrl+') shows a grid, and **Snap to Grid** makes objects move in steps of
  the grid. **Spacing** sets the size of the grid.
- The **Guides** group on the **View** tab adds vertical and horizontal guides. Drag a guide to
  move it, or drag it off the slide to remove it. Objects snap to guides, and to the edges and
  centers of other objects.
- Hold Alt while you drag to turn snapping off.
- **Measure** (U) measures the distance between two points. Click a shape to see its area and
  perimeter, or a line to see its length.
- An arrow key moves the selected objects by one step. Shift+arrow moves them further, and
  Ctrl+arrow moves them less. **Arrow keys move** on the **View** tab sets the step.
- **Units** on the **View** tab chooses points, millimeters, centimeters, inches or pixels for every field.

## Combine shapes

The **Combine** group on the **Draw** tab makes one shape out of several overlapping shapes:

| Button | Result |
|---|---|
| **Unite Shapes** | The area of all the shapes |
| **Intersect Shapes** | The area where all the shapes overlap |
| **Subtract Front Shapes** | The back shape, without the shapes in front of it |
| **Exclude Overlap** | The area that only one shape covers |

The **Path** group turns an outline into a filled shape (**Outline Stroke**), or any shape into a
path with points (**Convert to Path**).

## Clip objects to a shape

A clipping mask shows the objects below a shape only inside that shape. Put the shape in front of
the objects, select them all, and click **Clip** in the **Clip & Mask** group. The shape on top is
the mask, and it is not drawn. Double-click an object inside the mask to select it and move it.
**Release** undoes the mask.

**Mask** makes an opacity mask instead: where the shape on top is light, the objects show, and
where it is dark, they fade. A shape with a gradient from white to black makes the objects fade
out.

## Quick reference

| To do this | Do this |
|---|---|
| Draw a rectangle, an oval or a text box | With nothing selected, press R, O or T, then drag on the slide. |
| Draw a line, an arrow or a connector | With nothing selected, press L, A or C, then drag. |
| Draw a path | With nothing selected, press P for the Pen or F for Freeform. |
| Keep proportions or angles | Hold Shift while you drag. |
| Copy the look of an object | Press Ctrl+Alt+C, then Ctrl+Alt+V on another object. |
| Group or ungroup | Press Ctrl+G or Ctrl+Shift+G. |
| Bring to front or send to back | Press Ctrl+Shift+] or Ctrl+Shift+[. |
| Duplicate, or repeat the last move | Press Ctrl+D, or F4. |
| Show the grid | Press Ctrl+'. |
| Measure a distance | With nothing selected, press U and drag. |
