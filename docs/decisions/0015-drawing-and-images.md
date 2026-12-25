# 0015 — Drawing and images (M10)

**Status:** accepted · 2026-12-25

## Context

M10 brings the drawing tools a technical talk needs beyond rectangles, ovals and lines (SCOPE §6.6,
§6.9): polygons, block arrows, freehand and click-to-place paths with rounded corners, connectors
that stay attached to shapes, picture crop and masks, PDF figures straight from a paper, and the
precision aids (ruler guides, a grid, a set nudge distance, poster sizes). The file stays the API
(architecture rule 5): everything must be plain, editable JSON that a script or an LLM can write.

## Options and choices

**One path object, or a type per shape.** A `polygon`, `blockArrow`, `freeform` … type each would
keep the shape's intent (resize a 5-gon and it stays regular) but multiplies the schema and the
render, hit-test and transform code. **Chosen: one `path` type** (`points` with an optional
per-vertex corner radius `r`, `closed`, `smooth`). The tools are generators: a regular polygon, a
block arrow, a simplified scribble (Ramer–Douglas–Peucker) and a freeform all become points. A
path is then edited the same way whatever made it (double-click: drag, add and delete points; round
one corner or all). Scripts write points directly. Lost: re-parameterising a polygon after the
fact; it can be redrawn.

**Connectors: stored route or derived route.** A connector's route depends on the objects it joins,
so storing only the ends would make every renderer (app, CLI, export) route it. Storing only the
route would go stale when a shape moves. **Chosen: both.** `from`/`to` name an object and an anchor
(`top`, `right`, `bottom`, `left`, `center`); `points` is a cache of the route. A core *derivation*
(`CommandRegistry.addDerivation`) runs after every command, inside the same Immer produce, and
re-routes connectors whose ends moved, so undo, autosave and file watchers see one consistent change.
Renderers just draw `points`. Elbow routing is a deliberate small router (one or two bends from the
anchors' directions), not obstacle avoidance (P2 if wanted).

**Crop.** Store the crop as **fractions of the image trimmed from each side** (`crop.left` …), not
as an image-space rectangle in pixels: it needs no knowledge of the image's pixel size (unknown to
the CLI for live sources until read) and survives the source being re-exported at another
resolution. With a crop the kept part fills the box; the `image.crop` command keeps the image's
scale and position on the slide (the box shrinks or grows around what stays, rotation included), so
dragging crop handles feels like PowerPoint's. Render: the `<img>` is scaled by
`1/(1 − left − right)` and offset inside a clipping box.

**Masks.** PowerPoint crops to a shape; Illustrator has clipping masks. **Chosen: Illustrator's
clipping mask as a group flag** (`group.clip`): the topmost child is the mask shape, not drawn; the
others show only inside it. It clips anything (pictures, text, tables, other groups) with one SVG
`clipPath`, which also clips the HTML inside `foreignObject` (checked in the CLI render). The group's
bounds are the mask's, so alignment and snapping use what is visible. Release clears the flag.

**PDF figures.** Papers' figures are PDFs. Options: rasterise (loses vector quality), embed a PDF
renderer (pdf.js: heavy, and the CLI would need it too), or **convert one page to SVG with
`pdftocairo -svg`** (chosen; already required for LaTeX boxes). The SVG is the snapshot
(`snapshots/<id>.svg`) or, for a static insert, the stored asset (`assets/<name>.svg`), so every
renderer shows a plain SVG and the deck opens without poppler. `live.page` picks the page. A
conversion that fails keeps the last good render and reports why (rule 6).

**Guides, grid, nudge.** Editing aids that belong to the document (a poster's margins are a property
of the poster) live in `deck.json` (`guides`, `grid`, `nudge`), changed through commands
(`deck.setGuides`, `deck.setGrid`, `deck.setNudge`) like everything else, and are never drawn in
slides or exports. Guides and grid lines join the smart-guide snap targets; Alt still turns
snapping off.

**Eyedropper.** Chromium's `EyeDropper` API, available in Electron, picks a colour anywhere on the
screen; the button hides where the API is missing.

**Poster sizes.** Presets for A0 and A1 (portrait) and 48 × 36 in and 36 × 24 in (landscape) in the
slide size dialog, with a swap button for orientation. They only fill in width and height.
