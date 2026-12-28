# 0032 — Starter layouts (M28)

## Context

A new slide in PowerPoint starts from a layout: a title box and one or more content boxes with
"Click to add …" prompts. The user asked for five: blank; a title at the top; a title and a body;
a title and two columns; a title and three columns.

## Options

1. **Layouts as hidden master slides** in every deck, with new slides as their children. That reuses
   inheritance (decision 0012), but every deck would carry five masters it may never use, and a
   slide's boxes would belong to the master until clicked into (the inherited-placeholder flow).
2. **Layouts as a recipe in core.** `slide.add` with `layout` creates the empty text boxes as the
   slide's own objects, each with a `placeholder` prompt.

## Choice

Option 2. The boxes are ordinary objects the moment the slide exists, so moving, deleting or
restyling one needs nothing new, and the file shows exactly what is on the slide. A deck that
wants a shared look still uses a master (decision 0012); the two combine, since `layout` and
`parent` can be passed together.

- The sizes follow the deck's slide size: margins are 5% of a 16:9 width, the title is 36 pt and
  the body 20 pt on a 540 pt high slide, scaled with the height. Columns are separated by 3% of the
  width. The title sits at the bottom of its box, so one- and two-line titles share a baseline area;
  every box shrinks its text to fit (`autofit: shrink`).
- An empty box with a prompt has a dashed edge in the editor, so the columns can be seen before
  anything is typed; neither shows in thumbnails, the show or exports.
- One undo step makes the whole slide.

## Same milestone: stray delimiters in the TeX field

Typing `$x^2$` into an equation's TeX field (a habit from LaTeX) used to keep the dollar signs as
literal TeX. The field now drops one pair of surrounding `$…$`, `$$…$$`, `\(…\)` or `\[…\]` when the
equation is applied (`stripMathDelimiters` in core).

## Proposed, not built

More layouts the user may want (to be decided after the aesthetic review): a title slide (title,
subtitle, authors and date, centred); a section header; comparison (two columns with a heading
each); text beside a figure; a theorem or definition slide (a styled block under the title); a
large centred equation; a full-slide figure with a caption.

**Later:** decision 0045 adds layouts the user saves from a slide, kept in the deck and listed after
these in New Slide ▾.
