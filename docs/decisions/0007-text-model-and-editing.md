# 0007 — Text boxes: rich-text JSON, in-place TipTap editing, bundled fonts (M3)

**Status:** accepted · 2026-12-24

## Context

M3 adds text boxes with PowerPoint-style character and paragraph formatting, bullets and numbering,
Markdown input rules, inline and display math (MathJax, decision 0002) and deck-level TeX macros.
The done-check: a slide of bulleted text with inline math, built from the ribbon, looks right in PDF
(text stays text, math is vector paths, fonts embedded). The deck format must stay readable and
editable by people and LLMs (the file is the API).

## Decision

- **Content is ProseMirror/TipTap JSON** (`content: { type: 'doc', content: [...] }`), validated
  loosely by Zod (node and mark shapes, not the full ProseMirror schema). It maps one-to-one onto
  the editor, so nothing is lost or re-parsed on open. Box-level defaults live in `style`
  (font, size, colour, bold, italic, align, line spacing); marks in the content override them per
  run. `text.setStyle` sets the box style and strips matching run formatting, like PowerPoint's
  "format the whole box". Editor output is tidied (`compactDoc`: no null attributes, merged runs) so
  files hold only what was set. Markdown is an input method (rules like `- `, `**bold**`, `$x$`,
  `$$…$$`), not the storage format; a Markdown import/export comes with the CLI hook (M6).
- **One renderer, two modes.** `@combodeck/render` draws text statically (canvas, thumbnails, PDF,
  CLI) with the same element structure TipTap produces, so a box does not jump when editing starts.
  The editor (TipTap) is mounted only in the box being edited and is uncontrolled: each change is an
  `object.update` with a per-session coalesce key, so one editing session is one undo step. Inside
  the editor TipTap's own undo works per keystroke.
- **Math is injected.** The renderer takes an equation component from a React context; the app
  supplies MathJax (cached, re-rendered when macros change). The PDF window renders every equation
  before the slides mount, so print never shows a half-rendered page. Macros are a deck setting
  (`macros`, MathJax's `{ name: body | [body, nargs] }`), edited as `\name[n] = body` lines.
- **Auto height is measured, then stored.** An auto-height box takes the height of its text in
  CSS; the app writes the measured height back (folded into the change that caused it, with no undo
  step of its own, and only when it differs by more than 0.5 pt so tiny cross-machine font
  differences do not rewrite files). The stored height is what handles, alignment and the file use.
- **Placement** is `transform: translate(x pt, y pt) rotate()` (decision 0006): never snapped.
- **Editing flow.** Text Box tool: click for a 4-inch box, drag for a width; typing starts at once,
  and a new box left empty is removed. On an existing box: click to select, click again (or
  double-click, Enter, F2) to edit with the caret at the pointer; Escape leaves. Ribbon buttons
  keep the editor's focus and selection; with a box selected but not edited they format the whole
  box.
- **Fonts are bundled** (`@fontsource`: Source Sans 3 for body, Source Serif 4, Source Code Pro),
  so slides look the same on every machine and Chromium embeds them in the PDF. System fonts can be
  added later; a deck naming a missing font falls back to Source Sans 3.

## Consequences

- The JSON is verbose for hand editing compared with Markdown; LLM hooks should offer a Markdown
  view (`plainText` exists; a proper Markdown round trip is M6 work).
- Unknown node types render as plain spans rather than failing, so newer files degrade gracefully.
