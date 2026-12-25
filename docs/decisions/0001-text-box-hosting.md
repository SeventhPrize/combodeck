# 0001 — Text boxes are HTML overlays on the SVG slide (spike S1)

**Status:** accepted · 2026-12-24

## Context

Text boxes use TipTap (ProseMirror) for Word-like editing. The slide itself is SVG. A text box can
live either as an absolutely positioned HTML element layered over the SVG ("overlay"), or inside the
SVG via `<foreignObject>`. It must edit correctly at any zoom and rotation and export to PDF as real,
selectable vector text.

## What we measured

Spike S1 (`packages/app/src/renderer/src/spikes/SpikeS1.tsx`, runner `src/main/spikes.ts`): a rotated,
zoomed TipTap box; 10–24 characters per configuration; **real OS-level clicks** (`sendInputEvent`) at a
point just inside each glyph's left half, then checked that the DOM caret landed exactly before it.

| Host | 37% / 0° | 37% / 30° | 100% / 0° | 100% / 30° | 300% / 0° | 300% / 30° |
|---|---|---|---|---|---|---|
| Overlay | 24/24 | 24/24 | 24/24 | 24/24 | 10/10 | 12/12 |
| foreignObject | 24/24 | **23/24** | 24/24 | 24/24 | 10/10 | 12/12 |

The single foreignObject miss was a browser hit-test error (`caretPositionFromPoint` agreed with the
wrong click), so it is not a harness artifact.

PDF (`printToPDF`, CSS `@page` sized in pt), both hosts: page exactly 960 × 540 pt, all text extractable,
rotation preserved (−30° in PDF space), **0 raster images**.

## Decision

- **Overlay.** Each text box is an HTML element in a layer above the slide's SVG, positioned and sized
  in **CSS `pt`** (so document points map 1:1), rotated with a CSS transform about its center.
- **Zoom = one CSS `transform: scale(z)` on the slide container** holding both the SVG and the text
  layer. Never scale font sizes.
- Fonts are specified in pt (24 pt in a text box is 24 pt in the PDF).

## Consequences

- Z-order between text boxes and SVG shapes needs care: a shape cannot sit above a text box if all text
  lives in one layer. Plan: render each object as its own absolutely positioned element in z-order
  (SVG shapes get their own `<svg>` each), so text and shapes interleave freely.
  *Update (M2, decision 0006):* each shape's `<svg>` is slide-sized at the origin, because CSS
  `left`/`top` positions are snapped to whole pixels in print; text boxes will use `translate()`.
- ProseMirror scrolls the selection into view after clicks; the canvas must own scrolling.
- SVG/DXF export (laser cutting, P2) needs text → outlines separately; not affected by this choice.
