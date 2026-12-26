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
