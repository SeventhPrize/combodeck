# Recipes: command scripts for common jobs

Each recipe below is a complete script for `apply_commands` (MCP: pass the array as `steps`) or
`combodeck apply <deck> script.json`. Every script runs as it stands on a brand-new deck made by
`combodeck new`, so you can try one before adapting it.

How to adapt them:

- **Slide ids.** These scripts add their own slides with ids they choose (`slide.add` with `id`), so
  later steps can name them. To work on an existing slide, get its id from `list_slides` and drop
  the `slide.add` step. New slides go at the end; pass `after: "<slide id>"` to place one elsewhere.
- **The empty first slide.** `combodeck new` makes a deck with one empty slide whose id is random
  (`slide-1a2b3c4d`). The scripts here can't know that id, so they leave it alone and their slides
  come after it. In a real deck, don't leave it there, or the talk opens on a blank slide: get its
  id from `list_slides`, then either build the title slide on it or remove it with `slide.delete`
  (`ids: ["slide-1a2b3c4d"]`) once your own slides exist.
- **Object ids** must be unique across the whole deck, and slide ids and object ids share the same
  namespace. If a script fails with `id "..." is already used in this deck`, rename.
- **Layout box ids.** `slide.add` with a `layout` creates text boxes named after the slide:
  `<slide>-title`, `<slide>-text`, `<slide>-text-2`, `<slide>-text-3`, `<slide>-sidebar`. Fill them
  with `object.update` and `props: { "content": "<Markdown>" }`.
- **Escaping.** Content strings are Markdown inside JSON, so every TeX backslash is doubled
  (`\\frac`, `\\eqref`) and a line break is `\n`.
- Scripts are all or nothing: if any step fails, nothing is written, and the error names the step.

After applying any of these: `get_slide` on each new slide to look at it, then `check`. Layout boxes
shrink text that doesn't fit, and the picture shows that, so if one box's text comes out visibly
smaller than the rest, you put too much in it: cut, or split the slide. `check` won't tell you. The
`design` guide explains what else to look for.

## A title slide

The opening slide: the talk's title, a subtitle, and who, where and when, centred on a blank slide.
Don't use the `title` layout for this: that's an ordinary slide's heading, 36 pt at the top. The
boxes here are placed by hand at the full content width (x 48, width 864) with centred text, and
they grow with their text, so a two-line title pushes nothing out of place as long as there's room
below it. Sizes follow `design`: a 44 pt title, a 26 pt subtitle in `muted`, and 20 pt for the
rest. `slide.move` puts the slide first, and `deck.setTitle` gives the deck the same title so a
footer's `{title}` field shows it.

```json
[
  { "command": "deck.setTitle", "args": { "title": "Step sizes for SGD" } },
  { "command": "slide.add", "args": { "id": "opening" } },
  { "command": "slide.move", "args": { "ids": ["opening"], "index": 0 } },
  { "command": "object.add", "args": { "slide": "opening", "object": {
      "type": "text", "id": "opening-title", "x": 48, "y": 150, "width": 864, "height": 60,
      "style": { "fontFamily": "heading", "fontSize": 44, "bold": true, "align": "center" },
      "content": "Step sizes for SGD" } } },
  { "command": "object.add", "args": { "slide": "opening", "object": {
      "type": "text", "id": "opening-subtitle", "x": 48, "y": 228, "width": 864, "height": 40,
      "style": { "fontSize": 26, "color": "muted", "align": "center" },
      "content": "Why the schedule matters more than the optimiser" } } },
  { "command": "object.add", "args": { "slide": "opening", "object": {
      "type": "text", "id": "opening-byline", "x": 48, "y": 340, "width": 864, "height": 92,
      "style": { "fontSize": 20, "align": "center", "lineHeight": 1.4 },
      "content": "**A. Author** and B. Coauthor\nDepartment of Statistics, Example University\nGroup meeting, 12 March 2027" } } }
]
```

On a fresh deck the empty first slide is now second; delete it as described above. With a footer
set to `skipFirst`, this slide stays clean.

## Title, text and a sidebar

For a slide that explains one thing in the main column and keeps a side note, a definition or
practical numbers in a shaded sidebar. The layout sizes everything; the script only fills the
boxes, and adds speaker notes for what's said aloud.

The sidebar runs to y = 520, over the footer's slide number. On a deck with a footer, add a step
that ends it at 492: `{ "command": "object.setFrame", "args": { "slide": "method", "id":
"method-sidebar", "height": 472 } }`.

```json
[
  { "command": "slide.add", "args": { "id": "method", "layout": "titleSidebar" } },
  { "command": "object.update", "args": { "slide": "method", "id": "method-title",
      "props": { "content": "Stochastic gradient descent" } } },
  { "command": "object.update", "args": { "slide": "method", "id": "method-text",
      "props": { "content": "Each step uses a random minibatch $B$ of size $b$:\n$$w_{t+1} = w_t - \\eta_t \\nabla L_B(w_t)$$\n- One step costs $O(b)$, not $O(n)$\n- The noise averages out over many steps\n- The step size $\\eta_t$ must shrink for convergence" } } },
  { "command": "object.update", "args": { "slide": "method", "id": "method-sidebar",
      "props": { "content": "### In practice\n- $b$ between 32 and 512\n- $\\eta_0$ around $10^{-2}$\n- Divide $\\eta_t$ by 10 at plateaus" } } },
  { "command": "slide.setNotes", "args": { "id": "method",
      "notes": "Stress that the cost of a step does not depend on $n$." } }
]
```

## Two columns side by side

For a comparison: two approaches, before and after, assumptions and results. `###` headings in a
20 pt box come out at 22 pt, which is about right for column heads. `\alert{...}` colours the point
the audience should take away.

```json
[
  { "command": "slide.add", "args": { "id": "compare", "layout": "twoColumns" } },
  { "command": "object.update", "args": { "slide": "compare", "id": "compare-title",
      "props": { "content": "Full-batch versus stochastic gradients" } } },
  { "command": "object.update", "args": { "slide": "compare", "id": "compare-text",
      "props": { "content": "### Full batch\n- Exact gradient at every step\n- Cost $O(n)$ per step\n- Smooth, monotone loss curve" } } },
  { "command": "object.update", "args": { "slide": "compare", "id": "compare-text-2",
      "props": { "content": "### Stochastic\n- Noisy gradient from a minibatch\n- Cost $O(b)$ per step, with $b \\ll n$\n- \\alert{Many more steps per second}" } } }
]
```

## A numbered equation and a reference to it

A display equation with `\label{...}` gets a number; `\eqref{...}` anywhere in the deck shows it as
"(1)", and `\ref{...}` as "1". Numbers run through the shown slides in order. Here the reference on
the second slide points back to the first. Equations without a label (the gradient) stay unnumbered.
`check` reports a reference to a label that doesn't exist (rule `equation-ref`).

```json
[
  { "command": "slide.add", "args": { "id": "objective", "layout": "titleBody" } },
  { "command": "object.update", "args": { "slide": "objective", "id": "objective-title",
      "props": { "content": "The training objective" } } },
  { "command": "object.update", "args": { "slide": "objective", "id": "objective-text",
      "props": { "content": "We minimise the regularised empirical risk\n$$L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} \\ell\\bigl(f_\\theta(x_i), y_i\\bigr) + \\lambda \\lVert \\theta \\rVert^2 \\label{eq:objective}$$\nThe penalty in \\eqref{eq:objective} keeps $\\theta$ small, and $\\lambda$ sets how small." } } },
  { "command": "slide.add", "args": { "id": "gradient", "layout": "titleBody" } },
  { "command": "object.update", "args": { "slide": "gradient", "id": "gradient-title",
      "props": { "content": "Its gradient" } } },
  { "command": "object.update", "args": { "slide": "gradient", "id": "gradient-text",
      "props": { "content": "Differentiating \\eqref{eq:objective} term by term:\n$$\\nabla L(\\theta) = \\frac{1}{n} \\sum_{i=1}^{n} \\nabla_\\theta \\ell_i + 2 \\lambda \\theta$$" } } }
]
```

## A two-step build that dims the first point

For revealing an argument one point at a time. The second step is a child slide (`parent`): it shows
everything on `claim`, adds the second point, and dims the first with `slide.restyle`. Both steps
share one slide number, and a handout export keeps only the last. For a third step, add a slide with
`parent: "claim-2"` and restyle `claim-p2` there.

The points are separate text boxes on purpose: a restyle applies to whole objects. To light up a
single term on step 2 instead, write `\alert<2>{term}` in the parent's text; no restyle needed.

```json
[
  { "command": "slide.add", "args": { "id": "claim", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "claim", "id": "claim-title",
      "props": { "content": "Why the bound is tight" } } },
  { "command": "object.add", "args": { "slide": "claim", "object": {
      "type": "text", "id": "claim-p1", "x": 48, "y": 140, "width": 864, "height": 40,
      "style": { "fontSize": 24 },
      "content": "1. The upper bound follows from Hoeffding's inequality." } } },
  { "command": "slide.add", "args": { "id": "claim-2", "parent": "claim" } },
  { "command": "object.add", "args": { "slide": "claim-2", "object": {
      "type": "text", "id": "claim-p2", "x": 48, "y": 190, "width": 864, "height": 40,
      "style": { "fontSize": 24 },
      "content": "2. A two-point construction attains it, up to a constant." } } },
  { "command": "slide.restyle", "args": { "slide": "claim-2", "ids": ["claim-p1"],
      "props": { "opacity": 0.35 } } }
]
```

## A results table

A compact table in the booktabs style, numbers aligned on the decimal point, the best row in bold.
The `data` shorthand turns strings into cells (`$...$` becomes math); the first row is the header.
Rows start 24 pt tall, so `table.setRows` gives them room for 20 pt text.

```json
[
  { "command": "slide.add", "args": { "id": "results", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "results", "id": "results-title",
      "props": { "content": "Test accuracy (%) on three benchmarks" } } },
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "table", "id": "results-table", "x": 150, "y": 150, "width": 660,
      "columns": [
        { "width": 240, "align": "left" },
        { "width": 140, "align": "decimal" },
        { "width": 140, "align": "decimal" },
        { "width": 140, "align": "decimal" }
      ],
      "data": [
        ["Method", "CIFAR-10", "SVHN", "STL-10"],
        ["Baseline", "91.2", "95.1", "78.4"],
        ["Ours", "93.8", "96.0", "81.7"],
        ["Ours, no augmentation", "92.5", "95.4", "79.9"]
      ],
      "style": { "borders": "booktabs", "headerRow": true, "fontSize": 20 } } } },
  { "command": "table.setRows", "args": { "slide": "results", "id": "results-table",
      "rows": [0, 1, 2, 3], "height": 34 } },
  { "command": "table.setCells", "args": { "slide": "results", "id": "results-table",
      "cells": [{ "row": 0, "col": 1 }, { "row": 0, "col": 2 }, { "row": 0, "col": 3 }],
      "align": "center" } },
  { "command": "table.setCells", "args": { "slide": "results", "id": "results-table",
      "cells": [{ "row": 2, "col": 0 }, { "row": 2, "col": 1 }, { "row": 2, "col": 2 }, { "row": 2, "col": 3 }],
      "bold": true } }
]
```

Sizing and placing a table:

- **The table's `width` is always the sum of its column widths.** Give each column a `width` and
  the table's own `width` is recomputed from them; give only the table `width` and the columns
  share it equally. Here 240 + 3 × 140 = 660.
- **Centre it** by setting `x` to (slide width − table width) / 2, here (960 − 660) / 2 = 150. Or,
  after adding it, `object.align` with `"ids": ["results-table"], "edge": "center", "relativeTo":
  "slide"`.
- **Header cells wrap** when a column is narrower than its heading: a 20 pt "Test accuracy (%)"
  wraps in a 160 pt column. Check the picture, then widen that column with `table.setColumns` (`slide`, `id`,
  `columns`: a list of column indices, then any of `width`, `align`, `rule`); the table's width
  follows, so re-centre it afterwards. Or shorten the heading and put the unit in the title, as
  here.

Other table commands: `table.setCell` (one cell's content, Markdown), `table.insertRows`,
`table.deleteRows`, `table.insertColumns`, `table.deleteColumns`, `table.merge`, `table.split`,
`table.setColumns` (width, align, vertical `rule`), `table.setStyle` (borders, banding, fills,
font). Rows and columns are counted from 0. For a table that follows a CSV file, see `figures`.

## A code listing

For showing the few lines of code that matter. Leave out `height`: it's computed from the number of
lines. Lines never wrap, so the box must be wide enough for the longest one. The listing default is
14 pt; 18–20 pt reads from the back.

```json
[
  { "command": "slide.add", "args": { "id": "loop", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "loop", "id": "loop-title",
      "props": { "content": "The training loop" } } },
  { "command": "object.add", "args": { "slide": "loop", "object": {
      "type": "code", "id": "loop-code", "x": 120, "y": 140, "width": 720,
      "language": "python", "fontSize": 20, "lineNumbers": true,
      "source": "for epoch in range(n_epochs):\n    for x, y in loader:\n        loss = criterion(model(x), y)\n        optimizer.zero_grad()\n        loss.backward()\n        optimizer.step()\n" } } }
]
```

To change it later: `code.set` with any of `source`, `language`, `fontSize`, `lineNumbers`; the
height refits.

## A definition and a theorem

Styled blocks are text boxes with a `block`. Two ways to make one: give `block` explicitly (the
theorem), or write the whole content as a Markdown callout, `> [!kind] Title` followed by `>` lines
(the definition), which `object.add` turns into the same thing with the preset style: 20 pt, the
block padding, and italics for theorems, lemmas, propositions and corollaries. A block written out
by hand gets none of that, so the theorem below sets `style` and `padding` to match. The callout is
less to type; the explicit form is what you'd use to add `number` or `heading`. Theorem-like blocks
share one counter in slide order; set `"number": "3.2"` in `block` to match the paper instead.

A proof is the same with `"block": { "kind": "proof" }`: unnumbered, ending with ∎.

```json
[
  { "command": "slide.add", "args": { "id": "theory", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "theory", "id": "theory-title",
      "props": { "content": "When does SGD converge?" } } },
  { "command": "object.add", "args": { "slide": "theory", "object": {
      "type": "text", "id": "theory-def", "x": 72, "y": 130, "width": 816, "height": 70,
      "content": "> [!definition] Robbins–Monro step sizes\n> A sequence $(\\eta_t)$ with $\\sum_t \\eta_t = \\infty$ and $\\sum_t \\eta_t^2 < \\infty$." } } },
  { "command": "object.add", "args": { "slide": "theory", "object": {
      "type": "text", "id": "theory-thm", "x": 72, "y": 260, "width": 816, "height": 80,
      "block": { "kind": "theorem", "title": "Robbins and Monro" },
      "style": { "italic": true, "fontSize": 20 },
      "padding": { "top": 4, "right": 10, "bottom": 6, "left": 10 },
      "content": "If $L$ is convex and smooth and $(\\eta_t)$ are Robbins–Monro step sizes, then $w_t \\to w^\\star$ almost surely." } } }
]
```

`text.setBlock` (`slide`, `id`, `block` or `null`) turns an existing text box into a block or back.

## Sections and an agenda

For a talk long enough to need signposts. `slide.setSection` makes a slide start a section (like
beamer's `\section`); it and the slides after it belong to that section until the next one. A text
line `{agenda}` lists the sections; on a slide inside a section the other sections are dimmed, so
copying the agenda slide to the start of each section gives the familiar "where are we" slide. A
footer can also show the current section (next recipe).

```json
[
  { "command": "slide.add", "args": { "id": "outline", "layout": "titleBody" } },
  { "command": "object.update", "args": { "slide": "outline", "id": "outline-title",
      "props": { "content": "Outline" } } },
  { "command": "object.update", "args": { "slide": "outline", "id": "outline-text",
      "props": { "content": "{agenda}" } } },
  { "command": "slide.add", "args": { "id": "motivation", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "motivation", "id": "motivation-title",
      "props": { "content": "Why step sizes matter" } } },
  { "command": "slide.setSection", "args": { "id": "motivation", "section": "Motivation" } },
  { "command": "slide.add", "args": { "id": "schedule", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "schedule", "id": "schedule-title",
      "props": { "content": "A decaying schedule" } } },
  { "command": "slide.setSection", "args": { "id": "schedule", "section": "Method" } },
  { "command": "slide.add", "args": { "id": "evaluation", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "evaluation", "id": "evaluation-title",
      "props": { "content": "What we measured" } } },
  { "command": "slide.setSection", "args": { "id": "evaluation", "section": "Results" } }
]
```

`slide.setSection` with `section: null` ends a section at that slide (it joins the one before).

## A row of boxes, aligned, spaced and connected

For a pipeline or a process diagram. The boxes are drawn roughly, then `object.align` lines up
their middles and `object.distribute` makes the gaps equal between the outermost two (the first box
starts at the 72 pt margin and the last ends at 888, so the row is centred). Connectors are attached
to the boxes' anchors (`top`, `right`, `bottom`, `left`, `center`) and re-route themselves whenever
a box moves; add them after the boxes they join. Colours are theme names.

```json
[
  { "command": "slide.add", "args": { "id": "pipeline", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "pipeline", "id": "pipeline-title",
      "props": { "content": "From raw data to a trained model" } } },
  { "command": "object.add", "args": { "slide": "pipeline", "object": {
      "type": "rect", "id": "stage-data", "x": 72, "y": 250, "width": 200, "height": 90,
      "cornerRadius": 10, "fill": "light", "stroke": { "color": "accent1", "width": 1.5 },
      "text": "Raw data" } } },
  { "command": "object.add", "args": { "slide": "pipeline", "object": {
      "type": "rect", "id": "stage-features", "x": 330, "y": 230, "width": 200, "height": 90,
      "cornerRadius": 10, "fill": "light", "stroke": { "color": "accent1", "width": 1.5 },
      "text": "Features" } } },
  { "command": "object.add", "args": { "slide": "pipeline", "object": {
      "type": "rect", "id": "stage-model", "x": 688, "y": 270, "width": 200, "height": 90,
      "cornerRadius": 10, "fill": "light", "stroke": { "color": "accent1", "width": 1.5 },
      "text": "Model" } } },
  { "command": "object.align", "args": { "slide": "pipeline",
      "ids": ["stage-data", "stage-features", "stage-model"], "edge": "middle" } },
  { "command": "object.distribute", "args": { "slide": "pipeline",
      "ids": ["stage-data", "stage-features", "stage-model"], "axis": "horizontal" } },
  { "command": "object.add", "args": { "slide": "pipeline", "object": {
      "type": "connector", "id": "link-features",
      "from": { "object": "stage-data", "anchor": "right" },
      "to": { "object": "stage-features", "anchor": "left" },
      "stroke": { "color": "text", "width": 2 } } } },
  { "command": "object.add", "args": { "slide": "pipeline", "object": {
      "type": "connector", "id": "link-model",
      "from": { "object": "stage-features", "anchor": "right" },
      "to": { "object": "stage-model", "anchor": "left" },
      "stroke": { "color": "text", "width": 2 } } } }
]
```

`object.align` takes `edge` (`left`, `center`, `right`, `top`, `middle`, `bottom`), `relativeTo`
(`selection`, the default, or `slide`) and `keepSpacing` (move the objects as one block).
`object.distribute` takes `axis` and `relativeTo`; with `selection` it does nothing for fewer than
three objects, and with `slide` it spreads them edge to edge, the first touching the slide's left
edge and the last its right, which is rarely what you want. `object.repeat` makes a grid of
copies; `object.group` groups objects.

## A footer with slide numbers

The deck's footer is one setting drawn on every slide in small body-font text: `text` at the
bottom left (here the deck title, via the `{title}` field), the current section in the middle, and
"3 / 12" at the bottom right. `skipFirst` leaves the first shown slide (the title slide) clean;
`slide.setFooter` turns it off on other slides, here a closing slide.

On a fresh deck this leaves no footer visible anywhere: the deck's first slide is skipped and
`thanks` has it turned off. That's expected. It shows on every slide in between, so to see it, add
a slide before `thanks` (or apply this to a real deck) and `get_slide` that one: it ends in
"2 / 3" at the bottom right.

```json
[
  { "command": "deck.setTitle", "args": { "title": "Step sizes for SGD" } },
  { "command": "deck.setFooter", "args": { "footer": {
      "text": "{title}", "section": true, "number": "numberOfCount", "skipFirst": true } } },
  { "command": "slide.add", "args": { "id": "thanks", "layout": "title" } },
  { "command": "object.update", "args": { "slide": "thanks", "id": "thanks-title",
      "props": { "content": "Thank you. Questions?" } } },
  { "command": "slide.setFooter", "args": { "ids": ["thanks"], "show": false } }
]
```

Other footer fields: `header` (top right), `countHidden` (hidden slides keep their numbers).
`deck.setFooter` with `footer: null` removes the footer. Footer text may use `{title}`,
`{section}`, `{slideNumber}` and `{slideCount}`. For a number inside a slide's own text, write
`{slideNumber}` in its Markdown.
