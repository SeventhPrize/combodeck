# 0037 — Rings, pie slices and thick arcs from an ellipse

## Context

The user asked for yellow handles on an oval: one inside that opens a hole in the middle, one outside
that cuts an arc or a pie slice. PowerPoint has separate Donut, Pie, Block Arc and Arc shapes for
this; Illustrator has the Ellipse tool's pie widget.

## Options

- Separate shape kinds (`donut`, `pie`, `blockArc`) under `shape`. This would match PowerPoint, but
  turning one into another would mean changing the object's kind.
- Optional fields on `ellipse`. One object goes from oval to ring to slice and back by dragging, and
  an oval without the fields stays exactly what it was.

## Choice

- `ellipse` gains three optional fields:
  - `hole`: the inner radius as a fraction of the outer one, 0 to 0.95;
  - `startAngle` and `endAngle`: the slice in degrees, clockwise from the right, measured on the
    unstretched circle, so a quarter slice is still a quarter on a wide oval.
- The fields combine into four shapes:
  - no hole and no slice: a plain oval;
  - a hole and no slice: a ring;
  - a slice and no hole: a pie slice;
  - both: a thick arc.
- Leaving out a field is the plain case. The sweep is taken modulo 360°, so a slice that goes past
  the right edge needs no special case.
- The outline comes from `ellipseOutline` in `core/paths.ts`, built from cubic Béziers of at most 90°
  each. A ring is the outer ellipse plus the reversed inner ellipse as a second contour, drawn with
  `evenodd`. The same outline feeds rendering, masks, cutting, Outline Stroke and conversion to a
  path.
- The handles are yellow diamonds, like the block arrow's:
  - the hole handle sits on the inner edge, at the middle of the slice (or at −135° on a whole oval);
  - the start and end handles sit on the outer edge, at the ends of the slice;
  - on a whole oval there is a single slice handle at −45°, and the direction you drag it decides
    which end moves.
- Each drag is one undo step: "Ring" or "Slice".
- Shift snaps the angles to 15°. A hole dragged within about 12 screen pixels of the center (or
  below 3% of the radius) snaps shut. A slice whose ends come within about 12 screen pixels of each
  other along the edge (or 2°) snaps shut too, leaving a whole oval. Measuring in screen pixels
  makes it equally easy to close at any zoom.
- An open arc (a stroke only, no fill) was left out at first: a thin thick arc, or a path, covered
  it. See "Open arcs" below.

## Open arcs (added later)

Drawing a logo of round-ended arcs showed the gap: a thick arc has square-cut ends, the hole stops
at 95% of the radius, and the path route (convert a pie slice, delete its center point, untick
Closed) takes six steps.

- `ellipse` gains `arc: true`: only the outer edge is drawn, from `startAngle` to `endAngle` (all
  the way round without a slice), as an open line with the stroke's caps at its ends.
- `fill`, `gradient` and `hole` are kept but not drawn, so unticking the setting brings them back.
  The panel hides Fill and Hole while it is on, and the hole handle goes away; the slice handles
  work as before.
- Turning it on gives an oval with no outline the theme's line color and width, with round caps,
  so the arc is never invisible. Like a line, an open arc cannot have its outline removed.
- `ellipseOutline` returns `closed: false` for it, so everything built on the outline follows:
  rendering, Convert to Path (an open path), Outline Stroke (the stroke's area, caps included) and
  cut files (a line, no area).
- Arrowheads on arcs are not part of this; Convert to Path gives an open path that takes them.
