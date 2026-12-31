# 0002 — Inline math: TipTap atom node + MathJax 4 SVG (spike S2)

**Status:** accepted · 2026-12-24

## Context

Math must work inside Word-like text: typing math between dollar signs converts it, clicking it shows
the TeX source with a live preview, deck/paper macros apply, and it must be fast and line up with text.

## What we measured

Spike S2 (`spikes/InlineMath.tsx`, `spikes/mathjax.ts`, `spikes/SpikeS2.tsx`), driven with real typing:

| Check | Result |
|---|---|
| Typing `$\alpha+\beta$` and `$x$` | converted to math nodes |
| Typing `$5 and $10` | **stayed text** (pandoc rule: no space just inside the dollars) |
| Deck macros (`\R`, `\E`, `\argmin`) and preamble `\newcommand{\norm}`, `\DeclareMathOperator{\Tr}` | rendered, no errors |
| Undefined macro | flagged (`merror`), node outlined red |
| Baseline: math `x` ink bottom vs text baseline (32 px text) | **0.06 px** |
| Fraction bar vs math axis | 1.4 px (≈ 0.04 em) |
| MathJax ready (first render incl. preamble) | ~11 ms |
| Render time, 60 typical slide expressions | **median 1 ms, p95 3.9 ms, max 5 ms** |
| Popover: click node → source shown and focused → edit → preview updates → Enter applies | works |
| PDF | math as vector paths, 0 images, surrounding text selectable |

## Decision

- **MathJax 4** (`@mathjax/src` + `@mathjax/mathjax-newcm-font`), TeX input, **SVG output with
  `fontCache: 'local'`** (each equation self-contained, safe to copy/export).
- Font data that MathJax loads on demand (double-struck, calligraphic, script, …) is bundled through
  `import.meta.glob` and served via `mathjax.asyncLoad`. Use `doc.convertPromise`.
- **Add MathJax's stylesheet** (`svg.styleSheet(doc)`) to the document — without it errors render as
  a black box.
- Inline math is a TipTap **atom node** with a `latex` attribute; React node view renders cached SVG.
  Source editing happens in a **popover portalled to `<body>`** (keeps ProseMirror out of the textarea).
- Input rule: pandoc-style dollars (`/(?:^|[^\\$])\$([^\s$](?:[^$\n]*[^\s$\\])?)\$$/`).
- Preamble definitions run once through MathJax and persist for the document.

## Consequences / follow-ups

- Error display: MathJax's red-on-yellow message is large; product should show a compact error chip
  with the message in a tooltip.
- `$$…$$` display math and an Insert → Equation command still to build (M3).
- Full-LaTeX fallback per equation is M9.
