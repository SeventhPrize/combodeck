# ComboDeck mark

The mark shows a speaker (the short bar) facing a screen (the heavy arc on the right), with the
audience around them (the thin arc on the left). It is drawn in one color.

| File | Use |
|---|---|
| `combodeck-mark.svg` | The mark, black, at 32 px and up |
| `combodeck-mark-white.svg` | The same mark in white, for dark backgrounds |
| `combodeck-mark-small.svg` | A heavier thin arc and bar for 32 px and below (favicons, tab and tray icons) |
| `combodeck-mark-green.svg` | The mark in board green, the brand color |
| `combodeck-icon.svg` | The app icon: the mark in chalk white on a board-green tile |
| `combodeck-icon-small.svg` | The app icon for 32 px and below |
| `combodeck-file.svg` | The deck-file (.cdh) icon: three white slides, each 6 up and 6 right of the one in front, with the mark on the front slide |
| `combodeck-file-small.svg` | The same at 32 px, with heavier edges |
| `combodeck-file-tiny.svg` | Two slides with heavy edges, for 16 and 24 px |

## App icon files

`packages/app/resources/icon.ico` (16 to 256 px), `icon.png` (512 px) and `file.ico` (16 to 256 px)
are built from the icon and file SVGs by `pnpm --filter @combodeck/app icons`. Run it again after changing an icon SVG. At 16 and 24 px the
mark fills more of the tile, so its thin arc stays at least one pixel wide. The Windows launcher
(`scripts/windows/install-launcher.ps1`) uses `icon.ico` for its shortcuts and `file.ico` for .cdh files, and the
app window uses it for the title bar and taskbar.

Apps get a solid tile and documents get white paper, so a deck file never looks like the app.

## Construction

All three files use a 200-unit box centered on the origin, with the outer edge at radius 100, and
round caps throughout.

| Part | Centerline radius | Stroke | Extent |
|---|---|---|---|
| Thin arc | 95 (small: 91.5) | 10 (small: 17) | 75° to 285°, through the left side |
| Heavy arc | 86.5 | 27 | −48° to 48° |
| Bar | x = 44 | 14 (small: 16) | y from −15 to 15 |

The outer edges of both arcs lie on the same circle. The bar is centered vertically.

## Use

- Keep clear space of at least a quarter of the mark's width on every side.
- Use the mark in one color only: black, white, or the brand ink. Don't add gradients, outlines or shadows.
- Don't rotate the mark. With the heavy arc on top it reads as hair; with it on the bottom it reads as a smile.

## Wordmark

"ComboDeck" is set in **Source Sans 3 Semibold** (SIL Open Font License 1.1), the sans font the app
already bundles for slides. It is plain and readable, close in feel to Calibri and Aptos, and free
to ship. Write it as one word with two capitals. Beside the mark, the word's cap height is about
half the mark's height.

## Palette (trial)

The brand is a green board with chalk. The app chrome is true neutral gray (equal red, green and
blue), so nothing around the slide shifts how its colors look.

| Role | Color | Where |
|---|---|---|
| Board green | `#2d4a3e` | The mark, the icon tile, the header |
| Accent | `#2e6b4c` | Active tab, selection, focus, sliders and checkboxes |
| Accent tint | `#daebe2` | Selected rows and pressed buttons |
| Chalk white | `#f2f2f2` | The mark on the icon tile |
| Chalk yellow | `#f1d36b` | Highlights only, as a fill (too light for text or lines) |
| Neutral grays | `#232323` text, `#6f6f6f` muted, `#d5d5d5` borders, `#e7e7e7` canvas, `#f7f7f7` panels | App chrome |

Green usually means success in software, so success messages carry an icon or words, not color alone.
