# Designing a clear academic slide

This guide is about making slides that work in a lecture hall or a conference room: what fits where
on the canvas, how big things need to be, how to use the theme instead of hard-coded styling, how to
pace an argument across build steps, and the habit that catches most mistakes, which is looking at
the rendered slide after every edit. The concrete numbers come from ComboDeck's starter layouts,
its built-in theme, and the rules `check` enforces.

Worked scripts for the layouts below are in `recipes`; object details (figures, tables, code) are
in `figures`; text and math syntax in `text` and `equations`.

## The canvas

- A 16:9 slide is **960 × 540 pt** (4:3 is 720 × 540). Units are points, origin at the top-left,
  y going down. `deck.json` › `slideSize` has the real size; read it rather than assuming, since
  posters (A0, A1, 48 × 36 in) and other sizes exist.
- Objects are drawn in list order, back to front. Objects inherited from a parent slide are drawn
  beneath the slide's own objects.

### Where things go (16:9)

The starter layouts encode a sensible grid, and you should usually start from one
(`slide.add` with `layout`) rather than placing boxes by hand. Their exact boxes are listed in the
`deck` guide. The working rules they follow:

- **Side margins of 48 pt** (5% of the width). Keep everything between x = 48 and x = 912.
- **Content starts around y = 127** under a full-width title and should end by **y ≈ 492**.
- **Keep the bottom 30 pt clear** if the deck has a footer: footer text is 11 pt, drawn 12 pt
  above the bottom edge and 24 pt in from the sides. A header, if set, sits 12 pt below the top
  edge at the right, above where the layouts' titles start. With author-year citations, the slide's
  reference list also runs along the bottom edge (and pushes the footer up), so leave more room on
  slides that cite.
- **`titleSidebar` breaks that rule.** Its shaded sidebar runs from y = 20 to 520 and sits right
  over the footer's slide number. On a deck with a footer, shorten it to end at 492:
  `object.setFrame` with `"id": "<slide>-sidebar", "height": 472`.
- The gap between columns is 29 pt (3% of the width).
- Layouts scale with the slide: on 4:3 the margin is 36 pt; on a taller slide sizes grow with
  `height / 540`.

Layout boxes get ids from the slide id and the box name: `<slide>-title`, `<slide>-text`,
`<slide>-text-2`, `<slide>-text-3`, `<slide>-sidebar`. Fill them with `object.update` and
`props: { "content": "<Markdown>" }`. The layout's text boxes have a fixed height with
`autofit: "shrink"`: too much text is drawn smaller so it fits. The picture from `get_slide` shows
that scale, as the audience will see it, so an overfull box comes out with small text rather than
text running off the slide. If a box's text looks visibly smaller than its neighbours, cut text or
split the slide; shrinking is a safety net, not a layout tool.

## Type sizes

What `check` enforces (`small-text`): any text under **12 pt** on a 540 pt tall slide, scaled by
√(height / 540) for bigger slides (about 30 pt on an A0 poster). Subscripts and superscripts are
exempt; headings are measured at their drawn size. Tables are checked by their style's font size,
references lists at 75% of the limit. `check` can't measure text, so for fitted text it uses the
`fontScale` stored in the file, which only the editor writes: a box shrunk hard in the picture can
pass `check`. The picture is the judge there.

12 pt is the floor for a warning, not a target. For a talk:

| What | Size |
|---|---|
| Slide title | 36 pt (the layouts' default; 28 pt in `titleSidebar`) |
| Opening slide | talk title 40–44 pt bold; subtitle 24–28 pt; authors, affiliation, date 20 pt (see `recipes`) |
| Body text, bullets | 20–24 pt; never below 18 for anything the audience must read |
| Side notes, sidebar | 16 pt is the minimum that still reads |
| Table text | 18–20 pt (the table default is 16; set `style.fontSize`) |
| Code | 18 pt or more (the listing default is 14) |
| A key equation on its own | 28–32 pt (a text box with `style.fontSize`) |
| Figure labels | 14–16 pt or more, measured on the slide (see `figures` for drawing at box size) |
| Footer, citation footer | small on purpose; leave them |

Markdown headings inside a text box scale from the box's size: `#` 1.6×, `##` 1.3×, `###` 1.1×. So
`###` in a 20 pt box gives 22 pt column headings, which usually look better than `#`.

Text boxes default to `autoHeight: true`: the box is drawn as tall as its text, but the stored
`height` is only rewritten by the editor, so it can be stale. Don't place what goes below from the
stored height; leave room and look at the picture. A box with `autoHeight: false` and no `autofit`
keeps its height, and `check` reports `overflow` when its estimated text height exceeds the box by
about 20%. The estimate is rough (it assumes an average glyph is half an em wide), so trust the
picture over the rule.

## Theme colours and fonts, not literals

Objects should name theme colours and font roles instead of hex codes and family names. Then the
whole deck follows if the user changes the theme, and contrast stays under control.

**Colours.** The built-in names and values are listed in the `deck` guide; the accents are the
Okabe–Ito palette, readable with colour vision deficiencies. How to use them:

- `text` for body text and lines; `muted` for secondary text and captions; `light` for box fills
  and sidebars.
- `accent1` for primary emphasis (theorem headings use it); `accent2` is the alert colour
  (`\alert{}`) unless the theme defines `alert`.
- **`accent4` and `accent6` are for fills and lines only.** On white their text measures about
  2.3:1, under the 3:1 that `check` asks for. `accent3` and `accent5` pass only just (about 3.4 and
  3.1); `accent1`, `accent2`, `text` and `muted` (about 4.5) are comfortable.

Decks may use another theme (Chalkboard is light on dark, and users have their own `theme.json`), so
read it rather than assuming: `combodeck theme <deck> --json` prints the merged theme, and `check`
tells you about contrast.

- A colour name the theme doesn't have draws **magenta**, and `check` warns. Don't invent names.
- `low-contrast` compares each text colour with the box's own fill, or else with the topmost filled
  shape or text box under the text's centre, or else the background. It can't judge text over a
  picture, a group or a LaTeX box; check those by eye.
- For emphasis inside text use `\alert{...}` or `[text]{color=accent1}` (Markdown) rather than a
  hex colour.

**Fonts** are three roles: `heading`, `body` and `mono` (built-in: Source Sans 3 for the first two,
Source Code Pro for mono). Use the role names in `fontFamily`. `check` reports `mixed-fonts` when a
slide uses more than two families, counting inherited objects and inline font spans but not code.
Setting `fontFamily` to a family name is almost always a mistake.

## One idea per slide

- **The title states the point.** "SGD matches Adam at a tenth of the compute" tells the audience
  what to look for; "Results" doesn't. A title too long for its box is drawn smaller to fit, which
  makes it look out of step with the other slides, so keep it to one line: roughly 45 characters at
  36 pt across the full width (about 35 in `titleSidebar`).
- **One main visual.** A slide with one large figure, or one equation, or one table, plus at most
  a few lines of text, reads better than two half-sized figures. If two plots must be compared,
  put them side by side at the same scale, or better, redraw them as one figure.
- **Few words.** Three to five bullets of one line each. Move everything you'd say aloud into the
  speaker notes (`slide.setNotes` with Markdown) instead of onto the slide.
- **Cite on the slide.** `\cite{key}` in text puts the reference on the slide; with the default
  citation style it appears in a small author-year footer, with no extra work.

## Build steps instead of crowding

When an argument has stages, reveal them over build steps rather than putting everything on one
slide. A build step is a **child slide**: `slide.add` with `parent` set to the slide it continues.
It shows everything the parent shows (locked, beneath its own objects) and adds its own. Build steps
share the parent's slide number, and a handout export keeps only the last step of each frame.

What a child can do to what it inherits:

- add objects (the next point, an annotation, the next panel of a figure);
- `slide.restyle` with `props: { "opacity": 0.35 }` to dim what was already said, or
  `{ "alert": true }` to colour it;
- `slide.hideInherited` to remove an inherited object (e.g. replace a figure with its next
  version);
- inside text, `\alert<2>{term}` lights the term up from build step 2 of the frame on, with no
  restyle needed.

Chain steps by making each child the parent of the next (`claim` → `claim-2` → `claim-3`). Don't
fake builds by duplicating slides: copies drift apart when someone edits one. See `recipes` for a
complete two-step build.

## Equations and figures that read from the back

- **Equations.** Display math takes the text box's size, so a 20 pt box gives 20 pt math, which is
  fine in a body of text. A central result deserves its own box at 28–32 pt, centred, with space
  around it. Number an equation (`\label{...}`) only if something refers to it (`\eqref{...}`);
  `check` reports references to labels that don't exist (`equation-ref`). Two display equations on a
  slide is usually the limit.
- **Figures.** The main figure of a slide should take at least half the slide's width, more often
  most of the area under the title (around 864 × 360). Draw it at its box's size so its labels come
  out at real point sizes; that is the single biggest readability win. Prefer direct labels on
  lines over a legend. Details in `figures`.
- **Tables.** Five or six rows at most; `booktabs` borders; numbers right- or decimal-aligned with
  the same number of decimals; bold the best result rather than colouring cells.
- **Code.** Show the five to ten lines that matter, at 18 pt or more, with `lineNumbers` only if
  you'll refer to lines.

## Look at every slide you change

`check` catches measurable problems; it can't tell you a slide is ugly, unbalanced or confusing.
After every `apply_commands` that changes a slide:

1. **`get_slide`** with the slide id. It returns the slide's JSON and a PNG rendered as the slide
   show and the PDF export draw it, fitted text included. Its default is 96 dpi: 1280 × 720 px for
   16:9, so one pixel is 0.75 pt. With the deck open in the app you can pass `region` (object ids,
   comma-separated, or a comment id) to get a sharp crop of one area, or `outline` to draw a dashed
   box around it on the picture. The CLI equivalent is
   `combodeck render <deck> --png -o <dir> --slides <id>`, which writes `<dir>/<id>.png` at 192 dpi
   by default (2560 × 1440 px; one pixel is 0.375 pt); add `--dpi 96` for the smaller picture.
2. **Look at it critically.** Is the text big enough, and did any box come out shrunk? Does
   anything overlap or touch an edge? Is the figure legible, or letterboxed in a box of the wrong
   shape? Is there one obvious place for the eye to go first? Is the empty space deliberate?
3. **`check`** (or `combodeck check <deck> --json`). Fix every finding on slides you touched.
4. Fix, and repeat from step 1.

If `get_slide` returns "(no picture: ...)" (rendering without the app needs it built and a display),
say so to the user instead of assuming the slide looks right.

What `check` reports, so you know what you're fixing:

| Rule | Triggered by |
|---|---|
| `off-slide` | a top-level object past the slide's edge (1 pt of slack) or entirely off it |
| `small-text` | text below 12 pt × √(height / 540) |
| `mixed-fonts` | more than two font families on one slide |
| `low-contrast` | text under 3:1 against what's behind it |
| `overflow` | text likely taller than its fixed-height box (boxes with `autofit` are skipped: they shrink instead, which only the picture shows) |
| `equation-ref` | `\eqref`/`\ref` to a label no shown equation has, or a label used twice |
| `named-style` | an object linked to a theme style that's missing, or that drifted from it |
| `symbol` | an instance of a symbol the deck doesn't have |
| `merge-field` | a data-merge placeholder the data has no column for |
| `live-value` | a live value not read yet, or an unknown format |

In files mode `check` also returns bundle errors (invalid JSON or schema) and warnings such as live
sources not found, citations with no bibliography entry, or a theme file that's missing.
