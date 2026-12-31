# 0053 — The Title, Text and Sidebar layout, and layout box ids

## Context

The user guides are decks as well as Markdown pages. Each guide slide explains one task: a title,
a text box with an example under it on the left, and a shaded column on the right with the steps
to try. The user asked for this arrangement as a built-in layout, offered in New Slide ▾ for every
deck, so that later guide decks and the user's own talks can use it.

A guide deck is built by a script (`guides/<name>/deck.mjs`, run by `pnpm sandbox guide-<name>`).
Until now, `slide.add` gave a built-in layout's boxes random ids, so a script could not fill the
boxes of a slide it had just added.

## Options

1. **Each guide script draws its own boxes,** as the first sample did. The layout then exists
   only in the scripts, and New Slide ▾ cannot offer it.
2. **A sixth built-in layout,** `titleSidebar`, beside the five of decision 0032, and box ids that a
   script can predict.

## Choice

Option 2.

- **Geometry.** The sidebar is 38% of the width inside the margins and runs from 20 pt below the
  top edge to the bottom margin of the other layouts (48 pt above the bottom edge, so a footer stays
  clear; it first ran to 20 pt above the bottom edge, over a footer's slide number, and was
  shortened in decision 0055), with the theme's `light` fill and 14 pt padding (at a
  540 pt slide height). The title and the text box share the remaining width, with the usual 3%
  gap. The title's first line is level with the sidebar's first line, and the text box ends where
  the sidebar ends. The title is 28 pt instead of 36 pt and one line high, so that a title of about
  35 characters fits in two thirds of the width; a longer title shrinks to fit. The sidebar's text
  is 16 pt with 1.3 line spacing and 7 pt after each paragraph, to fit a list of steps.
- **Box names and ids.** Every built-in layout now names its boxes Title, Text, Text 2, Text 3 and
  Sidebar, and `slide.add` makes each box's id from the slide id and the name (`steps-title`,
  `steps-sidebar`). An id that is already taken gets a random one, as before. The names also show
  in the Selection pane. Saved layouts (decision 0045) keep fresh random ids, because their boxes
  can be anything.
