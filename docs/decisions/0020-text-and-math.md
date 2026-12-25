# 0020 — Text and math (M15)

**Status:** accepted · 2026-12-25

## Context

M15 (PLAN) covers fitting text to its box, display equations without a separate `$$` block,
pasting Markdown in the app, keeping a theme inside the deck, and pictures that fill their box.

## Text autofit

A text box with a fixed height (`autoHeight: false`), and the text of a shape, may set
`autofit`:

- `shrink`: the text gets smaller when it would overflow, never larger (PowerPoint's "Shrink text
  on overflow").
- `fit`: the text is sized up or down to fill the box.

The scale is **computed by the editor and stored** in `fontScale` (1: as styled). Exports and the
CLI render with the stored value, so they need no layout pass and give the same page as the
canvas. A script that changes fitted text leaves the old scale until the deck is opened in the app,
which recomputes it and folds the change into the edit that caused it.

Rendering uses CSS `zoom` on the text area, with the insets divided by the scale so they keep their
size. Zoom scales every font size, equation and list indent together and lets the text rewrap in
the same box, which a per-run font-size change would not do for equations and fixed indents. The
editor finds the largest scale that fits by bisection, measuring in the text area's own (zoomed)
coordinates, so rotation and the canvas zoom do not affect the result. Before searching it checks
whether the stored scale is still right, so an unchanged box costs two layouts.

The Properties panel has one **Fit** setting: resize the box to fit the text (a text box's
`autoHeight`), shrink the text when it overflows, size the text to fill the box, or keep the text
size. The lint rules read fitted text at its scale and do not report it as overflowing.

Options considered: a font-size scale applied to each run (equations and fixed insets would not
scale), or computing the scale at export time (the CLI has no layout engine; decision 0004).

## Automatic display equations

An inline equation that is alone in its paragraph (spaces aside) is shown as display math: display
style, centred, with display spacing. This matches how people type a displayed formula on a slide,
without the `$$…$$` block. The `inline: true` attribute on the equation keeps it inline; the
equation popover has a checkbox for it ("Keep this equation in the line of text").

The rule is one core function (`autoDisplayMath`) used by the renderer and by `collectMath` (which
pre-renders equations). The editor applies it through a ProseMirror decoration on the paragraph and
the equation, so the document never changes type when text is typed beside an equation.

## Markdown paste in the editor

Pasting plain text that uses Markdown or TeX (headings, list items, emphasis, code, `$…$`,
`\cite`, attribute spans) into a text box converts it with the same Markdown dialect that scripts
use (decision 0017). Rich text copied from this app keeps its own structure. Pasting on the canvas
already made a text box from Markdown.

## Theme in a file or in the deck

`deck.json` › `theme` is a theme file's path (decision 0011) **or the theme itself**, with the same
fields as a theme file. An embedded theme suits a one-off talk; a file suits a project's decks and
figure scripts. Design › Theme… switches between them: "Keep the theme in this deck" copies a
linked theme in (the file is not changed), "Save as a theme file…" writes an embedded theme to a
file and links it, and "Save in this deck" saves an edited built-in theme into the deck.
`deck.setTheme` takes `{ path }` or `{ theme }`.

## Picture fit

`fit` on a picture is `contain` (the whole picture, as before), `cover` (fill the box, keep the
aspect, trim the edges) or `fill` (stretch). `focus` (fractions of the picture's width and height)
picks the part that stays in view with `cover`. A crop replaces the fit: a cropped picture shows the
kept part filling its box, as before.
