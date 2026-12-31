# 0018 — Phase 1 feedback batch (M13)

**Status:** accepted · 2026-12-25

## Context

The user tried Phase 1 in a sandbox and reported bugs, small features and wording problems
(PLAN M13). Most fixes are plain bugs. This record keeps the few that needed a design choice.

## Text in closed paths

Block arrows, polygons and freeform shapes are `path` objects. A closed path (`closed` is not
`false`) now takes the same optional `text` as a rectangle or oval (`ShapeTextSchema`). The text
area is the bounding box of the path's points, so it is not rotated. Open paths hold no text.

Double-clicking used to start point editing on any path. Now a double-click on a closed path
starts text editing, as it does on a rectangle, and point editing has an **Edit points** button
in the Properties panel. An open path still goes to point editing on a double-click. While point
editing is on, a double-click on the outline adds a point, as before. The editor keeps a separate
`editPoints` flag, so text editing and point editing on the same path never mix.

Options considered: a modifier key on double-click (hard to discover), or a separate text object
grouped with the path (breaks the "a shape holds its text" model of decision 0007).

## Web images

Dropping an image from a web page used to paste its address as text. Now the canvas reads the
dragged image's address from the `text/html` data (the `<img src>`) or from `text/uri-list` (an
address that ends in an image extension). The **main process** downloads it:

- http and https only, with no cookies or credentials;
- at most 25 MiB, a 30 s timeout, and an `image/*` content type;
- the type is checked by sniffing the bytes (PNG, JPEG, SVG).

The picture is stored in the deck's `assets/` folder like a copied picture (decision 0008), so the
deck never depends on the website. The address is kept in the new optional `sourceUrl` field, and
the Properties panel shows it as "From". A `data:` image is decoded in the page. Formats other than
PNG, JPEG and SVG (WebP, GIF, AVIF) are converted to PNG in the page. If the download fails, the
user is told why and the address is pasted as text, as before.

The main process downloads the image rather than the page because most sites do not allow other
origins to read their images (CORS), and because the main process can write the file atomically.

## Vertical lines in tables

Tables had only horizontal border presets. Two settings now control vertical lines:

- `style.verticals`: `none`, `inner` (between columns), `outer` (left and right edges) or `all`.
  When it is not set, the border preset decides, as before (`all` → all, `outer` → outer, the
  others → none). This keeps old decks unchanged.
- A column's `rule`: `left`, `right` or `both`. It draws a line on that side of the column in
  addition to `verticals`. This covers the common case of one line after the label column
  (`l|rrr` in LaTeX).

Per-cell borders remain deferred (Phase 4).

## Column resizing by dragging

A selected table shows a thin invisible handle on each inner column boundary. Dragging a handle
moves width from one neighbour column to the other, so the table keeps its total width. A column
is never narrower than 12 pt. The whole drag is one undo step, because both `table.setColumns` calls
share a coalesce key. This replaces the deferral in decision 0013.

## New child slides

A new child slide goes at the end of the parent's run of descendants. The run is the contiguous
block of slides right after the parent that build on it, directly or through other children.
(`childInsertPoint` in core.) A child the user moved elsewhere does not pull new children after it.

## Snapshot cleanup

`snapshots/` collects the last good render of every live object (rule 6) and a cache of equation
SVGs. Files whose object was deleted used to stay forever. Now `pruneSnapshots` deletes:

- an object snapshot (`<id>.png|jpg|jpeg|svg`) whose id is not an object in the deck, and
- an equation snapshot (`math-<key>.svg`) whose key is not used by any equation, when the caller
  passes the set of keys in use.

An object id always wins over the `math-` prefix, so an object named `math-1` keeps its snapshot.
The app prunes when a deck is closed, when the app quits (with a 3 s limit) and right after a
deck opens. `combodeck check --fix` removes object snapshots only, because the CLI does not
typeset equations and cannot know their keys.

Pruning does not happen during editing, so an undo after a delete still finds the snapshot.

## Golden-image tests

`e2e/golden.test.mjs` renders the demo deck and a fixture deck (`e2e/fixtures/golden.combodeck`)
with `combodeck render --png` at 48 dpi. It compares every slide with a reviewed PNG using
pixelmatch. A slide may differ in at most 0.2% of its pixels, not counting anti-aliased pixels.
The fixture covers shapes, connectors, clip groups, both table styles, vertical lines, decimal
alignment, math in text, theorem and code blocks, and an inherited slide that hides an object.

Fonts are bundled, but hinting and anti-aliasing differ between Windows and Linux, so goldens are
kept per platform in `e2e/goldens/<platform>/`. A platform without goldens skips the comparison
and leaves its renders in `e2e/golden-failures/`. CI uploads that folder as an artifact, so the
first Linux renders can be reviewed and checked in. Goldens are updated with
`COMBODECK_UPDATE_GOLDENS=1` and reviewed before each commit.
