# 0040 · Theme colors from merge data

**Context.** The data merge (decision 0024) fills `{{column}}` placeholders in text and in picture
file names, so each row can have its own words and its own picture. The main use is custom trading
cards, where each card also has its own colors (a faction's frame, banner and background). Colors
could not come from the data: color fields must be `#rrggbb` codes or theme color names.

## Options

1. **Placeholders in color fields** (`"fill": "{{color}}"`). The quickest change and the riskiest:
   the schema would have to accept something that is not yet a color, and everything that reads a
   color (drawing, panels, pickers, the contrast check) would have to cope with it.
2. **Links from properties to columns** (`"bind": { "fill": "frame" }` on an object). General: it
   would also cover opacity, size and visibility. But it needs a linking control in the panel for
   every property, and that is a large feature for something that is not the app's main purpose.
3. **Per-slide theme colors (chosen).** A column named `theme:<color>` sets that theme color on
   each merged slide. The template is drawn with theme colors, as a card frame is designed anyway,
   and one column recolors everything that uses a color by name: fills, outlines, gradient stops,
   text and the background.

## Choice

Option 3. In core, `rowThemeColors(row, theme)` reads a row's `theme:` cells; `slideTheme(theme,
deck, slide)` is the deck theme with them applied, using the nearest `mergeRow` up the parent chain,
so build steps of a card keep its colors. It returns the same object when the row sets nothing.
`SlideContent` draws the slide in that theme. Every view draws slides through it (editor,
thumbnails, the slide show, PDF and PNG export, the CLI), so all of them follow. Code outside it that
uses the theme for a slide does the same: the print sheet's bleed and cut files.

A cell holds `#rrggbb` (or `#rrggbbaa`) or another theme color's name, read from the deck's theme.
An empty cell keeps the theme's color. Only colors the theme has can be set, so a misspelt column
changes nothing; `check` reports it once (`merge-field`, on the first merged slide) and
reports each cell that is not a color. To use a color of your own, such as `frame`, add it to the
theme.

The panels still show the deck theme's colors: a merged slide's objects are inherited and locked,
so the panels rarely show them. Faction tables (Fire → red) stay in the spreadsheet, as a formula
in the `theme:` column; ComboDeck has no lookup tables of its own.
