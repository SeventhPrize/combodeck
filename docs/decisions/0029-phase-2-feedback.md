# 0029 · Phase 2 sandbox feedback (M24)

## Context

The Phase 2 hands-on deck (`testing/phase-2/`) came back with notes on its slides. Most were bugs
with one obvious fix. A few needed a choice, recorded here.

## Choices

**Citation styles.** The project's `project.toml` names a `cite_style`, which the LaTeX paper shares.
The style menu on the Insert tab does not rewrite that file. It sets `citeStyle` in `deck.json`,
which overrides the project's style for this deck only ("From the project" removes it again). Five
styles were added to the three that came with `@citation-js/plugin-csl`: IEEE, MLA (9th edition),
Chicago (18th edition, author-date), ACM and Nature, downloaded unchanged from the CSL project's
style repository into `packages/core/src/csl-styles.json`. They and the bundled locales are
CC BY-SA 3.0. We considered writing our own styles to avoid the share-alike terms. We kept the
published ones because they are maintained and more complete, and using them as data is
straightforward. `THIRD_PARTY_NOTICES.md` records them. Nature raises its citation numbers. The
inline label is plain text, so raised numbers become Unicode superscript digits.

**Regular polygons and stars.** A polygon or star is stretched to fill its box, so a regular shape
needs a box in its natural proportions: a hexagon with a vertex at the top is
$\sqrt{3}/2$ as wide as it is tall. A new `regular` flag (default true) makes the app keep those
proportions when the shape is drawn, resized on any handle, sized in the panel, or given another
number of sides. The box is refitted about its center. The flag only steers the app: a file may give
any box, and `false` (the panel's "Keep the polygon regular" box) frees the shape.

**Child slides.** Child Slide on a slide that is itself a build step used to make a grandchild. Now
it makes a sibling at the end of the family, so steps stay one level deep by default. Nesting is
explicit: `slide.demote` (Tab in the slide list) makes a slide the last child of its previous
sibling, and `slide.promote` (Shift+Tab) makes a step its parent's sibling, after the parent's
family, with its own children. Promote does not copy the parent's objects in: the slide now shows
what its new parent shows. The slide list indents build steps only. Slides on a master (a hidden
parent) sit at the left edge and show no parent marker.

**Measure tool.** Dragging still measures a distance. A click without a drag measures the object
under it, inside groups too: a rectangle, oval, preset shape or closed path gets its area (holes
taken out, by the fill rule) and the length of all its outlines; a line, connector or open path gets
its length. Curves are flattened to within 0.002 pt. Ovals use the true ellipse (exact area, and a
perimeter from a 4096-sided polygon corrected for its known shortfall). The drawn oval is four
Bézier arcs and differs from the true ellipse by about 0.03%. `measureObject` in core does the work.

**Window layout.** The widths of the slide list and the properties panel, the height of the notes
pane, and which panel sections are folded are view preferences. They live in localStorage
(`combodeck.layout`), not in the deck. Notes start hidden. The ribbon body has a fixed height, so
switching tabs or showing a tooltip no longer moves the slide.

**Installed fonts.** The font menu lists the families installed on this computer under their own
heading, read with the Local Font Access API (Electron grants it without a prompt). A deck that
uses one shows a fallback font on a computer without it. The menu's group name, "Fonts that travel
with the deck", marks the bundled ones.

**One color picker.** Every color field, the theme dialog's palette included, uses the same picker:
theme colors, standard colors, recent colors (remembered across decks), colors used in the deck,
an eyedropper and the system picker. Palette entries in the theme dialog pick literal colors, and
the dialog's pickers show the theme being edited. "No fill" is also a fill type, beside solid and
gradient.

## Second round (retest of the M24 deck)

- **Block arrow rounding.** The corner radius rounds only the two corners at the butt. The head and
  the shoulders stay sharp.
- **Turning a fill or outline back on.** "No fill" and "No outline" remember the color (and, for an
  outline, its width and dash) the object had, and turning them back on restores it. The memory is
  per object and lasts for the session only; it is not written to the deck. After a restart the
  fill comes back as accent 1 and the outline as the theme's default.
- **Eyedropper.** A small icon button in the picker instead of a wide text button.
- **Position and size.** The 9-point grid is smaller, and the aspect-ratio lock is a "Lock"
  checkbox under it, beside the W/H row. The rotation box has a ▾ list of angles at 45° steps
  (absolute angles for one object, turns of −90° to 180° for a selection).
- **Slide jumping with a tool on.** A tool hint wider than the canvas used to give the canvas a
  horizontal scrollbar, which moved the slide up when the tool turned on. Hints now wrap inside
  the canvas.
- **Inherited objects.** The per-row list of looks became a small ⋯ menu beside each object's
  checkbox, and the object's name previews its look. The menu adds "Bolded", so restyles now merge
  nested settings (`{ "style": { "bold": true } }` keeps the rest of the text style) instead of
  replacing them.
