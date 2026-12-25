# 0021 — Beamer and TeX (M16)

**Status:** accepted · 2026-12-25

## Context

M16 (PLAN) brings the parts of beamer and LaTeX that academics miss most in slide editors:
restyling something on a build step (`\alert<2>`, dimming what was said), numbered equations
referenced across slides, sections with an agenda and a section footer, and citation styles with
page numbers.

## Build steps that restyle what they inherit

Build steps are child slides (decision 0012): a child draws its parent's objects, locked, and may
`hide` some. M16 adds `restyle` to a slide: object properties by inherited object id, merged over
what the parent shows, for this slide and the slides that inherit from it.

```json
{ "id": "intro-2", "parent": "intro", "restyle": { "aside": { "opacity": 0.3 }, "claim": { "alert": true } } }
```

- Any object property can be restyled; the merge is checked against the schema and a change that
  does not fit is ignored when drawing (and refused by the `slide.restyle` command). `id` and `type`
  cannot change.
- Options considered: a fixed set of looks (dim, alert) stored as names; per-step copies of the
  object. Copies break the link to the parent (an edit to the parent would not reach the step), and
  fixed names cannot express "this box turns green". Partial properties cover both and stay
  readable in the file. The app offers the common cases (same look, dimmed, alerted) in the slide
  panel's list of inherited objects; anything else is set through the command or the file.
- **`alert`** is a new property of every object: its text is drawn in the theme's `alert` colour,
  else `accent2` (vermilion in the default palette, close to beamer's red). Explicitly coloured runs
  keep their colour.
- **The `alert` mark** alerts a term inside text. With `from: n` it takes effect from build step n
  of the frame on (step 1 is the frame's first slide; each visible child adds one). So the term is
  written once, on the first step, and lights up on step n, as `\alert<n>{term}` does. Markdown:
  `\alert{term}`, `\alert<2>{term}` (also `<2->`), `[term]{.alert}`, `[term]{alert=2}`. The ribbon's
  Alert button toggles the mark; the panel's "Alert on" chooses the step. The editor shows alerted
  text in the alert colour, with a dotted underline when it waits for a later step.
- Detaching a slide (`slide.setParent` to null or another parent) drops its `restyle`, like `hide`;
  with `flatten` the restyled look is what gets copied in.

## Numbered equations and references

An equation is numbered when it has `\label{key}`, as in LaTeX's `equation`; one without a label is
not (`equation*`). This keeps the unlabelled majority of slide equations clean without a per-equation
setting. `\tag{…}` sets the number itself. Numbers run through the shown slides in deck order; an
equation a build step inherits is the same equation and keeps its number.

- Rows of `align`, `alignat`, `gather`, `flalign` and `eqnarray` are numbered one by one; an
  equation with `aligned` (or `gathered`, `split`) inside is one equation with one number.
- Drawing: MathJax runs with no automatic numbering; ComboDeck rewrites each labelled row's
  `\label{key}` to `\tag{n}`, removes labels from inline math, and replaces `\eqref{key}` and
  `\ref{key}` inside equations with `\text{(n)}` / `\text{n}`. The same rewrite feeds the PDF
  prerender and full-LaTeX equations, so every output agrees. An unknown label shows `??`.
- In text, `\eqref{key}` and `\ref{key}` become `ref` nodes (typed, pasted or in Markdown) that show
  "(n)" or "n". `combodeck check` reports references to labels no shown equation has, and labels
  used twice (the first use wins).

## Sections and agendas

A slide may carry `section: "Title"`: it starts a section, and it and the slides after it, up to the
next section, belong to it (beamer's `\section`). A hidden slide starts no section.

- The `section` field kind shows the slide's section title (empty before the first section), for
  footers on a master. Insert › Section Name adds one.
- The `agenda` block lists the sections, numbered; on a slide inside a section the others are
  dimmed, like `\tableofcontents[currentsection]`. It is a rich-text block, so it takes the box's
  style and can sit with other text. Insert › Agenda adds a box with one; Markdown: a line
  `{agenda}`.
- The slide list shows each section's title above the slide that starts it; the slide panel's
  "Starts section" field sets it (`slide.setSection`).
- Alternatives considered: an `agenda` object type (like `references`), and sections as a separate
  list in `deck.json`. A block in text needs no new object kind or panel, and a title on the slide
  that starts the section moves with the slide when slides are reordered.

## Citation styles (CSL)

`cite_style` in `project.toml` may now name a CSL style: `apa`, `vancouver` and `harvard1` are
bundled (from `@citation-js/plugin-csl`), or give a path to a `.csl` file (relative to the toml).
`citeproc-js` formats labels and the reference lists; BibTeX entries are converted to CSL-JSON in
core (`bibToCsl`). The built-in `author-year-footer` and `numeric` styles stay the default. A
numeric CSL style (Vancouver) lists references in a `references` object rather than a footer.

Citations take natbib's notes: `\cite[p. 3]{key}` (a locator) and `\cite[see][ch. 2]{key}` (a
prefix, then the locator). Locators starting with a known abbreviation (p., pp., ch., sec., fig.,
…) or a digit become CSL locators with that label; other text is appended as a suffix. Notes are
stored on the `cite` node (`locator`, `prefix`) and round-trip through plain text.
