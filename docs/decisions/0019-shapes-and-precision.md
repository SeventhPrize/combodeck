# 0019 — Shapes and precision (M14)

**Status:** accepted · 2026-12-25

## Context

M14 adds the drawing precision of an introductory Illustrator course to a PowerPoint-like editor:
preset shapes with adjustment handles, Bézier points and a pen, corner rounding on any vertex,
repeat transform and tiling, group isolation and a measure tool (PLAN M14).

## Preset shapes are a `shape` object, not a path

Until M13 the polygon and block arrow tools made `path` objects: their points were baked in, so
stretching a block arrow stretched its head, and nothing could be adjusted after drawing.

Now they make a `shape` object: a box (`x y width height rotation`, like a rectangle) plus a
`kind` (`blockArrow`, `polygon` or `star`) and a few parameters:

- `direction` (block arrow): the way the arrow points within its box.
- `shaft` (block arrow): the shaft's thickness as a fraction of the box's thickness.
- `head` (block arrow): the head's length as a multiple of the box's thickness, capped at the box's
  length. Because it is relative to the thickness and not to the length, stretching an arrow makes
  the shaft longer and keeps the head the same.
- `sides` (polygon and star): the number of sides or points.
- `inner` (star): the inner radius as a fraction of the outer one.
- `cornerRadius`: rounds every corner of the outline, as on a rectangle.

The outline is computed (`shapePoints` in `core/src/paths.ts`), so renderers, hit-testing and export
share one function. Yellow diamond handles drag the parameters (`shapeHandles`, `adjustShape`); the
Properties panel has the same values as fields.

**Convert to path** (`object.convertToPath`) turns a shape, a rectangle or an oval into a `path` with
the same outline, look and text, for free editing; the **Edit points** button does this first.

Options considered: keeping paths and storing the parameters beside the points (two sources of
truth that drift as soon as a point is edited), or one object type per preset (more schema for the
same box behaviour).

## Bézier points and the pen

A path point may carry `in` and `out` control points (slide coordinates). A segment is a cubic
Bézier when either of its end points has a handle on that side; otherwise it is straight. The
format stays readable: a polygon is still a list of `{x, y}`.

The **pen** (Insert tab) follows Illustrator: click for a corner point, drag for a smooth point with
symmetric handles, click the first point to close, Enter, Escape or a double-click to finish an
open path, and Shift for steps of 45°. In point editing, every curved point shows its handles;
dragging one moves its partner symmetrically (Alt breaks the symmetry). The
**Smooth point** and **Corner point** buttons add or remove handles. Path bounds include the bulge
of the curves (`pathBounds`).

## Rounding handles on every corner

In point editing, each corner that can be rounded shows a small circle on its inward bisector; drag
it to set that corner's `r`, as Illustrator's live corners do. The handle sits a little way past
the arc so it is never on top of the vertex handle. Corners next to a curved segment are not
rounded, since an arc between a curve and a line has no single natural tangent point.

## Repeat transform, Ctrl+D and tiling

- **F4** (Arrange › Again) repeats the last move, rotation or resize on the current selection. The
  app records transforms from the commands it runs (`onDispatch` in the store), adding up the steps
  of one drag, so a drag, a nudge, a panel field and a script step are all repeatable.
- **Ctrl+D** duplicates. The first copy lands 10 pt down and to the right. If the selection is still
  the copy from the last Ctrl+D, perhaps moved, turned or resized since, the next copy takes the
  same step from it, as in PowerPoint: duplicate, move the copy, then Ctrl+D lays out a row.
- **Repeat** (Arrange) opens a dialog for a grid of rows and columns with gaps between copies.

Core commands: `object.duplicate` (`dx`, `dy`) and `object.repeat` (`rows`, `columns`, `gapX`,
`gapY`; at most 1000 copies). Copied connectors attach to the copies of the objects they joined.

Ctrl+D used to be duplicate-in-place via the clipboard; F4 was unused.

## Group isolation and the siblings rule

Double-clicking a group (or **Edit inside the group** in the panel) isolates it: its children are
selected, moved and edited like top-level objects, and the rest of the slide is dimmed and locked.
Double-clicking outside the group, Escape with nothing selected, or **Done** leaves. New objects
drawn while isolated go into the group (`object.add` takes `group`).

The canvas does this with a view: it shows the slide with the group's children lifted to the top
level and the other objects dimmed and locked, so every existing gesture works unchanged.

The core commands that act on several objects (`object.move`, `delete`, `order`, `group`, `align`,
`distribute`, …) now accept ids from one **sibling list**: the slide's top level or the children of
one group. Mixing levels is refused with a message naming two of the objects. Deleting every child
of a group removes the group.

Options considered: editing children through the Layers panel only (no direct manipulation), or a
separate "selected child" concept in every gesture (a large change to the canvas for one mode).

## Measure tool

View › Measure. Drag between two points; each end snaps to the key points of objects (box corners,
edge midpoints and centres, line ends, path points) and of the slide. Shift keeps steps of 45° and
Alt turns snapping off. The readout shows the length, the distances across and down, and the angle
(counterclockwise from the right, as in Illustrator) in the deck's unit. The measurement stays
until the tool is put away. A hint at the top of the canvas explains the pen, freeform and measure
tools while they are active.
