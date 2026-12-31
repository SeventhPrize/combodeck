# 0024 · Data merge and print sheets

**Context.** M19 (SCOPE Phase 2): nanDeck-style decks, meaning cards, badges, certificates and
per-student handouts made from a spreadsheet. A template slide with `{{field}}` placeholders and a
CSV/TSV file make one slide per row. The slides then print N-up on paper at their exact size,
with bleed and crop marks.

## Where the merged slides live

Options:

1. **Virtual slides.** The template expands into rows only when drawn or exported. Nothing is
   written to disk. Rows cannot be picked out, numbered, given build steps or touched up, and
   every consumer (sorter, show, exports, CLI, outline, MCP) would need to know about the
   expansion.
2. **Copies.** Each row's slide is a full copy of the template's objects with the values filled
   in. Editing the template then means merging again, and that overwrites every hand edit.
3. **Child slides holding only their row (chosen).** Each merged slide is a child of the template
   (decision 0012) with `mergeRow: { values, number, total }` and usually no objects of its own.
   `inheritedObjects` fills the placeholders of what the slide inherits, using the nearest
   `mergeRow` up the chain. The editor, thumbnails, show, PDF/PNG export and CLI therefore all
   show filled slides with no extra code. Editing the template changes every merged slide.
   A merged slide can still carry its own objects or `hide`/`restyle` entries, and its build-step
   children inherit its row.

The template gets `merge: { source, key?, copies?, delimiter? }` and is hidden the first time, so
it acts as a master.

**Ids.** With a `key` column, slides are `<template>-<slug(key)>`, and copies of one row get `-2`,
`-3`, …. Without a key they are `<template>-row<n>`. When rows are reordered, added or removed, a
slide keeps its id, its own objects and its children; slides for rows that are gone are deleted.
The block of merged slides stays right after the template.

**Placeholders.** `{{column}}` with optional spaces inside the braces. `{{#}}` is the slide's
number in the merge and `{{##}}` is how many there are. A name the data does not have stays as
written, and `check` reports it (rule `merge-field`), so a typo shows up. Placeholders are filled
in text (marks kept), shape text, table cells, code, symbol-instance text and object names, and in
an image `src` (one picture per row). An object whose text is only placeholders that are all
empty is hidden, and so is a picture whose `src` fills to nothing. This is the usual
"empty field hides the line" rule of mail merge.

**Refresh.** `slide.merge` with `text` or `rows` re-plans the slides. Without either, it only saves
the settings. The app follows `source` through the same file watcher as live tables (ids
`merge:<slide>`). `combodeck refresh`, `export` and `render` read the file first, and a missing
file leaves the last merged slides in place (architecture rule 6). Re-merging unchanged data
writes nothing, so a touched file adds no undo step.

## Print sheets

`sheetLayout(slideSize, sheet)` in core is pure geometry. Sheet settings are `paper` (a name or a
size in points), `landscape`, `margin`, `gap` and `bleed`, in points, plus `marks`. Slides are
never scaled: a 63 × 88 mm card prints at 63 × 88 mm. The grid is centred, and the layout reports
an error when not even one slide fits.

- **Bleed.** Each cell is the slide plus its bleed, clipped and filled with the slide background.
  Inside the cell the slide draws with `overflow: visible`, so objects that run past the slide
  edge fill the bleed, as in print layout tools. Objects that stop at the edge show the
  background colour in the bleed.
- **Crop marks** are 0.25 pt black lines in the margin. Each one starts 3 pt past the outer bleed
  edge, sits on every cut position, and runs 12 pt outward. Marks inside the grid would be
  printed on neighbouring cards, so they go only outside it.
- **Export.** The same print page renders the sheets, so they match the screen. The app has
  File › Export › Sheet, a dialog that reports how many slides fit. The CLI has
  `export --sheet a4|letter|WxHmm [--landscape] [--margin] [--gap] [--bleed] [--no-marks]`.
  Lengths take units (`3mm`, `0.25in`; points by default). PNG export stays one image per slide.

A row makes at most 1000 copies and a merge at most 5000 slides, so a typo in the copies column
cannot fill the deck. Not done: imposition for duplex printing (card backs mirrored on the next
sheet). It can be added if a real deck needs it.
