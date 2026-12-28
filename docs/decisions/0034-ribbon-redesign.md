# 0034 · Ribbon redesign

## Context

The Phase 3 review deck had the user walk through every tab. The notes asked for fewer, clearer
tabs: Insert was crowded, Shape Format appeared and disappeared, the Slide Show tab held three
buttons, the File tab duplicated a native File / Edit / View / Window menu bar, and clipboard and
undo sat on Home although they are needed everywhere.

## Options

1. Keep PowerPoint's tabs and only move buttons between them.
2. Merge File into a new Deck tab.
3. Drop the File tab: the file commands go under a Save ▾ menu in the header.

## Choice

Option 3, which the user chose to try first (they may revisit it after using it).

- **Header row** (always visible): AutoSave, Save ▾ (Save, Save As…, New Window, Open…, Show Deck
  Folder, the exports, the deck's folder shown at the top), Undo, Redo, Cut, Copy, Paste,
  Duplicate; on the right the command palette, the shortcuts card and **Present ▾** (from the
  current slide; ▾ for from the start and presenter view).
- **Home:** Slides (with the layout ▾), Font, Paragraph, **Style** (fill, outline color, outline
  weight in pt), Arrange (order and group stay as buttons; **Align ▾** folds the eight align and
  distribute buttons and "relative to" into one dropdown). The A▲/A▼ buttons are gone: the size box
  has its own arrows.
- **Insert:** content with a structure of its own or made elsewhere: tables, pictures, video,
  LaTeX, code, blocks, paper floats, values.
- **Draw:** what is made on the slide: text box, Equation (one button: inline while typing in text,
  a new box otherwise; ▾ for a display equation), shapes as an icon gallery (polygon sides and
  **star points** chosen beside them), freehand tools, Style again, Combine (Illustrator's
  pathfinder, as icons), Clip and Mask with one **Release** for either, Convert, Repeat, Symbols.
  Shape Format is retired: buttons that need a selection are greyed until there is one.
- **Deck** (was Design): Slide Size… (one dialog; it names the preset the deck matches and adds
  16:10, A4, US Letter and a 2.5 × 3.5 in playing card), Units, Theme…, masters, Macros…, the slide
  number, agenda and section fields, references and the citation style.
- **View:** unchanged. **Table** stays contextual.
- **No menu bar.** Electron's default menu duplicated the ribbon; Ctrl+Shift+I still opens the
  developer tools in development builds.
- **New opens a new window.** The main process holds one deck (its files, watchers and local
  API), so New starts a second copy of the app with an untitled deck rather than replacing this one.

Draw and Home must fit a 1280 px window without scrolling; group padding went from 8 to 6 px for
that.

## Second round (2026-12-26)

From the review's notes on the ribbon slides:

- **One dialog per export.** Save ▾ lists Export PDF…, Export Images…, Export Vector File… and
  Export Print Sheet…; each opens a dialog rather than a file chooser straight away.
  - *PDF:* every visible slide, this slide or this section; speaker notes under each slide; child
    slides (build steps) as separate pages or only their last step.
  - *Images:* this slide, every slide, the selection as one image, or each selected object as its own
    image; cropped to the objects or the whole slide; PNG or JPG (with a quality); a resolution.
    The selection is exported by rendering a temporary copy of the slide holding only those objects,
    cropped in the main process, so the image looks exactly as the slide does.
  - *Vector File* (was Cut File): states the size, always keeps fills in SVG, and the hairline box
    is off by default. It no longer talks about lasers: the export is useful for any vector tool.
  - *Print Sheet:* margins and gaps are set across and down apart (`margin` and `gap` accept
    `{x, y}`; the CLI takes `a,b`).
  - Escape and a click outside cancel every dialog.
- **Find and Replace** is a small panel at the top right, not a modal dialog, so the slide stays
  usable while it is open (as in Word and Excel). It searches the text of text boxes, shapes, table
  cells, blocks and speaker notes; "Look in" picks every slide, the section or the slide (as Excel's Within). The core
  command `text.replace` does the replacing, so the CLI and agents get it too. Equations, LaTeX
  and code are left out: a replacement there could break the source silently.
- **Keep spacing** in Align ▾ aligns the selection as one block against the slide, so a diagonal
  arrangement keeps its shape (`object.align` with `keepSpacing`). Aligning objects to each other
  with the spacing kept would leave them where they are, so the box turns Relative to into Slide.

## Third round (2026-12-26)

From the notes after the "end" slide of the review deck:

- **Header row.** One **Save/Export ▾** button (Save, Save As, New, Open, the folder, the four
  exports) with the AutoSave switch at the top of its menu; the status bar says "Saved (AutoSave)".
  Then Undo, Redo, Cut, Copy, Paste, Duplicate and a new **Format Painter** (click it, then click an
  object to give it the look; Escape cancels), with no separators. **Find ▾** (Find, Replace) sits
  at the right beside the command palette.
- **Visible labels drop "…".** Tooltips and the command palette keep the full title.
- **Home.** Slide buttons in a grid without the word "Slide"; New Slide works as in PowerPoint (the
  icon adds a slide like this one, the label opens the layouts, and New Master sits at the end of
  that menu). Child ▾ holds Detach from Parent. Strikethrough, subscript, superscript, alert and
  Clear Formatting move into **Effects ▾**; the font colour joins Fill and Outline in Style. The
  Paragraph group gains vertical alignment (top, middle, bottom) for text boxes, shapes and cells.
- **Insert** takes Equation, the Symbols group and a Header and Footer group (decision 0035).
- **Draw** is shapes and their style only: three rows of shape tools (the side and point counts in
  the grid), Style, Combine, Clip and Mask, Convert, Repeat. The Properties panel adds an
  **Arrowhead size** (`arrowSize`).
- **Deck** keeps the deck-wide settings: Slide Size, Units, Theme, Macros, References, Citation style.
- **Table** is always on the tab row, greyed until a table is selected, so the ribbon does not
  jump. Rows and Columns now include Merge and Split; Alignment has horizontal and vertical
  alignment (`valign` on cells); Style is the three checkboxes; Lines is the three menus.
  Drag a line under a row to set its height (`table.setRows`).
- **View** loses Show › Notes and gains Zoom (Fit, 100%, In, Out). The slide list, the Properties
  panel and the notes pane each close when dragged most of the way shut and leave a thin bar that
  opens them again with a click (the side panes remember this between sessions).
- **Print sheet.** Slides across and down (`columns`, `rows`), margins of 18 pt by default (nine
  2.5 × 3.5 in cards fit on landscape Letter), crop marks `edges`, `corners`, `full` or `none` with a
  colour, and bleed above the grid. Letter paper is the default for a deck in inches, and a wide
  slide starts in landscape.

Fixes found in the same notes:

- The slide was clipped with `overflow: hidden`, which can still be scrolled. A cell editor scrolled
  it to keep the caret in view when a table ran past the bottom of the slide, so the table slid
  away from its outline. It is now `overflow: clip`.
- A click in a cell's padding (the space above vertically centered text) now puts the caret at the
  nearest text.
- Ctrl+Z inside a text box undid only that box's typing. When the last change was something else
  (a ribbon command such as Detach from Parent), it now undoes that.

## Fourth round (2026-12-26)

From the "ribbon re-evaluate" notes of the review deck:

- **Header.** Save has its own icon before **Save/Export ▾**. The menu shows the deck's folder at
  the top, then AutoSave, Save, Save As, **Save a Portable Copy (.cdh)** (decision 0036), New, Open,
  the folder and the exports. Opening a deck while this window holds one opens it in a new window.
- **No "…" on any visible label or menu item** unless the text is really cut off.
- **Home › Slides.** **Inherit** is a big button like New Slide: the icon adds a slide that inherits
  from this one (a build step), Inherit ▾ holds that, Detach from Parent, Promote and Demote.
  Duplicate, Delete and Hide stack beside it. **Masters are gone as a word and a command**: a
  hidden slide can still be a parent, the panel's checkbox says "Hidden", and lists mark such
  slides "(hidden)".
- **Home › Font.** Clear Formatting is its own button again; the text colour is in Font as well as
  in Style.
- **Home › Paragraph** is two rows: lists, list level and **Spacing ▾**; then horizontal and
  vertical alignment. Spacing ▾ holds line spacing (with presets and arrows) and the indent and
  hanging of lists, the same fields as the Format panel's Text section.
- **Style** (Home and Draw) is three rows: Fill; Outline and its weight in pt; Text colour.
- **Insert.** Code and Block stack in two rows. The Table tab is gone: its groups follow Table and
  Live Table at the end of Insert, greyed until a table is selected, with shorter row and column
  labels and Lines ▾ holding the three line menus. Header and Footer moves to Deck as
  **Header & Footer**, with Agenda and Section Name; the Slide Number button is dropped (the dialog
  covers it).
- **Draw.** Pen, Freeform and Scribble join the second row; Polygon and Star with their counts sit
  on tinted pills in the third. Text to Outlines leaves the ribbon (vector export still uses it,
  and the command palette has it).
- **Dialogs.** Header and Footer puts Slide number first and drops the placeholders and the
  sentence about fonts; the checkboxes are shorter. Export PDF and Export Images lose their
  explanations; the image choices are "Every visible slide, each as one image", "Selected objects,
  as a single image", "Selected objects, each as one image", "Just the objects (cropped to edges)",
  "Whole slide", PNG and JPG.
- **Keys.** Escape clears in turn the tool, the text editing, the selection and the isolated group;
  one more Escape moves the focus to the slide list, where the arrow keys change slides. **A** picks
  the arrow tool.

## Fifth round (2026-12-26)

From the feedback deck. The tabs are regrouped by what they are for:

- **Home** is the slides and their words: Slides (New Slide ▾, Inherit ▾, Duplicate, Delete,
  Hide), Font, Paragraph, Design (Slide Size, Theme) and Header and Footer (with Agenda and Section
  Name).
- **Insert** is media and outside sources: Pictures, Math and Code (now with Macros), Symbols,
  Table (Table ▾, Live Table) and Citations. **References ▾** holds the citation style.
- **Draw** is everything Illustrator-like: Shapes, Style, **Arrange** (moved from Home), Combine,
  Clip and Mask, Convert, Repeat.
- **View** gains **Units** (they change how numbers are shown, not the slides).
- The **Deck** tab is gone. **Table** is back as a tab, but it shows only while a table is selected,
  with its name in the accent colour. A table that has just been made (inserted, pasted or
  duplicated) opens it, as in PowerPoint; clicking an existing table does not. Deselecting the
  table returns to the tab you were on.

Smaller changes:

- Inherit ▾'s first item is **Child Slide**.
- Paragraph is one grid, so both rows end flush; Spacing ▾ has an icon and spans three columns.
- Spacing ▾ (and the Format panel) set **space before and after paragraphs**, in pt, for the
  whole box like line spacing: `style.spaceBefore`, `style.spaceAfter` (see docs/format.md).
  PowerPoint sets them per paragraph; a box-wide value covers the common case with no new marks.
- Style shows the font size after the text colour.
- Export Vector File no longer says text becomes outlines (an SVG keeps the letters' fill, so it
  looks as on the slide). Export Print Sheet says only "Slides are printed side by side on each
  sheet. Crop marks show where to cut."; when nothing fits, "At current settings, the paper is too
  small to hold one slide."
- Find: "Search speaker notes", no hint while empty, and the first Escape closes it from anywhere.

Justified table cells followed: `justify` is a column (and cell) alignment, set by **Justify
Column** on the Table tab between Right and Decimal. Each wrapped line reaches both edges and the
last line stays left. No table export maps column alignment yet; a later Markdown or PowerPoint
export will need to (Markdown has no justify and will fall back to left).

### Sixth round

- Draw: polygon and star sit in plain buttons, not tinted pills. A hover lights the shape and its
  count together, which shows that they belong together.
- Draw's shapes are a five-column grid with three rows:
  - text, rectangle, ellipse, line, arrow;
  - connector, elbow, pen, freeform, scribble;
  - polygon with its count, star with its count, block arrow.
  Each count's ▾ is the small filled triangle used elsewhere, close to the number, so a shape and its
  count fill two columns.
- Insert: Table moves between Pictures and Math and Code.
- Spacing ▾: every field has the same up/down arrows and ▾ presets. Indent and Hanging gain presets
  (0, 9, 18, 27, 36, 54 pt in the current unit), and the suffixes share one width so the boxes line up.
- Ovals get yellow handles for rings, pie slices and thick arcs (decision 0037).

Ctrl+Tab and Ctrl+Shift+Tab step through the ribbon's tabs and wrap around, as in a browser
(`view.nextTab`, `view.previousTab`, keys that work everywhere). They step through only the tabs
shown, so Table is included only while a table is selected.

### Seventh round: a denser Draw tab

Draw has to fit at about 1250 px wide with no horizontal scrolling. The tab is now:

```
Shapes │ Style │ Arrange │ Combine │ Path │ Clip and Mask │ Transform │ Size
```

- **Style:** icons replace the words Fill, Outline and Text (a paint bucket, a scribbled line and an
  A). Recolor sits beside the fill, since it works on colors.
- **Arrange:** each row reads [all the way] [one step] Front, and the same for Back. An arrow
  running into a stop bar goes all the way, and the plain arrow goes one step. Group, Ungroup and Align ▾ follow.
- **Path** (new): Outline Stroke and Convert to Path. Both turn a shape into an editable path, and
  both usually come right before Combine.
- **Clip and Mask** stays its own group, so Release clearly undoes a clip or a mask. Its middle
  button now reads "Mask" (the tooltip still says Opacity Mask).
- **Transform** (was Repeat): Repeat, Again, a rotation field with an angle icon and preset angles,
  and Flip ▾ (Flip Horizontal, Flip Vertical; decision 0038).
- **Size** (new): X over Y and W over H, a smaller 9-point picker, and a chain on a bracket beside W
  and H for the aspect lock. The unit appears in each tooltip.
- The Format panel's Position and size uses the same layout, with the unit after each box. Below
  it is the rotation field, then the two flip toggles.
- Positions and sizes show 3 decimals. Ribbon groups have slightly less side padding.

### Eighth round

- Group names use "&" instead of "and" (Header & Footer, Math & Code, Clip & Mask,
  Rows & Columns). The names are shorter, and screen readers still say "and".
- Draw's new order is:

  ```
  Position & Size │ Transform │ Style │ Arrange │ Shapes │ Combine │ Clip & Mask │ Path
  ```

  "Size" is renamed **Position & Size**. Its boxes are 64 px wide, so 10.153 fits.
- Transform is now two rows: icons for Flip ▾, Repeat and Again above the rotation field. Flip ▾
  is the flip icon with a small caret, and it opens Flip Horizontal and Flip Vertical.
- The 9-point picker is a little larger: 9 px cells, up from 7 px.

### Ninth round: tab order

The tabs are now Home, Draw, Insert, View (Table still joins at the end while a table is
selected). Draw comes right after Home because it holds the controls used most after Home's:
position and size, style, arrange.

### Tenth round: File ▾

Save/Export ▾ is renamed **File ▾** and moves to the header's left end, before the Save icon. It
had grown to hold New, Open and Show in Folder as well as saving and the exports, so its old name no
longer described it, and the far-left File is where people look for these. It stays a menu, not a
File tab: every item is a one-off action that opens a dialog or acts at once, and a tab would cost
a click back to Home each time. A full-window File page would be worth it only once there is more
than one-off commands to show, such as recent decks with previews or the deck's details.
