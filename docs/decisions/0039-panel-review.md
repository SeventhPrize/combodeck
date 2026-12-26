# 0039 — Panel review: behind the parent, paint opacity, and the panel layout

## Context

After the ribbon review (decision 0034) the user worked through a deck with one slide per Format
panel section and left feedback on each. Most of it was about order and wording. A few points
needed new fields or a choice between designs, and those are recorded here.

## Objects behind the parent slide

A child slide draws its parent's objects beneath its own (decision 0012). A slide sometimes needs
one of its own objects under the inherited ones: a picture under a master's frame, or a
background band under the title placeholder.

Options:

- **A flag on the object, `behindParent: true` (chosen).** The slide's objects keep one z-order
  list. Those with the flag are drawn first, then the inherited objects, then the rest. In the
  Layers panel the inherited objects form one block, with an eye to hide each and the ⋯ look
  menu. Dragging a layer onto the block or below it sets the flag, and dragging it above clears
  it. The file stays a single list, and an agent adds one field.
- **A second list on the slide (`under: [...]`).** This is explicit, but every command that finds
  an object by id or walks a slide's objects would need to look in two lists.
- **A z-index for the inherited block.** One number on the slide, like "insert the parent here",
  is short, but it would shift whenever an object is added or deleted.

Inherited objects pass the flag down: a grandchild draws its parent's behind-objects under the
grandparent's objects, as each slide does on its own. On the canvas a click passes through the
inherited layer to an object behind it, because inherited objects cannot be selected.

## Fill and outline opacity

The user wanted opacity in the colour pickers, not in Draw › Style, and wanted Recolor to stay
where it is.

Options:

- **Colours with alpha (`#rrggbbaa`).** This is compact, but theme colours cannot carry an alpha.
  It would also break the rule that a colour is `#rrggbb` or a theme name (decision 0011), along
  with lint's contrast check and the "used in this deck" row.
- **Separate fields (chosen).** `fillOpacity` on objects that have a fill, and `opacity` on a
  stroke. Each picker shows a slider and a percentage under the swatches when the colour is not
  "none". The text colour picker has no opacity: faded text is usually a mistake, and the object's
  opacity covers it.

Fill opacity fades a gradient as a whole. Stop opacity (decision 0027) still sets each stop.

## Gradient outlines

The Outline section now has a type, like Fill: No outline, Solid, Linear gradient or Radial
gradient. `stroke.gradient` is drawn on rectangles, ovals, preset shapes and paths. Lines and
connectors keep a solid colour, because a gradient along a thin line runs across the line's box,
not along the line, and that would surprise the user.

## Panel layout

- Order: Position and size, then a section named after the object, holding what its yellow
  handles do (Rectangle, Oval, Star…), then Style (opacity and named style), then Fill and Outline.
  Text boxes put Style before Text box.
- Object opacity moved into Style; the separate Opacity section is gone.
- Help text under buttons became tooltips. Help stays only where the panel would be unclear
  without it: the symbol's text and the group's mask line.
- The slide panel gained a Name (`slide.name`, `slide.rename`), and the slide list shows it.
  Inherited objects moved to the Layers panel; the slide panel only counts them.
- Tables have a Cell section. Column width, row height and column align sit next to new per-cell
  overrides: `fontSize`, `color`, `bold` and `italic` on a cell, over the table's style.
- Draw › Style's three icons open popovers with the panel's Fill, Outline and font controls, so
  the ribbon gives the full settings without switching to the panel.
- Home › Paragraph has Fit ▾ (the panel's Fit choices), and Spacing ▾ is slimmed to its icon.
