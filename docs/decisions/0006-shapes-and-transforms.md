# 0006 — Shapes: slide-sized SVG layers, line and group model, transform semantics (M2)

**Status:** accepted · 2026-12-24

## Context

M2 adds rectangles (with corner radius), ellipses, lines with arrowheads and groups, plus move,
resize and rotate handles, a transform panel with a 9-point reference, z-order, align and
distribute. The done-check: a 25.4 × 10 mm rectangle with a 0.1 mm stroke measures exactly that in
the exported PDF.

## What we found

The first version placed each shape in an HTML `div` sized and positioned in CSS `pt`
(decision 0001). In the PDF the rectangle sat 0.10 mm left of where it should: **Chromium snaps an
element's CSS position to whole CSS pixels (0.75 pt)** when painting, and sizes to 1/64 px. Spike S4
had measured exact geometry because it drew inside one slide-sized SVG, which is never snapped.

## Decision

- **Every top-level shape is a slide-sized `<svg>` at the slide origin** (`viewBox` = slide size in
  pt), with its geometry inside in point user units. One element per object keeps free z-order
  interleaving with HTML text boxes (decision 0001); geometry is exact (≤ 0.001 mm in the PDF test).
  Rotation is an SVG `transform="rotate(deg cx cy)"`.
- **Text boxes (M3) stay HTML** and will be placed with `transform: translate()` (sub-pixel) rather
  than `left`/`top`, so they are not snapped either.
- **Lines store their endpoints** (`x1, y1, x2, y2`), not a box plus flips: clearer for people and
  LLMs editing JSON. Their frame is their bounding box; the panel shows X1/Y1/X2/Y2, length and angle.
- **Groups have no box of their own**: children keep slide coordinates. Moving, scaling and rotating
  a group transforms its children (`mapObject`, `rotateObject`). Scaling a rotated child
  non-uniformly scales it along its own axes, which is exact for uniform scaling and right angles and
  the usual approximation otherwise (PowerPoint does the same). Group opacity applies to the group
  as a whole (SVG `<g opacity>`).
- **Transform semantics** (core `transform.ts`): W and H are the unrotated size; X and Y are where
  the chosen reference point of the rotated box lies on the slide. Resizing and rotating from the
  panel keep that point fixed. The reference defaults to top-left, so X/Y read like PowerPoint's.
- **Hit testing** follows paint: unfilled shapes are picked on their outline (plus a 6 pt invisible
  margin), not their empty middle. Clicking a group's child selects the group.
- **Exports follow the screen**: PDF export renders the same React components in a hidden window
  (decision 0004), so it landed here rather than in M5; M5 keeps presentation mode and PNG export.

## Consequences

- Stored geometry, the canvas and the PDF agree to within 0.01 mm (tested end to end).
- Many full-slide SVGs per slide is cheap at slide scale; revisit only if a slide holds thousands of
  objects.
