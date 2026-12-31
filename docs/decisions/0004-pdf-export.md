# 0004 — PDF export through Chromium `printToPDF`, page box fixed afterwards (spike S4)

**Status:** accepted · 2026-12-24

## Context

PDF is the main sharing format (and later the basis for print/poster output). Pages must be exactly the
slide size, geometry exact, text selectable, fonts embedded, math vector, images kept as images.

## What we measured

Spike S4 (`spikes/SpikeS4.tsx`, checker `scripts/spike-s4-check.mjs`): a 3-page document (shapes and
text; display math; a PNG), each page one slide, sized with CSS `@page { size: Wpt Hpt }`.
Checker tracks the PDF transform stack to measure shapes in page coordinates.

| Check | 16:9 (960 × 540 pt) | A0 portrait (841 × 1189 mm) |
|---|---|---|
| Pages | 3 | 3 |
| Page size | **exact** | 840.994 × 1188.889 mm (**−0.11 mm** height) |
| 25.4 × 10 mm rect position/size error | 0.0000 mm | ≤ 0.0007 mm |
| 0.1 mm stroke width error | 0.0000 mm | 0.0000 mm |
| Text selectable, font embedded | yes, yes | yes, yes |
| Math | vector paths, 0 images | same |
| PNG | 1 image | same |
| Export time | ~50 ms | ~40 ms |

Passing the size explicitly (`printToPDF({ pageSize: { width, height } })` in inches) was worse for A0
(+0.23 mm). Chromium rounds unusual page sizes internally.

## Decision

- Export = render every slide (children flattened) as a page in a hidden window, CSS `@page` in pt,
  `printToPDF({ preferCSSPageSize: true, margins: 0 })`.
- **Post-process the PDF page box** with pdf-lib to the exact slide size, anchored at the top edge, so
  odd sizes (posters) are exact. Standard slide sizes are already exact.
- Geometry and stroke widths need no correction (exact to 0.001 mm), so PDF is fine for precise
  drawings; laser-cut SVG/DXF export (P2) is still a separate path.
