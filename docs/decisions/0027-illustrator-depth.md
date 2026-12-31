# 0027 · Illustrator depth

**Context.** M22 (SCOPE Phase 2): the drawing tools an introductory Illustrator user reaches for
when a slide figure gets serious: gradient fills, pathfinder (unite, intersect, subtract,
exclude), outline stroke, text to outlines, recolor, and masks that fade instead of only clip.
M23 (laser-cut export) builds on the same outlines, so the geometry lives in `core` and is pure.

## Gradients: a field beside the fill, not a new fill type

Options:

1. **`fill` becomes a string or a gradient object.** Every reader of `fill` (tables, named styles,
   the colour picker's "used in this deck" row, lint's contrast check, the CLI, the Python SDK,
   files an agent already wrote) would need to handle both.
2. **A separate `gradient` field that is drawn instead of `fill` (chosen).** `fill` stays a colour
   and keeps meaning something (the colour the shape goes back to when the gradient is cleared).

```json
"gradient": { "kind": "linear", "angle": 90, "stops": [ { "offset": 0, "color": "accent1" }, { "offset": 1, "color": "#ffffff", "opacity": 0.5 } ] }
```

Rectangles, ovals, preset shapes, paths and text boxes take one (`shape.setGradient`). A linear
gradient's `angle` is in degrees clockwise from left-to-right, and it runs across the box to its
far corners (as CSS's does), so 0 and 90 behave the same on any box. A radial gradient has
`center` and `radius` as fractions of the box, so it stretches with the shape. Stops take theme
colours. Shapes draw SVG gradients in slide coordinates (`resolveGradient`), turned with the
object; text boxes draw a CSS gradient behind the text (`gradientCss`). Lint's contrast check uses
the colour nearest the middle stop (`gradientMiddle`).

## Compound paths: `contours`, even-odd

Pathfinder results have holes and islands; letters have counters. A path gains `contours`: more
closed outlines, drawn with the even-odd rule, so an outline inside another is a hole. Holes are
not marked separately, which keeps files simple and makes the result independent of the
direction an outline runs. Letters are the exception: font outlines overlap (an italic "f"
reaching over the next letter) and rely on the nonzero rule, so a path may say
`"fillRule": "nonzero"`. Moving, rotating, scaling and bounds treat contours like the main
outline.

## Pathfinder: polygons, exact to well under a printer's dot

Exact Bézier boolean operations are a research topic and fragile at tangencies. The operations
flatten curves to polygons (`flattenPoints`, at most 0.05 pt from the curve) and run
`polygon-clipping` (Martinez–Rueda; robust, small, no DOM). The result is a path of corner points
with a small simplification pass, so a curved bite becomes many short segments: invisible at any
zoom a slide is seen at, and exactly what a laser cutter wants. `path.combine` takes shapes in
one list (slide or group), keeps the styling object's id (the front one, or the back one for
subtract, as Illustrator's Minus Front does) and puts the result in the front one's place.

## Outline stroke: the union of the stroke's pieces

`path.outlineStroke` turns an outline into a filled path: a quadrilateral per segment, the joins
(miter up to SVG's limit of 4, else bevel; round), the caps, dashes cut first, and the arrowheads
(the stroke is pulled in under them as drawn), all united. A shape that also has a fill becomes a
group of its fill and its outline, so the look does not change.

## Text to outlines: the drawn text, measured, with the font's own outlines

Options:

1. **Lay the text out again in `core`** with a font library. A second text layout engine that
   would have to agree with Chromium's line breaking, kerning, lists and MathJax.
2. **Measure the text the canvas drew (chosen).** The app walks the text box's DOM: each
   character's position from a DOM range, its font from the computed style, its outline from the
   font file the browser used (`@font-face` rules; opentype.js reads the WOFF, which the bundled
   Source fonts ship beside WOFF 2). The baseline comes from a probe: a zero-height inline block
   next to a letter of the same font. Equations are MathJax SVG; their paths and rules are copied
   through their transforms. List bullets and numbers (CSS `::before`) and underlines and
   strike-throughs (drawn from the font's metrics, which the renderer now also uses, so they
   match) are converted too. A rotated box is measured unrotated and the outlines are turned.

The app sends the outlines as SVG path data to `text.toOutlines`, which builds the path (or a group,
when there are several colours or the box has a background) under the box's id. An end-to-end
test compares the pixels before and after. Letters in a font that is not one of ComboDeck's (a
system fallback) cannot be read and are reported.

## Recolor

`object.recolor` maps colours as written (`#rrggbb` or theme names, case ignored) to new ones in
fills, gradient stops, outlines, text and run colours, table colours, and everything inside
groups. The Recolor dialog lists the colours the selection uses, most used first.

## Opacity masks: SVG `<mask>`

A group with `"mask": { "mode": "luminance", "invert": false }` is an opacity mask: its topmost
child is drawn into an SVG mask, and the others show where it is light (`luminance`) or opaque
(`alpha`). `invert` runs the mask through a colour matrix. A gradient or a picture on top fades the
rest. A group is a clipping mask or an opacity mask, not both (`group.setMask` and `group.setClip`
each clear the other).

## In the app

A contextual **Shape Format** tab (shown while objects other than a table are selected) has Merge
Shapes (Unite, Intersect, Subtract, Exclude), Convert (Outline Stroke, Text to Outlines), Recolor
and the masks. The Format panel's Fill section has a fill type (solid, linear or radial
gradient), the angle or centre and radius, and the colour stops. The group section has the
opacity mask, what the others show, and invert.

## Later: when polygon-clipping fails

polygon-clipping can throw on floating-point near misses ("Unable to complete output ring"), for
example on the stroke of a block arrow with 0.88 pt round corners, whose tiny edges nearly overlap.
Every Boolean operation in `core/pathfinder.ts` now goes through `clip()`. It retries with every
coordinate snapped to a grid of 1/1024 pt, then 1/128 pt, then 1/16 pt, all far below what can be
seen. If every grid fails, the command stops with a message instead of an unexplained error.

The app's side of the same bug: Outline Stroke's enabled check computed the whole outline, so the
error escaped while the Draw tab was drawn and blanked the ribbon. Enabled checks are now cheap
(types and strokes only), every check runs through `isEnabled`, which treats a failure as disabled,
and the ribbon, slide list, slide and Format panel each sit in an error boundary. A part that fails
shows a one-line message with Try Again, and the rest of the window keeps working.
