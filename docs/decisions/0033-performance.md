# 0033 — Performance on a 100-slide deck (M27)

## Context

Phase 3 asks that a long lecture deck stay as quick as a short one. `pnpm perf` (scripts/perf.mjs)
builds a 100-slide deck with the CLI (a master, sections, a title with math, a bullet list with
inline and display math, shapes on every slide, tables, code and build steps) and times the app
on it. `pnpm perf --slides 6` makes the short deck to compare with. Times end after two drawn
frames, so 33 ms is "the next frame" on a 60 Hz screen.

## What was slow, and the fixes

Profiling (Chrome's profiler and its layout and style counters through Playwright) found work that
grew with the deck, done on every change:

1. **Thumbnails kept every slide in the page.** 100 thumbnails meant about 36 000 elements (equations
   are SVG), and each slide change restyled them all. A thumbnail now draws its slide only while it
   is within one list-height of the visible part of the slide list (an `IntersectionObserver`);
   further away it is an empty box of the right size. Each thumbnail is also `contain: strict`
   (fixed size), so its layout stays inside it.
2. **Every parent lookup rebuilt a map of the deck.** `ancestors` (used to draw inherited objects,
   number equations and gather citations, once per slide) made a map of all slides on each call:
   quadratic in the deck. The map is now cached per deck state (`slidesById`), as is `mergeRowOf`'s
   walk.
3. **Deck-wide scans on every edit.** Citation keys are cached per text (rich-text documents do not
   change in place), the live-value placeholders per slide, and the citation style is not rebuilt
   while the set of cited keys stays the same, so the citation context keeps its identity and its
   readers do not render again. The thumbnail comparison's equation-number key is computed once
   per deck state rather than once per thumbnail.

The caches key on frozen objects only. Every deck state the session holds is frozen (Immer
freezes what it produces); a command's draft is not, and can still change, so it is never cached.

## Results (this development machine, built app)

| | 6 slides | 100 slides before | 100 slides after |
|---|---|---|---|
| Open the deck (launch to canvas) | 1060 ms | 1090 ms | 950 ms |
| All thumbnails in the list | 180 ms | 660 ms | 370 ms |
| Next slide (Alt+→) | 33 ms | 167 ms | 50 ms |
| Next slide in the slide show | 33 ms | 133 ms | 50 ms |
| Move an object | 33 ms | 33 ms | 33 ms |
| Drag, per pointer move | 18 ms | 34 ms | 27 ms |
| Type a character | 12 ms | 33 ms | 18 ms |
| JavaScript heap | 33 MB | 40 MB | 29 MB |

What remains is mostly drawing the new slide itself (its equations) and React comparing 100
thumbnails on each edit; both are within a frame or two.

## Not done

Rendering thumbnails as cached images, and a virtualised slide list that keeps only the visible
rows in the page, would cut the rest; neither is needed at 100 slides.
