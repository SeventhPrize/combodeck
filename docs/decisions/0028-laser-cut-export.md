# 0028 · Laser-cut export (SVG and DXF)

**Context.** M23 (SCOPE Phase 2, P2): "laser-cut drawings with exact stroke widths in mm". A slide
the size of the material (say 300 × 200 mm, set with a custom slide size) is drawn with shapes,
paths and text, and goes to a laser cutter as SVG (Glowforge, LightBurn, Inkscape) or DXF (CAD
programs and nearly every laser program).

## What the file holds

The PDF and PNG exports draw what the slide looks like; a cut file holds what a laser follows:
lines. `cutDrawing` (in `core`, pure) turns every visible object the slide shows (inherited ones
included) into outlines in slide points:

- Shapes, paths (with their contours) and lines; curves become polylines within 0.01 mm of the
  curve, finer than any laser's spot, so SVG and DXF hold the same geometry and every program reads
  it the same way.
- Dashed outlines are cut into their dashes (a perforation), arrowheads are outlined and the line is
  pulled in under them, as drawn.
- Groups give their children; a clipping or opacity mask's topmost child is not drawn, so it is left
  out. Symbol instances give their objects.
- Text: converted to the outlines of its letters first (decision 0027), on the same print page that
  draws PDF and PNG export, so the app and the CLI give the same file. A text box's background and
  border are a rectangle.
- Pictures, tables, LaTeX boxes, code and references are not drawings: they are left out and
  reported by name, so nothing silently goes missing.

## Units and widths

SVG: `width` and `height` in mm, the view box in points, so coordinates stay exact and the
physical size is the slide size. DXF: millimetres, y up, the slide's bottom-left corner at the
origin, `$INSUNITS` = 4. Stroke widths are exact (in points, shown in mm through the view box);
the **hairline** option makes every line 0.01 mm, which Glowforge, Epilog and LightBurn read as
"cut along this line".

## Colours are layers

Laser programs assign cut, score and engrave settings by colour. SVG groups paths by colour
(`<g id="color-ff0000">`); DXF puts each colour on a layer named by its hex value, with the
nearest AutoCAD colour index (black and white are 7). Theme colours are resolved.

## Fills

SVG may keep fills (an engrave area); without fills (the default), a shape that only has a fill is
cut along its edge in its fill colour. DXF has no fills: such a shape is cut along its edge. A
gradient counts as its middle colour.

## DXF version

R12 (AC1009) ASCII with `POLYLINE`/`VERTEX` entities: the oldest common denominator, read by
LibreCAD, Inkscape, LightBurn, RDWorks, AutoCAD and every DXF library. Newer entities (`LWPOLYLINE`,
splines, true colour) would buy nothing for polylines and lose some readers.

## Where

`combodeck export deck --cut svg|dxf [--hairline] [--no-fills] [--slides a,b] [-o dir]` writes
`<slide id>.svg|.dxf` and warns about what each slide left out. In the app, File › Export › Cut
File asks for the format, the slides (the current one or every visible one), the hairline and the
fills, then where to save.
