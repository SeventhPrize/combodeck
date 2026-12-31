# The ComboDeck file format

The app saves a deck as one `.cdh` file, which is this folder zipped ([Single-file
decks](#single-file-decks)); the folder itself is described here. Unzip a `.cdh` (or run
`combodeck unpack`) to work on the files, or save as a folder from the app (File ▾ › Save as Folder).

A deck folder is named `*.combodeck` and holds plain, pretty-printed JSON. People, scripts and
LLMs may edit it directly, even while the app has it open: the app picks up the change within a
fraction of a second (decision 0005). The JSON Schemas are in [`schema/`](../schema):
`deck.schema.json` for `deck.json`, `slide.schema.json` for the slide files.

```
talk.combodeck/
  deck.json            settings and slide order
  slides/<id>.json     one file per slide
  assets/              pictures copied into the deck (static pictures point here)
  snapshots/<id>.*     last good copy of each live picture (kept by the app and `combodeck refresh`)
```

## Coordinates and units

- Every length is in **points** (1/72 inch), as a number (decimals allowed).
- The origin is the **top-left** corner of the slide; x runs right, **y runs down**.
- A 16:9 slide is 960 × 540 pt; a 4:3 slide is 720 × 540 pt.
- `rotation` is in degrees, clockwise, about the center of the box. `x`, `y`, `width`, `height`
  describe the box before rotation.
- Colors are `"#rrggbb"` or `"#rrggbbaa"`.
- `deck.json`'s `units` only sets what the app's panels show; it never changes the stored numbers.

## Ids

Slide and object ids use letters, digits, `-` and `_`, and start with a letter or digit. A slide's
id is its file name (`slides/results.json` has `"id": "results"`). Slide ids and object ids share
one namespace, so an object cannot take a slide's id. Object ids are unique in the
whole deck and are how scripts address objects, so pick readable ones (`loss-fig`, `title`).

## `deck.json`

```json
{
  "format": "combodeck",
  "version": 1,
  "title": "Group meeting",
  "units": "in",
  "slideSize": { "width": 960, "height": 540 },
  "macros": { "R": "\\mathbb{R}", "norm": ["\\left\\lVert #1 \\right\\rVert", 1] },
  "theme": "../theme.json",
  "slides": ["title", "results"]
}
```

`slides` is the presentation order. A slide file that is not listed is ignored, so write the slide
file first and then add its id here. `macros` are TeX macros for every equation, MathJax style
(name without backslash → body, or `[body, number of arguments]`). `theme` (optional) names the
theme file the deck's colours and fonts come from, or holds the theme itself (see [Themes](#themes)). `project` (optional)
names the TeX project file (see [The TeX environment](#the-tex-environment)); without it the
nearest `project.toml` beside the bundle or up to three folders above is used. Macros support an
optional first argument as `[body, number of arguments, default]`. `symbols` (optional) holds the
deck's symbols (see [Symbols](#symbols)). `layouts` (optional) holds the deck's own slide layouts
(see [Layouts](#layouts)). `values` (optional) keeps the live values last read
(see [Live values](#live-values)). `citeStyle` (optional) is the deck's citation style, one of the
built-in names below; it overrides the project's `cite_style` (see
[Citations and references](#citations-and-references)). `footer` (optional) is the deck's header
and footer (see [Header and footer](#header-and-footer)). `changes` (optional) holds the
change sets waiting for review (see [Review](#review-comments-and-change-sets)).

Editing aids (decision 0015), all optional and never drawn in slides or exports:

```json
"guides": { "x": [480], "y": [72, 468] },
"grid": { "spacing": 36, "show": true, "snap": false },
"nudge": 7.2
```

`guides` are ruler guides in points from the slide's left (`x`) and top (`y`) edges; moved objects
snap to them. `grid` draws a grid while editing (`show`) and snaps to it (`snap`). `nudge` is how far
the arrow keys move the selection (default 1 pt; Shift moves ten times as far).

Slide size presets in the app: 16:9 (960 × 540), 4:3 (720 × 540), and posters A0 and A1 (portrait),
48 × 36 in and 36 × 24 in (landscape); any size can be typed in.

## Slide files

```json
{ "id": "results", "objects": [ … ] }
```

Optional slide fields (decision 0012): `name` (what the slide list and the Parent menu call the slide; without one they show its title text; `slide.rename`), `parent` (a slide id: this slide shows everything the parent
shows, beneath its own objects), `hidden` (`true`: a master, not presented or exported), `hide`
(ids of inherited objects this slide and its children do not show), `restyle` (inherited objects
drawn differently here), `section` (the title of a section this slide starts; decision 0021),
`notes` (speaker notes, rich text; decision 0022), `footer` (`false`: the deck's header and footer
are left off this slide; decision 0035), `comments` (review comments; see
[Review](#review-comments-and-change-sets)), and `merge` / `mergeRow` (a data-merge template
and the row a merged slide shows; decision 0024). See [Slide inheritance](#slide-inheritance),
[Sections](#sections-and-agendas) and [Data merge](#data-merge).

`objects` are in z-order, back to front. Every object has `type`, `id`, optional `name`, and
`opacity` (0–1, default 1). Fields with a default may be left out; the app writes them all back.

Layer flags (decision 0016), optional and left out when off: `hidden: true` (drawn nowhere: not in
the editor, the show or exports), `locked: true` (cannot be clicked, dragged or nudged on the
canvas; the layers panel can still select it) and `owner: "human"` (scripts and agents may not
change or delete it: `combodeck apply`, the local API and the MCP server refuse the whole script;
`apply --human` runs a script as the user). The app's layers panel sets them
(`object.setFlags`). `alert: true` draws the object's text in the theme's `alert` colour (else
`accent2`), like beamer's `\alert` (decision 0021). `namedStyle` links the object to one of the
theme's named styles (see [Themes](#themes), decision 0023). `behindParent: true` draws the object
behind the objects it inherits from its parent slide, instead of in front (decision 0039).

| `type` | Fields (default) |
|---|---|
| `rect` | `x y width height`, `rotation` (0), `cornerRadius` (0), `fill` (`"light"`, or `"none"`), `stroke` (null), `text` (none) |
| `ellipse` | `x y width height`, `rotation` (0), `fill`, `stroke` (null), `text` (none), `hole` (none: the inner radius as a fraction of the outer, up to 0.95, makes a ring), `startAngle` / `endAngle` (none: degrees clockwise from the right on the unstretched circle, make a pie slice, or a thick arc with a hole; decision 0037), `arc` (none: `true` draws only the outline from `startAngle` to `endAngle`, an open arc with the stroke's caps at its ends; fill and hole are kept but not drawn) |
| `line` | `x1 y1 x2 y2`, `stroke` (1.5 pt, colour `text`), `startArrow` / `endArrow` (`none`, `triangle`, `open`, `circle`) |
| `text` | `x y width height`, `rotation`, `autoHeight` (true), `autofit` / `fontScale` (none), `verticalAlign` (`top`), `padding`, `fill` (`none`), `stroke`, `style`, `content`, `placeholder` (none: a prompt shown in the editor while empty) |
| `image` | `x y width height`, `rotation`, and exactly one of `src` or `live`; `fit` (`contain`, `cover` or `fill`); `focus` (none); `crop` (none) |
| `shape` | `x y width height`, `rotation` (0), `kind` (`blockArrow`, `polygon` or `star`), `direction` (`right`), `shaft` (0.5), `head` (0.5), `sides` (6 for a polygon, 5 for a star), `inner` (0.5), `regular` (true), `cornerRadius` (0), `fill` (`"light"`), `stroke` (null), `text` (none) |
| `path` | `points` (at least 2 `{x, y}`, optional `r`: corner radius, optional `in` / `out`: Bézier control points), `closed` (true), `smooth` (false), `fill` (`"none"`), `stroke` (1.5 pt, `text`), `startArrow` / `endArrow` (open paths) |
| `connector` | `from` / `to` (`{object, anchor}`, optional), `routing` (`straight` or `elbow`), `points`, `stroke`, `startArrow` (`none`), `endArrow` (`triangle`) |
| `group` | `children`: objects (in slide coordinates) that move together; `clip` (false): a clipping mask |
| `symbol` | `x y width height`, `rotation` (0), `symbol`: a symbol's id, `text` (none): replaced text by object id (see [Symbols](#symbols)) |

`rect`, `ellipse`, `shape`, `image` and `symbol` may also have `flipH` / `flipV` (absent: not
flipped): a mirror image in the object's own box, before its rotation. Text inside is not mirrored.
`object.flip` toggles them (and mirrors the points of lines, paths and connectors; decision 0038).

A **colour** (`fill`, a stroke's `color`, text colours) is `#rrggbb`, `#rrggbbaa` or the name of a theme colour
such as `accent1` (see [Themes](#themes)). A **stroke** is `{ "color": "#2b6f77", "width": 2 }` plus
optional `dash` (`solid`, `dash`, `dot`, `dashDot`, `longDash`, or a list of lengths in pt), `cap`,
`join`, `opacity` (0–1, absent: opaque) and `gradient` (a [gradient](#gradients) drawn along the outline
instead of `color`; rectangles, ovals, preset shapes and paths).

An object with a `fill` may also have `fillOpacity` (0–1, absent: opaque), which fades the fill (or
its gradient) but not the outline or the text; the colour pickers set it (decision 0039). The
colour value itself does not change.

### Text

`style` holds the box's defaults: `fontFamily` (`body`: a theme font role — `body`, `heading`,
`mono` — or a family name such as "Source Serif 4"), `fontSize` (20, in pt), `color` (`text`),
`colorOpacity` (0–1, absent: opaque; a run's `textStyle` mark may set its own, and they multiply), `bold`, `italic`, `align` (`left`, `center`, `right`, `justify`), `lineHeight` (1.2 × size), and
`spaceBefore` / `spaceAfter` (pt above and below each paragraph and list item; none by default). With
`autoHeight` the box grows to fit its text and the app rewrites `height`. The file default is
`true`; boxes drawn in the app start with `false` (the box keeps its size).

**Fitting text** (decision 0020). In a fixed-height box (and in a shape's `text`), `autofit:
"shrink"` makes the text smaller when it would overflow and `autofit: "fit"` sizes it to fill the
box. The app computes the scale and stores it in `fontScale` (1: as styled); exports use the stored
value. After a script changes fitted text, open the deck in the app to recompute the scale.

`content` is a ProseMirror/TipTap JSON document:

```json
{ "type": "doc", "content": [
  { "type": "paragraph", "content": [
    { "type": "text", "text": "Loss " , "marks": [{ "type": "bold" }] },
    { "type": "inlineMath", "attrs": { "latex": "L(\\theta)" } }
  ] },
  { "type": "displayMath", "attrs": { "latex": "\\hat\\beta = (X^\\top X)^{-1} X^\\top y" } },
  { "type": "bulletList", "content": [
    { "type": "listItem", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "one" }] }] }
  ] }
] }
```

- Blocks: `paragraph` (attrs.textAlign), `heading` (attrs.level), `bulletList` / `orderedList`
  (attrs.indent, attrs.hanging in pt; attrs.start), `listItem`, `displayMath` (attrs.latex),
  `agenda` (the deck's sections; see [Sections](#sections-and-agendas)).
- Inline: `text` with `marks`, `hardBreak`, `inlineMath` (attrs.latex), `field` (attrs.kind:
  `slideNumber`, `slideCount`, `title` or `section`; shows the frame number, the number of frames,
  the deck title, the slide's section), `cite` (attrs.keys: bibliography keys; attrs.locator and
  attrs.prefix: notes; see [Citations](#citations-and-references)), `ref` (attrs.key: an equation
  label; attrs.kind: `eqref` shows "(3)", `ref` shows "3"; see [Equation numbers](#equation-numbers)).
- An `inlineMath` that is alone in its paragraph (spaces aside) is shown as display math,
  centred; `attrs.inline: true` keeps it inline (decision 0020).
- Math nodes may set `attrs.full: true` to be typeset by the LaTeX install with the project's
  preamble instead of MathJax (for macros or packages MathJax lacks). MathJax shows until the
  render arrives or if LaTeX fails.
- Marks: `bold`, `italic`, `underline`, `strike`, `code`, `subscript`, `superscript`,
  `textStyle` with attrs `color`, `fontSize` (like `"24pt"`), `fontFamily`, and `alert` (the alert
  colour; attrs.from: from that build step of the frame on, decision 0021).

In scripts (`combodeck apply`, the local API, MCP, Python), `content` may instead be a **Markdown
string** (decision 0017), also in `object.update` props:

- One paragraph per line; `#`, `##`, `###` headings.
- Lists: `-`, `*` or `+` for bullets, `1.` for numbers (the first number is the start); indent
  two spaces or a tab per level to nest.
- `**bold**`, `*italic*` or `_italic_`, `~~strike~~`, `` `code` ``, `^superscript^`,
  `~subscript~`; links keep their text.
- `$…$` for inline math, `$$…$$` for display math (on one line, or `$$` lines around a block),
  `\$` for a dollar sign, `\cite{key1,key2}` (or `\citep`, `\citet`) for a citation, with notes
  `\cite[p. 3]{key}` or `\cite[see][ch. 2]{key}`; `\eqref{label}` and `\ref{label}` for equation
  numbers. Dollar signs
  follow Pandoc's rule: the opening `$` must be followed by a non-space and the closing one
  preceded by a non-space and not followed by a digit, so `$5 and $10` stays text.
- `[text]{color=accent1 size=28 font=mono}` styles a span (any of the three); `{align=center}`
  (or `left`, `right`, `justify`) at the end of a line aligns that paragraph.
- `\alert{text}` or `[text]{.alert}` alerts a span; `\alert<2>{text}` or `[text]{alert=2}` from
  build step 2 on.
- `{slideNumber}`, `{slideCount}`, `{title}` and `{section}` are fields; a line `{agenda}` is an
  agenda.
- A backslash escapes the next punctuation character.
- Inside one text box, a code fence (```` ``` ```` lines) becomes monospace lines, and a box whose
  whole text is a callout (`> [!theorem] Title` and `>` lines) becomes that styled block.

**Markdown structures** (decision 0022). `slide.addMarkdown` (and Markdown pasted on a slide)
turns Markdown into objects stacked down a column: plain text into text boxes, each pipe table
into a table (the first row is the header; colons in the rule line align columns), each fence into
a code listing in its language, each callout into a styled block (`theorem`, `lemma`,
`definition`, `proof`, `algorithm`, …; `note`, `tip` and other names become remarks with that
heading). Pasted into a text box being edited, the leading text goes in the box and the rest below
it as objects.

**Speaker notes** (decision 0022): `slide.setNotes` with Markdown or rich text; the app edits them in
the pane under the slide (Ctrl+Shift+N shows or hides it), and `export --notes` prints them.

**Find and replace** (decision 0034). Ctrl+F finds text and Ctrl+H replaces it, in every slide, the
current section or the current slide, with speaker notes too unless turned off. `text.replace`
(`query`, `replacement`, `matchCase`, `wholeWord`, `slides`, `notes`) replaces every match; with
`target` (`slide`, `object` or `null` for the notes, `occurrence`) it replaces one. Text boxes, shapes, table cells and
blocks are searched; equations, LaTeX boxes and code are not. A match lies inside one run of
same-formatted text.

**Aligning with the spacing kept.** `object.align` with `keepSpacing: true` moves the selection as
one block, so the objects keep their places relative to each other (a diagonal stays a diagonal);
the app's Align ▾ menu has a Keep spacing box that does this against the slide.

### Text in shapes

A `rect`, an `ellipse`, a `shape` or a closed `path` may hold text:
`"text": { "content": …, "style": …, "verticalAlign": "middle", "padding": … }`, the same fields as
a text box (style defaults to centred). An oval's text is laid out in its inscribed rectangle, a preset
shape's in its box, and a path's text in the path's bounding box. Through `apply`, `"text": "Label"` is shorthand for the
content. In the app, double-click a shape to type in it; a closed path's points are edited with
**Edit points** in the Path panel.

### Pictures

- **Static:** `"src": "assets/diagram.png"`, a file inside the bundle.
- **Live:** `"live": { "path": "../figs/loss.png" }` follows a file outside the deck: a relative
  path is relative to the `*.combodeck` folder; absolute paths work too. When the file changes, the
  open app shows the new version (never a half-written one). `"frozen": true` stops following and
  keeps the snapshot.
  In the app, a file outside the deck is read only from a trusted folder (File › Trusted Folders,
  decision 0051); until then the snapshot shows. The same goes for live tables and values, the
  theme and the project file. The `combodeck` command reads them as the user running it.
- PNG, JPEG, SVG and GIF. The image is fitted inside its box, aspect kept, centered.
- **Videos and animated GIFs** (decision 0026): a picture whose source is `.mp4`, `.m4v`, `.mov`,
  `.webm`, `.ogv` or `.gif` plays in the slide show. The editor, thumbnails and exports show the
  frame at `media.frame` seconds. `"media": { "frame": 2.5, "autoplay": true, "loop": false,
  "muted": false, "controls": false, "start": 1, "end": 8 }` (all optional) says how it plays:
  `autoplay` starts it when the slide appears (otherwise a click on it does), `controls` shows the
  play bar, `start` and `end` play part of a video. Set it with `image.setMedia`. Insert › Video
  adds one; the panel's preview picks the frame.
- **From the web:** an image dragged from a web page onto a slide is downloaded into `assets/`
  (http or https, no cookies, at most 25 MB). A GIF stays a GIF (and plays in the show); WebP, AVIF
  and BMP images are stored as PNG. The picture records the address in `"sourceUrl"`, shown in its
  panel, so it can be cited. If the download fails, the address is inserted as text.
- The last good version of a live picture is kept in `snapshots/<object id>.<ext>`, so the deck
  shows its figures even where the source is missing. Export uses the snapshot.
- **PDF figures:** a `.pdf` source (static or live) shows one page as vector SVG, converted with
  `pdftocairo -svg` (poppler-utils, the tool LaTeX boxes use). `"live": { "path": "../figs/fig.pdf",
  "page": 2 }` picks the page (default 1). The snapshot is `snapshots/<id>.svg`; a static PDF is
  stored as `assets/<name>.svg`. Without pdftocairo, or for a page that does not exist, the last
  good render stays and the panel says why.
- **Fit:** `"fit": "contain"` shows the whole picture, `"cover"` fills the box and trims the
  picture's edges, `"fill"` stretches it. With `cover`, `"focus": { "x": 0.5, "y": 0 }` keeps that
  point of the picture (fractions of its width and height) in view, here the top. A crop replaces
  the fit.
- **Crop:** `"crop": { "left": 0.25, "top": 0, "right": 0, "bottom": 0.1 }` trims fractions of the
  image from each side; the part kept fills the box. Use the `image.crop` command (or the crop
  handles: double-click a picture) rather than editing `crop` by hand: it also moves and resizes the
  box so the image keeps its scale and place.
- **Figures from your own code:** ComboDeck never runs commands from a deck. A live picture shows
  whatever file is at its path, so a plotting script you run yourself writes the file and the
  picture follows it. The Python SDK's `deck.box_size(slide, id)` gives a box's size in inches to
  draw at. A `"script"` in `"live"` from older decks (decision 0025) is ignored and dropped on save.

### Preset shapes

A `shape` is a box with a computed outline (decision 0019), drawn by the block arrow, polygon and
star tools:

- `blockArrow`: `direction` (`right`, `left`, `up`, `down`) is the way it points. `shaft` is the
  shaft's thickness as a fraction of the box's thickness. `head` is the head's length as a multiple
  of the box's thickness, so stretching the arrow lengthens the shaft and keeps the head.
- `polygon`: a regular polygon with `sides` sides (3 to 64), stretched to fill the box.
- `star`: `sides` points; `inner` is the inner radius as a fraction of the outer one.
- `regular` (polygons and stars, default true): the app keeps the box in the shape's natural
  proportions when the shape is drawn, resized or given more sides, so its sides stay equal.
  `false` lets it stretch to any box. A file may give any box either way; the flag only steers the
  app.

`cornerRadius` rounds every corner, except on a block arrow, where it rounds only the two corners
at the butt and leaves the head and shoulders sharp. `object.convertToPath` turns a shape, rectangle or oval into a
plain `path` with the same outline.

### Paths and connectors

A `path` is a polygon or polyline through `points` in slide coordinates (the pen, scribble and
freeform tools make paths). A point's `r` rounds that corner (limited to half the adjacent edges).
A point's `in` and `out` are Bézier control points in slide coordinates: a segment is a cubic curve
when either end has a handle on its side, and straight otherwise. `smooth: true` draws a
Catmull-Rom curve through the points instead. Open paths (`closed: false`) can have arrowheads.

Lines, paths and connectors take `arrowSize` (optional, default 1): a scale on the arrowheads, which
otherwise grow with the stroke width (the Properties panel shows it as a percentage).

A `connector` joins two objects: `from` and `to` name an object id and an `anchor` (`top`, `right`,
`bottom`, `left` or `center`, on its rotated box). Its `points` are a cache, re-routed after every
command, so a connector follows the shapes it joins; a loose end (no `from`/`to`) keeps its point.
`routing: "elbow"` routes with horizontal and vertical segments.

A closed path may have `contours`: more closed outlines (lists of points) of the same path. They
are filled with the even-odd rule, so an outline inside another is a hole; `"fillRule": "nonzero"`
fills outlines that run the same way together instead (letters converted to outlines use it).
Pathfinder results and letters have contours.

### Gradients

Rectangles, ovals, preset shapes, paths and text boxes may have a `gradient`, drawn instead of
`fill` (decision 0027); `fill` stays the colour it goes back to.

```json
"gradient": { "kind": "linear", "angle": 90, "stops": [ { "offset": 0, "color": "accent1" }, { "offset": 1, "color": "#ffffff", "opacity": 0.5 } ] }
```

- `kind`: `linear` (default) or `radial`.
- `angle` (linear): degrees clockwise from left-to-right. The gradient runs across the box to its far
  corners, and turns with the object.
- `center` (radial, default `{ "x": 0.5, "y": 0.5 }`) and `radius` (default 0.5) are fractions of the
  box's width and height, so the gradient stretches with the shape.
- `stops`: at least two, each an `offset` from 0 to 1, a `color` (theme names work) and an optional
  `opacity`.

`shape.setGradient` sets or clears it.

### Pathfinder, outline stroke, text to outlines and recolor

These commands (decision 0027) turn objects into paths. Curves become short straight segments, at
most 0.05 pt from the curve.

- `path.combine` with `op` `unite`, `intersect`, `subtract` or `exclude` combines closed shapes
  into one path. Unite and intersect are styled like the front shape, subtract like the back one
  (the back one minus the others). The path keeps that shape's id and takes the front one's place.
- `path.outlineStroke` turns outlines (lines, connectors, paths, shapes) into filled paths, dashes
  and arrowheads included. A shape with a fill becomes a group of its fill and its outline.
- `text.toOutlines` replaces a text box by the outlines of its letters. The app measures them from
  the drawn text, so use it from the app (right-click › Convert Text to Outlines): equations, bullets and
  underlines are converted too.
- `object.recolor` replaces colours (`colors` maps old to new, as written) in the objects and
  everything inside them.

### Duplicating, tiling and groups

`object.duplicate` copies objects with an offset (`dx`, `dy`); `object.repeat` copies them into a
grid (`rows`, `columns`, `gapX`, `gapY` between neighbouring copies). Copies go on top, and a copied
connector attaches to the copies of the objects it joined. Commands that take several `ids` accept
objects from one list: the slide's top level or the children of one group (the app edits the
children of a group when it is isolated). `object.add` with `group` adds the object into that
group.

### Symbols

A **symbol** (decision 0023) is a reusable drawing kept once in `deck.json` › `symbols`:

```json
"symbols": [
  { "id": "symbol-card", "name": "Card", "objects": [ { "type": "rect", "id": "card", … }, { "type": "text", "id": "label", … } ] }
]
```

A `symbol` object on a slide is an **instance**: a box that draws the symbol's objects scaled
from the symbol's frame (the bounds of its objects) into the box, text and outlines included, and
rotated with it.

```json
{ "type": "symbol", "id": "symbol-1a2b3c4d", "symbol": "symbol-card", "x": 400, "y": 200, "width": 400, "height": 200,
  "text": { "label": { "type": "doc", "content": [ … ] } } }
```

- `text` (optional) replaces, in this instance only, the text of the symbol's text boxes and shapes
  with text, by their id in the symbol (`symbol.setText` takes Markdown).
- Redefining the symbol (`symbol.redefine` from objects on a slide) updates every instance; each
  keeps its box.
- `symbol.create` makes a symbol from objects and puts an instance in their place; `symbol.place`
  adds an instance (without a size, the symbol's own); `symbol.detach` turns an instance back into
  plain objects; `symbol.rename`; `symbol.delete` (refused while instances use it).
- An instance of a symbol the deck does not have draws a dashed placeholder, and `check` reports it.

### Clipping masks

A group with `"clip": true` is a clipping mask: its **topmost** child (a rectangle, oval or path;
other objects clip to their bounds) is not drawn, and the other children show only inside it. The
group's bounds are the mask's. `group.setClip` turns it on and off; ungrouping frees the mask.

A group with `"mask": { "mode": "luminance", "invert": false }` is an **opacity mask** (decision
0027): its topmost child is not drawn, and the others show where it is light (`luminance`) or
opaque (`alpha`). `invert` swaps shown and hidden. A gradient or a picture on top fades the others.
`group.setMask` sets it (`null` makes a plain group); a group is a clipping mask or an opacity mask,
not both.

### Tables

A `table` (decision 0013) has `columns`, `rows` and a `style`:

```json
{
  "type": "table", "id": "results", "x": 72, "y": 120, "width": 360, "height": 72,
  "columns": [{ "width": 200, "align": "left" }, { "width": 160, "align": "decimal" }],
  "rows": [
    { "height": 24, "cells": [{ "content": … }, { "content": … }] },
    { "height": 24, "cells": [{ "content": …, "colSpan": 2 }, null] }
  ],
  "style": { "borders": "booktabs", "headerRow": true }
}
```

- `width` is the sum of the column widths and `height` the sum of the row heights (points). A row's
  `height` is a minimum: the app raises it to fit the text.
- A cell's `content` is rich text, as in a text box (math included). `colSpan`/`rowSpan` merge it
  with the cells to its right and below; those positions are `null`. Every row has one entry per
  column. A cell may set `fill`, `align` and `valign` (`top`, `middle` — the default — or
  `bottom`), and `fontSize`, `color`, `bold` and `italic`, which override the table's style for
  that cell (`table.setCells`; `null` clears one).
- Column `align`: `left`, `center`, `right`, `justify` (each wrapped line spreads to both edges;
  the last line stays left) or `decimal` (numbers line up on the decimal point).
- Column `rule`: a vertical line on the column's `left`, `right` or `both` sides, like `|` in a LaTeX
  column spec (`l|rr` is `"rule": "right"` on the first column).
- In the app, drag a line between two columns of the selected table to move width from one column to
  the other (the table keeps its size); the Properties panel sets exact widths. Drag a line under a
  row to set that row's height (command `table.setRows`); a row never gets shorter than its text.
- `style`: `fontFamily`, `fontSize`, `color`, `lineHeight`, `headerRow` (bold first row with a rule),
  `firstColumn` (bold), `bandedRows` (with `bandFill`), `headerFill`, `borders` (`all` — the default, `outer`,
  `horizontal`, `booktabs`, `none`), `verticals` (vertical lines, overriding the
  preset's: `none`, `inner` between columns, `outer` at the left and right edges, `all`; only `all`
  and `outer` presets have verticals of their own), `borderColor`, `borderWidth`, `padding`.
- Through `apply`, `"data": [["Method", "Acc"], ["ours", "$0.91$"]]` is shorthand for the rows
  (strings become cells, `$…$` math); `columns` may be a count, `width` is shared equally.

**Live tables.** `"live": { "path": "../results.csv", … }` builds the table from a CSV, TSV or
JSON file and follows it; the rows in the slide file are the last good version, so the deck renders
without the file. A live table may be added without rows; `apply` and `refresh` fill them.

| Setting | Meaning |
|---|---|
| `path` | The file: relative to the `*.combodeck` folder, or absolute |
| `frozen` | Stop following the file; keep the rows |
| `delimiter` | Default: tab for `.tsv`, else comma |
| `pointer` | In a JSON file, a JSON Pointer to the table (`/runs`). A JSON table is a list of records (`[{"m": "SGD", "acc": 0.9}, …]`), an object of columns (`{"m": […], "acc": […]}`), pandas `orient="split"` (`{"columns": […], "data": […]}`), or a list of rows whose first row names the columns |
| `columns` | Columns to show, in order (default: all), each `{ "name": … }` plus the options below |
| `filter` | `[{ "column": "split", "op": "==", "value": "test" }]` (`==` `!=` `<` `<=` `>` `>=`) |
| `sort` | `{ "column": "acc", "descending": true }` |
| `limit` | Keep the first N rows after filter and sort (top-k) |
| `missing` | Text for empty values (default an em dash) |

Column options, keyed by `name` (never by position): `label` (header text, `$…$` allowed),
`format` (`auto`, `fixed`, `percent`, `scientific`), `decimals`, `thousands`, `std` (a column of
standard deviations shown as `mean ± std`), `best` (`max` or `min`: bold), `second` (underline the
runner-up), `colorScale` (`{ "low": "#ffffff", "high": "#2a7f62" }`), `align`, `width`.

### Styled blocks

A text box with a `block` is drawn as a theorem, proof or algorithm (decision 0014):

```json
{ "type": "text", "id": "thm", "x": 72, "y": 140, "width": 600, "height": 60,
  "block": { "kind": "theorem", "title": "Cauchy–Schwarz" },
  "style": { "italic": true }, "content": "For all $u, v$: $|\\langle u, v \\rangle| \\le \\|u\\| \\|v\\|$." }
```

- `kind`: `theorem`, `lemma`, `proposition`, `corollary`, `definition`, `example`, `remark`,
  `proof`, `algorithm`. The heading reads "Theorem 2 (Cauchy–Schwarz)."; a proof ends with ∎.
- Theorem-like kinds share one counter and algorithms have their own, numbered in the order of the
  visible slides. `number` fixes the number (`"3.2"`, to match the paper), `numbered: false`
  drops it, `heading` renames the kind (`"Conjecture"`).
- The body is ordinary rich text; the app starts theorem-like blocks in italics.

### Code

```json
{ "type": "code", "id": "sgd", "x": 72, "y": 140, "width": 600,
  "language": "python", "fontSize": 14, "lineNumbers": true,
  "source": "for x, y in batches:\n    w -= lr * grad(w, x, y)\n" }
```

Syntax highlighting uses highlight.js language names (`python`, `julia`, `r`, `matlab`, `cpp`, `c`,
`csharp`, `java`, `kotlin`, `scala`, `rust`, `go`, `haskell`, `javascript`, `typescript`, `bash`,
`sql`, `latex`, `json`, `yaml`, `markdown`, or `plaintext`). Lines never wrap; `height` follows the
number of lines (`object.add` fills it in when omitted, `code.set` refits it). `fill` defaults to the
theme's `light`.

### LaTeX boxes

```json
{ "type": "latex", "id": "fig", "x": 72, "y": 120, "width": 400, "height": 82, "scale": 2,
  "source": "\\begin{tikzpicture}\\draw[->] (0,0) -- (2,1);\\end{tikzpicture}",
  "preamble": "\\usepackage{tikz}" }
```

`source` is the body of a `standalone` document whose preamble is amsmath, amssymb, the project's
preamble and the box's own `preamble`. The app (and `combodeck refresh`, `export`, `render`)
compiles it with the project's engine and keeps the result as `snapshots/<id>.svg`, so the deck
renders without TeX. After a compile the box takes the render's size times `scale` (2: 10 pt text
shows at 20 pt); resizing the box changes `scale`. A failed compile keeps the last good render.

**Floats from the paper** (decision 0025). `"float": { "label": "fig:loss" }` takes the figure,
table or algorithm holding `\label{fig:loss}` from the project's `tex_root` (with `\input` and
`\include` followed), and `"region": "name"` takes the lines between `% combodeck:begin name`
and `% combodeck:end`. The box compiles with the paper's own class and preamble and keeps the
paper's number (read from its `.aux`). `"caption": false` drops the caption. `"width": "paper"`
(default) keeps the paper's text width and scales into the box; `"box"` rewraps the float at the
box's width. `source` holds the float's source as last read. Set it with `latex.setFloat`
(`float: null` keeps the source and stops following the paper).

### Citations and references

Type `\cite{knuth84}` in any text: it becomes a `cite` node showing the label of the project's
`cite_style`. With `author-year-footer` (the default) the label is "(Knuth, 1984)" and every slide
lists the references it cites along its bottom edge. With `numeric` the label is "[1]", numbered by
first citation over the visible slides; add a `references` object for the list:

```json
{ "type": "references", "id": "refs", "x": 72, "y": 100, "width": 800, "height": 380, "fontSize": 12 }
```

It lists every cited entry (alphabetically for author-year, by number for numeric), with
`fontFamily` (`body`) and `color` (`text`). The cited entries are kept in
`snapshots/project.json`, so citations render without the `.bib`.

`cite_style` may also be a CSL style (decision 0021): `apa`, `mla`, `chicago` (author-date), `ieee`,
`acm`, `vancouver`, `harvard1` and `nature` are built in (decision 0029), or give the path of a
`.csl` file. Author-date CSL styles get the slide footer; numeric ones (IEEE, ACM, Vancouver,
Nature) list their references in a `references` object. Nature's citation numbers are raised.

A deck can choose its own style with `citeStyle` in `deck.json` (the Citation style menu on the
Insert tab, command `deck.setCiteStyle`); without it the project's `cite_style` applies.

Notes follow natbib: `\cite[p. 3]{key}` adds a locator, `\cite[see][ch. 2]{key}` a prefix and a
locator. They are kept on the node as `locator` and `prefix`.

### Equation numbers

A display equation with `\label{key}` is numbered (decision 0021); one without a label is not.
`\tag{…}` sets the number. Numbers run through the shown slides in order; an equation inherited by
a build step keeps its number. Rows of `align` and `gather` are numbered one by one; an equation
with `aligned` inside has one number. `\eqref{key}` shows "(3)" and `\ref{key}` shows "3", in text
(`ref` nodes) and inside equations. A label no shown equation has shows "??", and `combodeck check`
reports it (rule `equation-ref`), as it does a label used twice.

## The TeX environment

A `project.toml` (usually next to the paper) shares the paper's TeX setup with its decks:

```toml
tex_root = "main.tex"
preamble = ["macros.tex"]      # a file or a list; paths relative to this file
bib = "refs.bib"               # a file or a list
engine = "pdflatex"            # or xelatex, lualatex
cite_style = "author-year-footer"   # or numeric, apa, mla, chicago, ieee, acm, vancouver, harvard1, nature, or a .csl file
```

TeX never runs other programs: shell escape is always off, and an older project's `shell_escape`
key is ignored (v1 security review), so packages that need it, such as minted, do not compile; use a
code object instead. TeX also opens files only by relative name (TeX Live's `openin_any=p`): a box
cannot `\input` a file by absolute path or through `..`.

- **Macros.** `\newcommand`, `\renewcommand`, `\providecommand`, `\DeclareRobustCommand`,
  `\DeclareMathOperator` and `\def` in the preamble become equation macros; the deck's own `macros`
  win. Definitions that cannot be used in MathJax are reported by `combodeck check` (use full-LaTeX
  equations or LaTeX boxes for those).
- **LaTeX boxes** and **full-LaTeX equations** compile with the whole preamble.
- The app follows the toml and the files it names: editing the paper's macros updates the slides.
- `snapshots/project.json` keeps the macros, citation style and cited entries the deck last used, so
  the deck renders the same without the project.

## Slide inheritance

One mechanism covers build steps and masters (decision 0012):

```json
{ "id": "master", "hidden": true, "objects": [ footer, slide-number box, title placeholder ] }
{ "id": "intro", "parent": "master", "objects": [ … ] }
{ "id": "intro-2", "parent": "intro", "hide": ["teaser"], "objects": [ … ] }
```

- A child draws its parent's objects (and theirs, back to the root) beneath its own; in the app they
  are locked. `hide` removes inherited objects by id, for this slide and its children. The slide's
  own objects with `behindParent: true` are drawn beneath the inherited ones (decision 0039).
- `hidden` slides are not presented or exported: use them as masters and layouts.
- A visible child of a visible slide is a **build step**: it shares its parent's slide number, and a
  handout export (`export --handout`) keeps only the last step of each frame.
- A text box with `placeholder` shows that prompt, and a dashed edge, in the editor while empty.
  Clicking an inherited placeholder copies it onto the slide (new id, no `placeholder`) and hides
  the inherited one.
- Starter layouts (decision 0032): `slide.add` with `layout` (`title`, `titleBody`, `twoColumns`,
  `threeColumns`, `titleSidebar`; `blank` is the default) puts empty text boxes with prompts on the
  new slide, as the slide's own objects, sized for the slide: a bold heading-font title at the top
  and body-font columns under it. `titleSidebar` (decision 0053) has a title and a text box on the
  left two thirds and a shaded sidebar on the right. Home › New Slide ▾ offers them.
- A starter layout's boxes are named Title, Text, Text 2, Text 3 and Sidebar, and their ids are the
  slide id and the name: `slide.add` with `id: "steps"` and `layout: "titleSidebar"` makes
  `steps-title`, `steps-text` and `steps-sidebar`, so a script can fill them with
  `object.update` (`props: { content: "…" }`, Markdown allowed). An id that is taken gets a fresh one.
- The deck's own layouts (decision 0045): see [Layouts](#layouts).
- A `parent` that is missing or loops back is an error; a `hide` id the parent does not show is a
  `check` warning.

- `restyle` changes how inherited objects look on this slide and its children (decision 0021):
  object properties by id, merged over the parent's, e.g. `{ "aside": { "opacity": 0.3 } }` to dim
  what was said, `{ "claim": { "alert": true } }` to alert it, `{ "claim": { "style": { "bold": true } } }`
  to make a text box bold (a shape's text: `{ "text": { "style": { "bold": true } } }`). Nested
  settings merge with the parent's. A ⋯ menu beside each inherited object in the Layers panel offers
  Same look, Dimmed, Alerted and Bolded. An `alert` mark with `from: 2` in the parent's text lights a
  term up on the second step of the frame without restyling anything.

Commands: `slide.add` (`parent`, `hidden`, `layout`), `slide.setParent` (`flatten: true` copies the
inherited objects in when detaching), `slide.promote` (a build step becomes its parent's sibling,
after the parent's family; Shift+Tab in the slide list), `slide.demote` (a slide becomes the last
child of its previous sibling; Tab in the slide list), `slide.setHidden`, `slide.hideInherited`, `slide.restyle`,
`slide.fillPlaceholder`. Deleting a parent keeps its children's look: they get copies of what they
showed from it and move up to its parent.

### Layouts

A **layout** (decision 0045) is a copy of a slide that new slides start from. Layouts are kept in
`deck.json` › `layouts`, so they belong to the deck and travel with it:

```json
"layouts": [
  { "id": "layout-lecture", "name": "Lecture", "parent": "master",
    "objects": [ { "type": "text", "id": "lt1", "x": 60, "y": 40, "width": 840, "height": 70,
                   "placeholder": "Week N: topic", "content": { "type": "doc", "content": [ { "type": "paragraph" } ] } } ] }
]
```

- `objects` are the slide's own objects as they were when the layout was saved. `parent`, `hide`,
  `restyle` and `footer` are the slide's, so a slide made from the layout sits on the same master.
  Ids inside layouts follow the deck's id rules.
- `slide.add` with `layout` set to a layout's id makes a slide with copies of its objects under fresh
  ids. Changing the slide later does not change the layout, nor the other way round. A `parent` given
  to `slide.add` wins over the layout's.
- Saved with `prompts: true`, text boxes are kept empty with a `placeholder` holding their text, so
  a new slide shows it in grey until something is typed.
- Deleting a layout's master gives the layout copies of what it showed from it.

Commands: `layout.save` (`slide`, `name`, `prompts`; with `layout`, replaces that layout's
contents), `layout.rename` (`layout`, `name`), `layout.delete` (`layout`). Home › New Slide ▾ lists
the deck's layouts under the starter ones and ends with Save Slide as Layout, which is also in the
slide list's right-click menu.

## Data merge

A template slide with `{{column}}` placeholders and a CSV/TSV file make one slide per row
(decision 0024):

```json
{ "id": "card", "hidden": true, "merge": { "source": "people.csv", "key": "name", "copies": "copies" }, "objects": [ … "{{name}}" … ] }
{ "id": "card-ada", "parent": "card", "mergeRow": { "values": { "name": "Ada", "role": "Analyst" }, "number": 1, "total": 5 }, "objects": [] }
```

- `merge.source` is the data file, relative to the deck folder. `key` names the column that names
  the slides (`card-ada`), so slides keep their ids when rows move; without it, slides are
  `card-row1`, …. `copies` names a column saying how many slides a row makes (empty: 1, 0: none).
  `delimiter` overrides the one the file extension implies (`,` for `.csv`, tab for `.tsv`). A
  `.json` source holds the rows in one of the shapes live tables accept (see [Tables](#tables)).
- Merged slides are children of the template: they show its objects with the placeholders filled
  from `mergeRow`, and can add objects of their own. Edit the template to change them all.
- `{{column}}` is filled in text, shape text, table cells, code, symbol text, object names and
  image `src`. `{{#}}` is the slide's number in the merge, `{{##}}` how many there are. Unknown
  names stay as written (`check` warns). An object whose text is only empty placeholders, or a
  picture whose `src` fills to nothing, is hidden on that slide.
- A column named `theme:<color>` (decision 0040) sets that theme color on each merged slide, so
  one template can give every card its own color scheme: `theme:accent1`, `theme:background`, or a
  color you added to the theme such as `theme:frame`. A cell holds a `#rrggbb` code or the name of
  another theme color (`accent3`); an empty cell keeps the theme's color. Everything on the slide
  that uses that color by name follows: fills, outlines, gradients, text and the background (also
  in a print sheet's bleed). `check` warns about a value that is not a color and, once, about a
  color the theme does not have.
- Commands: `slide.merge` (`text` or `rows` re-makes the slides; neither only saves the settings,
  and the app or `combodeck refresh` reads `source`), `slide.unmerge` (deletes the merged slides
  and shows the template again). The app follows the file and refreshes when it changes.

**Print sheets.** `combodeck export --sheet a4` (or File ▾ › Export Print Sheet) prints the
slides side by side on paper at their exact size:

- `--landscape`; `--columns 3 --rows 3` (slides across and down; as many as fit by default, and an
  error if the grid asked for does not fit).
- `--margin 10mm` (default 18 pt, a quarter inch; `10mm,15mm` sets the sides, then the top and
  bottom) and `--gap` (one length, or two: between columns, then between rows).
- `--bleed 3mm`: each slide's background and pictures carry on this far past its edges, so a
  slightly crooked cut leaves no white sliver.
- `--marks edges` (short marks outside the grid, in line with every cut; the default), `corners`
  (short marks at every slide's corners, between the slides too), `full` (each slide's outline) or
  `none` (`--no-marks` also works); `--mark-color #rrggbb`.

Paper is `a4`, `a3`, `letter`, `legal`, `tabloid` or a size such as `100x150mm`. Lengths take
`pt`, `mm`, `cm`, `in` or `px` (points by default). The JSON form (`Sheet`) has the same fields:
`paper`, `landscape`, `columns`, `rows`, `margin`, `gap`, `bleed`, `marks`, `markColor`.

## Live values

`{{../results.json#/test/acc | .2%}}` in any text shows one value from a data file (decision
0025). The part before `#` is the file (relative to the deck folder; `.json`, `.csv`, `.tsv` or
`.txt`), the part after it a JSON Pointer, and the part after `|` a format.

- **JSON:** the pointer as it is (`/test/acc`, `/runs/0/loss`).
- **CSV/TSV:** rows by number (`/0/acc`) or by their first column (`/adam/acc`).
- **`.txt`:** no pointer; the whole file, trimmed.
- **Formats:** `.3f` (fixed), `.1%` (percent), `.2e` (scientific), `.3g`, `d` (integer), `s`
  (as text), with `,` for thousands and `+` for a sign, as in Python (`+,.2f`).

`deck.json` keeps the values last read, so the deck renders without the files:

```json
"values": { "../results.json": { "/test/acc": 0.9134 } }
```

`deck.setValues { source, text }` reads a file's text into it (the app does this when the file
changes; `combodeck refresh`, `export` and `render` read the files first). A value not read shows
the placeholder as written, and `check` reports it (rule `live-value`). In the app, Insert › Value
picks a value from a file.

## Header and footer

The deck's `footer` in `deck.json` (decision 0035; Home › Header & Footer) puts the same small
text on every slide, in the theme's body font:

```json
"footer": { "text": "Workshop, 12 May", "number": "numberOfCount", "section": true, "skipFirst": true }
```

- `text` (bottom left) and `header` (top right) may include `{section}`, `{title}`,
  `{slideNumber}` and `{slideCount}`.
- `number`: `number` ("3") or `numberOfCount` ("3 / 12"), bottom right; left out, no number.
- `section` (`true`): the section's title, bottom center.
- `countHidden` (`true`): hidden slides keep their numbers, so hiding a slide does not renumber
  the others. Masters (hidden slides other slides build on) are never counted.
- `skipFirst` (`true`): no footer on the first slide. A slide with `"footer": false` has none either.

Commands: `deck.setFooter` (`null` removes it) and `slide.setFooter` (`ids`, `show`). A citation
footer moves up to make room.

## Sections and agendas

A slide with `"section": "Results"` starts a section (decision 0021): it and the slides after it,
up to the next section, belong to it. A hidden slide starts none. A `section` field shows the
slide's section title (put one in a master's footer); an `agenda` block lists the sections, the
slide's own section stressed and the others dimmed. The slide list shows section titles. Command:
`slide.setSection` (`null` ends the section there).

## Themes

A theme is a JSON file (schema: `schema/theme.schema.json`) that any number of decks name in
`deck.json` › `theme`, usually one `theme.json` per project beside the deck folders. Everything in
it is optional and merges over the built-in theme:

```json
{
  "name": "Lab",
  "colors": { "accent1": "#0072b2", "accent2": "#d55e00", "brand": "#7a1f5c" },
  "fonts": { "body": "Source Sans 3", "heading": "Source Sans 3", "mono": "Source Code Pro" },
  "defaults": {
    "shape": { "fill": "light", "stroke": { "color": "accent1", "width": 1 } },
    "line": { "color": "text", "width": 1.5 },
    "text": { "color": "text", "fontSize": 20, "fontFamily": "body" }
  }
}
```

- Built-in colours: `text`, `background` (the slide), `accent1`–`accent6` (the Okabe–Ito palette),
  `light`, `muted`. Add any others; names start with a lower-case letter, letters and digits only.
- Objects refer to colours by name, so editing the theme recolours every use, in every deck that
  names the file. A name the theme lacks draws magenta, and `combodeck check` warns about it.
- `defaults` are what new shapes, lines and text boxes get in the app.
- Included themes: Home › Theme offers the built-in theme (ComboDeck) and **Chalkboard**, chalk
  on a slate board (`#2a2d2f`) with accents chosen to stay distinguishable with colour-vision
  deficiencies. Choosing Chalkboard keeps a copy of it inside the deck (`deck.json` › `theme`).
- The bundle keeps a copy at `snapshots/theme.json`; when the file is missing or invalid the deck
  uses that copy (the app shows a badge, `check` warns).
- Link a theme with the `deck.setTheme` command (`{ "path": "../theme.json" }`, `null` to unlink),
  by editing `deck.json`, or with Home › Theme in the app.
- **Named styles** (decision 0023): `styles` names sets of settings objects can follow:

  ```json
  "styles": {
    "callout": { "fill": "light", "stroke": { "color": "accent1", "width": 2 }, "cornerRadius": 8,
                 "text": { "bold": true, "color": "accent1" } }
  }
  ```

  A style may set `fill`, `stroke` (`null`: none), `opacity`, `cornerRadius`, `padding` and `text`
  (box-level `fontFamily`, `fontSize`, `color`, `bold`, `italic`, `align`, `lineHeight`,
  `spaceBefore`, `spaceAfter`). An object
  with `"namedStyle": "callout"` has those settings written into it and follows edits of the
  style; changing one of them on the object unlinks it (it keeps its look). Each object takes what
  it has (a line has no fill). `object.applyStyle` links or unlinks objects; `deck.syncStyles`
  restyles linked objects after the theme's styles change outside the app (the app and exports do
  this themselves). Names start with a letter, then letters, digits, spaces, `-` or `_`.
- **Code and block colours** (decision 0023): `code` sets the token colours of code listings
  (`keyword`, `string`, `number`, `comment`, `function`, `type`); `blocks` sets the heading colour
  of each block kind (`theorem`, `lemma`, …, `algorithm`; `none` uses the text colour; theorem-like
  kinds default to `accent1`).
- **A theme inside the deck** (decision 0020): `deck.json` › `theme` may hold the theme itself (the
  same fields as a theme file) instead of a path, for a talk that shares its theme with nothing
  else. `deck.setTheme` with `{ "theme": { … } }` embeds one. Home › Theme moves a theme
  between a file and the deck.

**Figures in the same style.** `combodeck theme talk.combodeck --mplstyle theme.mplstyle` writes a
matplotlib style sheet (accent colour cycle, body font, text, axes and background colours):

```python
import matplotlib.pyplot as plt
plt.style.use("theme.mplstyle")
```

Other tools can read `theme.json` directly; `combodeck theme <deck> --json` prints the merged theme
with every value filled in.

## Vector export

A slide exports as a vector drawing at its exact size (decision 0028), for example for a laser
cutter or a plotter (set the slide to the material's size with Home › Slide Size): File ▾ ›
Export Vector File in the app, or `combodeck export deck --cut svg` (or `dxf`).

- The file has the slide's exact size in millimetres. SVG keeps the coordinates in points and maps
  them with its view box; DXF (R12) is in millimetres with y up from the slide's bottom-left corner.
- Shapes, paths and lines are outlines. Curves become short straight segments within 0.01 mm. Dashed
  lines are cut into their dashes, and arrowheads are outlined.
- Text becomes the outlines of its letters (as right-click › Convert Text to Outlines does), equations,
  bullets and underlines included.
- Each colour is its own SVG group (`color-ff0000`) or DXF layer (`FF0000`), so another program can
  treat each colour differently.
- `--hairline` (in the app, the hairline box, off by default) draws every line 0.01 mm wide;
  otherwise each line keeps its width.
- SVG keeps fills (the app always keeps them) unless `--no-fills`; without fills, and always in
  DXF, a shape with only a fill becomes its outline.
- Pictures, tables, LaTeX boxes and code are not drawings: they are left out with a warning.

## The clipboard

Copy (Ctrl+C) puts the objects on the clipboard in ComboDeck's own type, and gives other apps only
what has a clean meaning for them (decisions 0041 and 0046):

- **the objects:** JSON in the clipboard type `web application/x-combodeck` (a Chromium web custom
  format). Other apps cannot paste it; ComboDeck reads it first.
- **plain text:** what the objects show, in reading order (top to bottom, then left to right), a
  blank line between objects, a table's cells separated by tabs, math as `$…$` (a display equation
  as `$$…$$`), code and LaTeX boxes as their source.
- **HTML:** the same text formatted (bold, italic, lists, headings, colors resolved to `#rrggbb`,
  tables), for word processors and mail.
- **a picture:** when the copy is a single PNG or JPEG picture, its image with its crop.

A selection with no text and no lone picture (a shape, a line, a group of shapes) gives other apps
one plain sentence instead, saying how to get a picture: "Copied ComboDeck objects. To paste as a
picture, right-click the objects in ComboDeck and choose Copy as PNG, or press Ctrl+Shift+C."
ComboDeck itself never pastes that sentence (decision 0049). A mixed selection gives other apps its
text. For a picture of anything, use Copy as PNG (Ctrl+Shift+C).

The JSON is the app's own payload:

```json
{ "format": "combodeck-objects", "version": 1, "deck": "/path/to/talk.combodeck", "objects": [ … ] }
```

Right-click › Copy as › JSON writes that JSON as plain text, so objects can go through a text
editor or a chat with an LLM, be changed, and be pasted back. Copy as › Text writes only the text,
Copy as PNG (in the menu itself) a picture of the selection (cropped to it, transparent around the objects, at twice
screen resolution), and Copy as › SVG the outlines of its shapes, lines and text (as in a cut file,
with fills; pictures, tables, LaTeX boxes and code are left out), cropped to the selection.

Paste tries, in order: objects in ComboDeck's own clipboard type; JSON text (the payload, a single slide object, a
list of them, or a whole slide file); other text, as a new text box (with `$…$` math); a picture.
Ids are replaced with new ones; string shorthand (`"content": "…"`) is expanded. Pictures copied
from another deck are copied into this one (static) or keep following their file (live).

## Review: comments and change sets

Decision 0050. Both are notes for the people (and AI assistant) working on the deck: never drawn in
the show or in exports.

**Comments** sit on the slide they are about:

```json
"comments": [
  { "id": "comment-3f2a91c0", "author": "user", "text": "Could a figure go here?",
    "created": "2026-12-28T11:25:00.000Z", "rect": { "x": 400, "y": 160, "width": 300, "height": 180 },
    "replies": [ { "id": "reply-77a0c2d1", "author": "agent", "text": "Added one.", "created": "…" } ] }
]
```

`author` is `user` or `agent` (a script or AI assistant). A comment is pinned to `objects` (ids
on the slide), to a point `at` (`{x, y}`), to a rectangle `rect`, or, with none of these, to the
whole slide. `resolved: true` marks a comment as dealt with: ComboDeck grays it out, lists it under
Resolved and draws no marker for it. Commands: `comment.add`, `comment.reply`, `comment.edit` (with
`move: true` it also re-pins the comment), `comment.delete`, `comment.move`, `comment.resolve`
(`resolved: false` opens it again).

**Change sets** in `deck.json`'s `changes` are groups of edits waiting for review: Track Changes
in the Review tab, or one AI assistant turn. Each has `id`, `author`, `title` (the summary),
`created`, optional `comment` (the question it answers), and what it touched:

- `slides`: one entry per slide, `{ id, index, … }`. A slide the change added is
  `{ before: null, after: <slide> }`, one it deleted `{ before: <slide>, after: null }`. A slide it
  edited stores only what changed, `{ edit: { ids, objects?, fields? } }`: `ids.before` (and
  `ids.after`, when different) are the slide's object ids in z-order; `objects` lists the
  top-level objects that changed as `{ id, before, after }` (null: not there); `fields` lists other
  slide fields that changed as `{ key, before?, after? }`. Comments are left out.
- `order`: `{ before, after }`, when the change moved slides.
- `settings`: `{ key, before?, after? }` for deck settings it changed.
- `files`: `{ path, before, after }` for files in the deck's folder changed during an AI
  assistant's turn; `before` and `after` are content hashes in the history folder (below), null
  for no file.

**Keep** (`change.keep`) drops the record and leaves the deck as it is. **Revert**
(`change.revert`) puts back the `before` side, merged three ways, so edits made to the same slides
and objects since are kept where they do not touch the same thing. Scripts and agents may not run
`change.*`.

**History folder.** With History on (the default; a setting for every deck), ComboDeck keeps the
changes you keep or revert, and copies of files around AI assistants' turns, in
`.combodeck-history/<deck name>/` beside the deck:

- `blobs/<sha256>` or `blobs/<sha256>.gz`: file contents, once per content, gzipped when that saves
  space. Before an AI assistant's turn ComboDeck copies the files in the deck's folder here (each
  under 1 MB, at most 64 MB of new content; not hidden folders, `node_modules`, other decks or
  `.cdh` files). A file whose size and modified time have not changed is not read again.
- `records/<sha256>.json.gz`: kept or reverted change sets, and `index.jsonl`: one line per
  closed change, `{ record, how, closed, blobs }`, appended.

After each change the folder drops what nothing needs, then the oldest records while it is over
100 MB. History in the Review tab lists, compares and reverts from it, and clears it. The folder is
never inside a `.cdh` file; add it to `.gitignore`.

## Validation

`combodeck check talk.combodeck` reports every problem with its file and field, e.g.
`slides/results.json: objects.2.width: Too small: expected number to be >=0`. It also lints the
slides (warnings, decision 0017): `off-slide` (an object past the slide's edge), `small-text`
(under 12 pt on a 16:9 slide, more on bigger slides), `mixed-fonts` (more than two families),
`low-contrast` (text under 3:1 against what is behind it), `overflow` (text taller than its
fixed-height box), `merge-field` (a placeholder the merge data does not have), `live-value` (a
live value not read, or a format it does not know), `equation-ref` (a reference to an unknown
equation label, or a label used twice), `named-style` (an object whose theme style is missing, or
that differs from its style) and `symbol` (an instance of a symbol the deck does not have). If the files are
invalid while the app has the deck open, the app keeps showing the last good version and lists the
errors in its status bar until the files are fixed.

## The `combodeck` command

Run from the repository: `pnpm combodeck <command> …` (or `node packages/cli/bin/combodeck.mjs`).
An installed app includes the command too, run by the app's own executable as Node:
`ELECTRON_RUN_AS_NODE=1 /opt/ComboDeck/combodeck /opt/ComboDeck/resources/app.asar.unpacked/out/cli/combodeck.mjs <command>`
on Linux (the `.deb`), and on Windows the same with
`%LOCALAPPDATA%\Programs\ComboDeck\ComboDeck.exe` and
`%LOCALAPPDATA%\Programs\ComboDeck\resources\app.asar.unpacked\out\cli\combodeck.mjs`.
(`combodeck` on the PATH that the `.deb` adds starts the app, not the command.)
A `<deck>` is a `.cdh` file or a deck folder. A command that changes a `.cdh` rewrites the file; one
that changes nothing leaves its bytes alone.

| Command | What it does |
|---|---|
| `new talk.cdh [--title T]` | Create a deck with one empty slide (`talk.combodeck` makes a folder) |
| `pack <deck folder> [out.cdh]` / `unpack <file.cdh> [deck folder]` | A deck folder as one `.cdh` file, or back ([Single-file decks](#single-file-decks)) |
| `check <deck> [--json] [--fix]` | Validate the files; check pictures and snapshots. `--fix` removes snapshots of deleted objects (the app also does this when it opens or closes a deck) |
| `apply <deck> <script.json \| -> [--dry-run] [--human]` | Apply a list of commands (all or nothing), as an agent: human-owned objects are read-only unless `--human` |
| `refresh <deck> [--json]` | Copy live-picture sources into their snapshots; rebuild live tables, data merges and live values from their files; compile changed LaTeX boxes (paper floats too) |
| `export <deck> [-o out.pdf] [--slides a,b] [--handout] [--notes]` | PDF, one page per visible slide (`--handout`: last build step of each; `--notes`: each slide with its speaker notes below, on a page twice as tall), exact slide size |
| `export <deck> --sheet a4 [--landscape] [--margin m] [--gap g] [--bleed b] [--columns n] [--rows n] [--no-marks \| --marks style] [--mark-color c]` | PDF print sheets: the slides N-up on paper at their exact size, with bleed and crop marks ([Data merge](#data-merge)) |
| `export <deck> --cut svg\|dxf [-o dir] [--hairline] [--no-fills] [--slides a,b]` | Vector files, one `<slide id>.svg` or `.dxf` per slide, at the exact size in mm, text as outlines ([Vector export](#vector-export)) |
| `render <deck> --png [-o dir] [--dpi 192] [--slides a,b]` | One `<slide id>.png` per visible slide (`--slides` may name hidden ones) |
| `theme <deck \| theme.json> [--json] [--mplstyle out]` | Show the (merged) theme; write a matplotlib style |
| `theme --init theme.json` | Write a starter theme file with every value |
| `outline <deck> [--slide id]` | The outline as JSON: slide ids, titles, objects with box and text excerpt (`--slide`: that slide's JSON) |
| `commands [prefix] [--json]` | Every command with its arguments (JSON Schema with `--json`); a prefix such as `table.` lists only those |
| `guide [topic]` | Print the guides for AI assistants in `docs/ai/` (no topic: the instructions and the list of topics) |
| `mcp [deck]` | An MCP server on stdio for agents (see [Agents](#agents-the-local-api-mcp-and-python)) |
| `schema [--write dir]` | Print or write the JSON Schemas |

`export` and `render` refresh snapshots and live tables first (`--no-refresh` to skip) and draw with the app's own
renderer, so they need `pnpm build` once and a display (`xvfb-run` on a server).

### Command scripts

A script is a JSON list of steps, each a named command and its arguments; `combodeck commands`
lists them all (`combodeck commands table.`: those whose id starts with `table.`). It is applied in order, and nothing is written if any step fails.

```json
[
  { "command": "slide.add", "args": { "id": "results" } },
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "text", "id": "results-title", "x": 54, "y": 30, "width": 852, "height": 50,
      "style": { "fontSize": 32, "bold": true }, "content": "Results" } } },
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "image", "id": "loss-fig", "x": 54, "y": 110, "width": 420,
      "live": { "path": "../figs/loss.png" } } } },
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "text", "id": "results-eq", "x": 500, "y": 140, "width": 400, "height": 80,
      "content": "Training loss:\n$$L(\\theta) = \\frac{1}{n}\\sum_i \\ell_i(\\theta)$$" } } }
]
```

- Give ids yourself (`slide.add` takes `id`), so later steps can refer to them.
- A picture may leave out `width` and `height` (or give one of them): its size comes from the image
  file, as with Insert › Picture; without `x`/`y` it is centered. Only `combodeck apply` (and so
  MCP and Python on the files) fills these in; the app's local API needs the full box.
- New live pictures get their snapshot right away.

Output is JSON: each step's result (e.g. the new id) and any snapshots written.

## Agents: the local API, MCP and Python

Decision 0017. Every route runs the same named commands; edits are all or nothing and, in the app,
one undo step; agents may not change human-owned objects.

**Local API.** It runs only while AI features are on for the open deck (Review tab; decision 0050),
and serves `http://127.0.0.1:<port>/v1/` with a bearer token. The assistant started in the
Terminal tab gets them as `COMBODECK_AI_PORT` and `COMBODECK_AI_TOKEN`; any other program on the
computer finds port, token and open deck in `~/.combodeck/instances/<pid>.json` (or under
`COMBODECK_STATE_DIR`), written while the API runs. `COMBODECK_API=1` starts the API and writes
that file at launch, AI features or not (tests, scripts); `COMBODECK_API=0` keeps it off;
`COMBODECK_API_PORT` fixes the port.

**AI Edits** (Review tab) is how the user wants AI assistants to change the deck, and the API
enforces it for every `POST commands` (replying to and resolving comments, `POST comments/<id>/reply`
and `/resolve`, are always allowed): **As Change Cards** (the
default) gathers an assistant's edits into a change card, opened by `POST change/begin` or at its
first edit and closed by `POST change/finish`; **Directly** runs them with no card; **Suggest
Only** refuses them (403). `GET status` gives the mode as `aiEdits`. With AI features off (the API
started by `COMBODECK_API=1`), edits run directly. Requests with an `Origin`
header or a `Host` other than `127.0.0.1`/`localhost` are refused.

| Request | Answer |
|---|---|
| `GET status` | Deck folder, title, slide count, document version, current slide, selection |
| `GET deck` | The whole deck JSON |
| `GET slides` | The outline (as `combodeck outline`) |
| `GET slides/<id>` | One slide's JSON |
| `GET slides/<id>/png?dpi=96` | The slide as PNG, drawn as in export. `outline=<area>` draws a dashed box around an area on the picture only; `region=<area>` crops to it. An area is a comment id, `selection`, or object ids separated by commas |
| `GET commands` | The command list with JSON Schemas |
| `POST commands` | Body: a script, or `{ "steps": [...], "label": "…", "human": false }`; answer `{ results, version }`; 400 with `{ error }` if refused |
| `POST refresh` | Body `{ "ids"?: [...] }`: re-read live pictures and tables; their states |
| `GET selection` / `POST selection` | Current slide and selected ids / `{ "slide", "objects" }` to show and select |
| `GET check` | `{ findings }` (the lint rules above) |
| `GET comments` / `GET comments/<id>` | Every comment with its slide / one comment and its thread |
| `POST comments/<id>/reply` | Body `{ "text" }`: reply as the assistant |
| `POST comments/<id>/resolve` | Body `{ "resolved" }` (default true): resolve the comment, or open it again |
| `POST change/begin` | Open a change card for the assistant (As Change Cards), snapshotting the folder's files; answer `{ mode, message }` |
| `POST change/finish` | Body `{ "summary" }`: close the assistant's change card and show it for review |

```sh
TOKEN=$(jq -r .token ~/.combodeck/instances/*.json); PORT=$(jq -r .port ~/.combodeck/instances/*.json)
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:$PORT/v1/slides
```

**MCP.** `combodeck mcp [deck]` serves tools `list_slides`, `get_slide` (JSON and a PNG; `outline`
and `region` as above), `apply_commands`, `refresh_live`, `get_selection`, `check`,
`list_commands`, `list_comments`, `get_comment`, `reply_to_comment`, `resolve_comment`, `begin_change`,
`finish_change` and `read_guide` on stdio. Its instructions are `docs/ai/instructions.md`; `read_guide`
serves the other guides for agents in `docs/ai/`, which `combodeck guide [topic]` prints too
(decision 0055).
Started by the Terminal tab, it reads `COMBODECK_AI_PORT` and `COMBODECK_AI_TOKEN`. When the app
has the deck open the tools go through the local API (changes show at once); otherwise they work on
the files. A `.cdh` deck argument works only while the app has the file open. With a deck argument,
`COMBODECK_AI_PORT` and `COMBODECK_AI_TOKEN` are ignored. Without one, it uses the deck open in the
only running window. For Claude
Code: `claude mcp add combodeck -- node /path/to/combodeck/packages/cli/bin/combodeck.mjs mcp`.

**Python.** `python/combodeck` (no dependencies; `pip install -e python`):
`combodeck.open("talk.combodeck")` uses the app if it has the deck open, else the `combodeck`
command; `slides()`, `slide(id)`, `png(id)`, `apply(steps)`, `run(command, **args)`, `batch()`,
`add_slide()`, `add_text(slide, markdown, x=, y=, width=)`, `add_picture(slide, path, x=, y=, width=, height=)`,
`set_text()`, `refresh()`, `check()`, `selection()`. See `python/README.md`.

## Single-file decks

A `.cdh` file (decision 0044) is the deck file the app saves: a deck folder zipped, laid out so that
programs can recognise it and the same deck always packs to the same bytes.

- The first entry is `mimetype`, stored uncompressed, holding `application/vnd.combodeck+zip`
  (as ODF and EPUB do: the text is at byte 38 of the file).
- Then the folder's files at the zip's root: `deck.json`, the `slides/` files in name order, then
  everything else in name order. Unzipped (without `mimetype`), a `.cdh` is a deck folder.
- JSON is compressed; pictures, videos, audio, PDFs and fonts are stored as they are.
- Every entry is dated 1980-01-01. Half-written `*.tmp` files and `.DS_Store`, `Thumbs.db` and
  `desktop.ini` are left out. An entry outside the folder (`../x`) makes the file invalid.

**Paths.** A path in the deck that leaves it is resolved from the folder that holds the `.cdh`, as if
the `.cdh` were a deck folder of the same name there. Beside `courses/talk.cdh`, the theme
`../theme.json` is `courses/theme.json`, and `project.toml` is looked for from `courses/` up.
So a deck keeps its theme, project and live files when it is saved as a `.cdh` or as a folder in the
same place. Live sources outside the deck are not packed; their snapshots are, so the deck shows the
same on another computer.

**In the app.** The app edits a working copy in its data folder and packs it into the `.cdh` about a
second after each change, and on closing. While a deck is open, a lock file `.~lock.<name>.cdh#`
sits beside it: another window or computer asks before opening it too. If the app stops before
packing, it offers to recover the changes when the deck next opens. If another program (a sync
service, the CLI) changes the `.cdh` while it is open, the app takes in the change.

## Editing the files directly

- Keep the JSON valid and the ids unique; run `combodeck check` when in doubt.
- Add a slide by writing `slides/<id>.json`, then listing the id in `deck.json`.
- The app rewrites a file in its canonical form only when it changes that slide itself.
- If the app and an editor change the *same* slide within a fraction of a second, the last write
  wins. Edits to different slides merge.
