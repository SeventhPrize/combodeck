# 0022 — Markdown structures and speaker notes (M17)

**Status:** accepted · 2026-12-25

## Context

Talk drafts, LLM answers and papers' supplementary notes arrive as Markdown with pipe tables, code
fences and callouts (`> [!theorem]`, Obsidian and GitHub style). Until M17 the Markdown dialect
(decision 0017) covered only text: those structures came out as lines of pipes and backticks.
M17 also adds speaker notes, which the presenter view of Phase 3 will show.

## Structures become objects

ComboDeck already has the right objects: tables (decision 0013), code listings and styled blocks
(decision 0014). So a structure becomes its own object rather than a new kind of rich-text node:

- a pipe table → a `table`: the first row is the header (the table style's header row), the
  delimiter row's colons align the columns, cells are Markdown (`$…$` math). `\|` is a literal bar;
  bars inside `$…$` and backticks do not split cells.
- a fence → a `code` listing in the fence's language (`plaintext` without one).
- a callout → a text box with `block`: `[!theorem] Title` gives a theorem titled "Title". Block
  kinds are accepted by name (and `thm`, `lem`, `def`, …); other callouts (`note`, `tip`,
  `warning`, …) become remarks headed by their own name.

Options considered: rich-text table, code-block and callout nodes inside text boxes. That would
need a second table implementation in the editor, the renderer and the exports, and the result
could not use the table and block features (live data, numbering, styles) that objects already
have. A slide is a canvas of objects, so splitting is the natural fit.

**Where Markdown makes objects:**

- `slide.addMarkdown` (scripts, agents, the SDK's `add_markdown`) stacks the objects down a
  column (by default the slide's body area). Heights of text are estimated (core has no layout);
  text boxes grow to fit, so a long paragraph may need its neighbours moved.
- Markdown pasted on a slide does the same at the paste point or in the body area.
- Markdown pasted into a text box being edited keeps its leading text in the box, at the caret; from
  the first structure on, everything is added below the box as objects, as wide as the box.

**Inside one text box** (an object's `content` string, a table cell), the Markdown still makes one
box: a fence becomes lines of monospace text, and a box whose whole Markdown is one callout becomes
that styled block (`object.add` of `> [!definition] Convex …`). A pipe table inside one box stays
text.

## Speaker notes

A slide's `notes` is a rich-text document (math, lists, emphasis), set with `slide.setNotes`
(Markdown or rich text; empty notes are removed). The app shows them in a pane under the slide, as
PowerPoint does, typed with the same editor as text boxes (Markdown shortcuts, `$…$` math). The pane
is not the ribbon's editor: its text is formatted with shortcuts, and each visit is one undo step.
View › Notes hides it.

Notes are printed by **Export › Notes** (`combodeck export --notes`): each page is the slide with its
notes below, on a page as wide as the slide and twice as tall, so it scales like the slide pages.
The agent outline carries a short plain-text excerpt. Showing notes while presenting belongs to the
presenter view (Phase 3).

`notes` uses the rich-text schema without its default, so slides without notes stay without the
field in their files.
