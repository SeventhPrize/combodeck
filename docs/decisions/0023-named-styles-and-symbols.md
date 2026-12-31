# 0023 — Named styles and symbols (M18)

**Status:** accepted · 2026-12-25

## Context

Themes (decision 0011) name colours and fonts, so a palette change recolours a deck. But a "look"
made of several settings (a callout box: light fill, accent outline, rounded corners, bold accent
text) had to be copied object by object, and changing it meant finding every copy. Likewise a
reusable graphic (a lab logo block, a "key idea" card, a robot icon drawn from shapes) was pasted
around and drifted apart. Code listings used a fixed palette and block headings a fixed accent.

## Named styles

A theme gains `styles`: named sets of `fill`, `stroke`, `opacity`, `cornerRadius`, `padding` and
box-level `text` style. An object links to one by name with `namedStyle`. The model is
Illustrator's graphic styles, not CSS classes:

- **The settings are copied into the object** when it is linked (and whenever the style changes).
  The slide file always holds the real look, so any reader of the file, the CLI without the theme,
  and older versions see what the app shows. The link is the name next to them.
- **Editing the style in the theme restyles every linked object.** The app does this when it loads
  or reloads the theme (`deck.syncStyles`, folded into the previous undo step: it is not the user's
  edit); exports apply the theme's styles to the deck they print (`syncedDeck`), so a theme edited
  outside the app shows even before the app has rewritten the slide files.
- **A direct edit of a setting the style controls unlinks the object**, which keeps its look. This
  happens in a command derivation (`keepNamedStyles`): after any command, an object whose styled
  settings changed away from its style loses `namedStyle`. Settings the style leaves out (a style
  without a font size) can change freely, and run-level formatting inside the text (a bold word)
  never unlinks. Setting `namedStyle` (by `object.update` or `object.applyStyle`) applies the style.
- Each object takes what it has: a line takes the outline but no fill; only text boxes and shapes
  holding text take `text` and `padding`; groups are not styled.

Options considered: (a) styles resolved at render time over the object's own values (CSS-like).
Then the file no longer says what the slide looks like, every reader needs the theme, and "which
value wins" needs explicit-vs-default tracking that Zod defaults erase. (b) Styles as one-shot
presets with no link. Then a theme edit restyles nothing, which is the point of the feature.
Copy-plus-link gets both: honest files and live restyling.

Commands need the theme for this, so commands now receive an environment (`CommandEnv`) with the
deck's theme; the app's `DocumentSession.theme`, the CLI's `apply` and the local API supply it.
Without a theme, linking by name is stored and applied once a theme with that style is present.

**In the app:** the Format pane's Style section picks the named style (or None) and saves the
selected object's look as a new style (written to the theme file, or into the deck when the theme
lives there; a deck on the built-in theme gets its own theme). Design › Theme… lists and removes
styles. `combodeck check` reports links to styles the theme lacks and objects that differ from
their style.

## Code and block colours

Themes gain `code` (token colours: keyword, string, number, comment, function, type; the previous
GitHub-like palette by default) and `blocks` (heading and side-bar colour per block kind;
theorem-like kinds default to `accent1`, `none` uses the text colour). Listings set the colours as
CSS variables on the listing, so the highlighting CSS stays one static sheet.

## Symbols

A **symbol** is a list of objects kept once in `deck.json` › `symbols` (`{ id, name, objects }`).
A `symbol` object on a slide is an **instance**: a box (`x`, `y`, `width`, `height`, `rotation`)
that draws the symbol's objects scaled from the symbol's frame (the bounds of its objects) into the
box and rotated with it. Everything scales, text and outlines included, as with Illustrator
symbols: an instance is a picture of the symbol.

- **Instances update with the symbol.** `symbol.redefine` replaces the symbol's objects with the
  selection (Illustrator's "Redefine Symbol"); each instance keeps its box.
- **Instances may replace text.** `text` maps the id (in the symbol) of a text box or a shape with
  text to the instance's own rich text (`symbol.setText`). Everything else comes from the symbol.
- **Editing** goes through detaching: `symbol.detach` turns an instance into plain objects (a
  group when the symbol has several) that look the same, keeping the symbol's object ids where no
  slide object has them, so that redefining from them keeps other instances' replaced text.
- `symbol.create` makes a symbol from the selection and puts an instance in its place;
  `symbol.place` adds an instance; `symbol.rename`; `symbol.delete` refuses while instances use the
  symbol. A missing symbol draws a dashed placeholder naming it (never a blank box), and `check`
  reports it.

Options considered: (a) an instance as a group carrying materialised copies of the symbol's
objects. Group handling would come for free, but groups have no frame of their own, so mapping a
redefined symbol into a rotated or resized instance would need the transform reconstructed from
the copies; and the file would repeat the symbol in every instance. (b) Symbols in their own
`symbols/<id>.json` files like slides. Symbols are few and small; `deck.json` keeps the bundle
format unchanged. A symbol is a box object like any other, so moving, resizing, rotating,
snapping, alignment and hit testing needed no new code; only the renderer draws its content.

Symbols are drawn inside SVG (`<g transform>` with the symbol's objects as group-style content),
so HTML parts (text, math, tables) sit in `foreignObject`s and scale with the instance in the
editor, thumbnails, PDF and PNG.
