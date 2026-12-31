# 0042 — Brand mark and palette

## Context

ComboDeck had no logo; the header showed the name in a teal accent (`#2b6f77`) over slightly blue
grays. The teal and gray pairing read as the default look of many current tools, and the blue tint
in the grays sat right around the slide, shifting how its colors look.

## Options

- Keep the teal accent and the tinted grays.
- Red and blue pencil (vermilion brand, blue accent): editorial, but red reads as an error in UI.
- Black slate and ochre: warm and rare, but an ochre selection hides on yellow or orange content.
- Green board and chalk: board green for the brand, a slightly brighter green for the accent,
  chalk yellow for highlights, on true-neutral grays.

## Choice

Green board and chalk, on a trial basis. The mark (a speaker, a screen and an audience; see
`brand/README.md`) is drawn in one color. The app's grays are true neutral (equal red, green and
blue) of the same lightness as before, so the chrome biases no slide color. A future dark mode uses
neutral charcoal, not board green, for the same reason. Brand colors stay out of the default deck
theme, so they never show up in a user's slides.

## Wordmark (added later)

The name is set in Source Sans 3 Semibold, the sans font the app already bundles under the SIL Open
Font License. It is safe and familiar (close to Calibri and Aptos), needs no new font or notice,
and matches the default slide text. A serif (Source Serif 4) was considered for an academic feel
and set aside.

## Chalkboard theme (added later)

Okabe–Ito stays the default slide palette. The brand reaches slides only by choice: Design › Theme
offers **Chalkboard** beside the built-in theme, and choosing it keeps a copy inside the deck.

- The board is slate charcoal (`#2a2d2f`), not the brand's board green, which was too heavy behind
  a whole slide. Text is chalk white (`#f2f2f2`).
- The first pastel chalk colours failed a colour-vision check (two became nearly the same with
  deuteranopia). The accents were then chosen by a search that keeps every pair apart with normal
  vision and simulated protanopia, deuteranopia and tritanopia (CIELAB distance at least 17, against
  16 for Okabe–Ito on white), with contrast of at least 6.5 against the board. A unit test
  (`packages/core/src/chalkboard.test.ts`) holds both.
- Accent1 is chalk yellow (theorems) and accent2 coral (alerts), in the places where the built-in
  theme keeps blue and vermilion.
