# 0045 — Layouts made from slides

## Context

A deck has two ways to start a slide from a pattern:

- **Masters** (decision 0012) are live. A child draws its master's objects, and changing the master
  changes every child. They suit what must stay the same on every slide: a logo, a footer, a rule.
- **Starter layouts** (decision 0032) are fixed recipes in code: a title, a body, two or three
  columns. They suit nobody's own design.

The user wanted a third: make a slide once (a lecture title slide, a theorem slide with a boxed
statement and a figure placeholder, a two-panel comparison), and start new slides as copies of it.
A copy is not tied to its source, so editing either later leaves the other alone. This is how
PowerPoint's own layouts feel to most people, without its separate layout editor.

## Options

Where layouts live:

- **In the deck** (`deck.json` › `layouts`), as symbols are (decision 0023).
- **In the project** (beside `project.toml`), shared by every deck of a course.
- **In the theme**, shared by every deck that names it.

The project and the theme reach across decks, so a layout made for one talk turns up in unrelated
ones, and a deck sent alone loses its layouts. The deck is the smallest scope, needs no new file,
and travels inside the `.cdh`. The user chose it.

How a layout is stored:

- **A reference to a slide** in the deck. Cheap, but the layout changes whenever the slide is
  edited, and deleting the slide deletes the layout. It also duplicates what a master already does.
- **A copy of the slide** taken when the layout is saved. The user asked for exactly this ("as it
  was when the arrangement was constructed").

## Choice

- `deck.json` › `layouts` (optional): `{ id, name, parent?, hide?, restyle?, footer?, objects }`,
  the slide's own objects copied at save time, with its master, hidden and restyled inherited
  objects, and a `footer: false`. Ids inside a layout follow the deck's id rules and do not clash
  with slide objects (`allIds` includes them).
- `layout.save { slide, name, prompts? }` saves a slide. With `layout` it replaces that layout's
  contents and keeps its name and id, which is how the dialog's Replace works.
  `layout.rename` and `layout.delete` complete the set. Ids are `layout-<name>`.
- **Prompts.** With `prompts: true`, every text box with text is saved empty with a `placeholder`
  of its text on one line (up to 120 characters). On a new slide it shows that text in grey until
  something is typed, as the starter layouts do. Shapes, pictures and equations are kept as they
  are. Off by default: a copy is the plainer reading of "a slide like that one".
- `slide.add { layout }` takes a starter layout name or a deck layout id, and stamps copies of the
  layout's objects with fresh ids (connectors reattach to the copies, as in Duplicate). The new
  slide gets the layout's master if that slide still exists, with its hide and restyle lists. A
  `parent` given by the caller wins, and then the layout's hide and restyle lists, which name the
  old master's objects, are dropped.
- Deleting a slide that a layout uses as its master gives the layout copies of what it showed, as
  the slide's children get (decision 0012).
- **One gallery.** New Slide ▾ lists the starter layouts, then "This deck's layouts" with a small
  picture of each, then Save Slide as Layout. The dialog (also in the slide list's right-click menu)
  names the layout, sets the prompts option, and renames and deletes the deck's layouts.
- **Naming.** "Layouts", as in PowerPoint and Keynote. "Arrangement" was the working name in the
  discussion; the user's masters stay "parents" in the format and "Inherit" in the ribbon.

## Not done

- Live snapshots (equations, live figures) are not copied to stamped objects; they render on first
  view, as with Duplicate Slide.
- Layouts shared across a project or a theme. If wanted later, a deck could name a layouts file as it
  names a theme file, with the deck's own layouts kept first.
- No "Reset slide to layout", by the user's choice: it would duplicate making a new slide from the
  layout, and it destroys more. A slide does not remember the layout it came from.
