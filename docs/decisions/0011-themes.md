# 0011 — Themes: a shared palette and fonts (M6.5)

**Status:** accepted · 2026-12-25

## Context

First use asked for a deck palette: default colours for fills, outlines and text, chosen from a
colour grid. The user also wants the palette to be *code-configurable and shared*: one file that
every deck of a project and every figure script can read, so experiment figures use the same
colours and fonts as the slides.

## Options

1. **Palette inside `deck.json`.** Simple, but each deck has its own copy, and figure scripts would
   have to read a deck to get colours.
2. **A separate theme file the deck names** (`"theme": "../theme.json"`), shared by any number of
   decks and readable by any script.
3. **Both**: an inline theme with an optional file override. Two places to look for one answer.

How objects refer to theme colours:

- (a) Copy the hex value when picking (PowerPoint's behaviour for most uses): a theme change does
  not reach existing objects.
- (b) Store the **name** (`"fill": "accent1"`), resolved when drawing: a theme change recolours
  every use.

## Choice

**Option 2 with (b).**

- `deck.json` may carry `"theme": "<path>"`, relative to the deck folder (or absolute). Typical:
  `../theme.json` beside the deck folders of a project.
- The theme file (`schema/theme.schema.json`) has `name`, `colors` (name → `#rrggbb`), `fonts`
  (`body`, `heading`, `mono`) and `defaults` for new shapes, lines and text. Every part is
  optional and merges over the built-in theme, so `{ "colors": { "accent1": "#123456" } }` is a
  complete theme file.
- Colours anywhere in a slide (fills, outlines, text and text runs) are `#rrggbb` **or** a theme
  name. Font families may be a role (`body`, `heading`, `mono`) or a family name. A name the
  theme does not define draws in magenta (`#ff00ff`) and `combodeck check` warns, so a typo shows.
- The built-in accents are the Okabe–Ito palette, which stays distinguishable with colour-vision
  deficiencies and suits plots as well as slides.
- **Live, with a last good copy** (rule 6). The app follows the theme file like a live picture;
  the bundle keeps a copy at `snapshots/theme.json`, used when the file is missing or invalid (the
  status bar badges it). The CLI does the same.
- **Figures:** `combodeck theme <deck|theme.json> --mplstyle out.mplstyle` writes a matplotlib
  style (accent colour cycle, body font, text/axes/background colours). Scripts that prefer the
  raw values read `theme.json` directly (`combodeck theme --json` prints the merged theme).
- In the app: Design › Theme… edits the file (or creates one from the built-in theme and links
  it), links an existing file, unlinks, and exports the `.mplstyle`. The colour picker offers the
  theme colours (stored by name), a standard grid, the deck's own colours and the system picker.
- Rendering resolves names through a React `ThemeContext`; slides also set `--cd-color-<name>` and
  `--cd-font-<role>` CSS variables, which the text editor uses for run colours and fonts.

## Consequences

- Changing `theme.json` recolours every deck that uses it, including decks closed at the time
  (they resolve on open). Objects that should not follow the theme use hex values.
- Copying objects between decks with different themes keeps the names, so they take the target
  deck's colours. That is usually what is wanted; hex values travel unchanged.
- A deck moved without its theme file still renders from the bundle copy.
- Gradients (P2) and theme-level slide backgrounds/masters (M7) will extend the same file.
