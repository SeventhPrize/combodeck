# Text

Text lives in text boxes, in shapes (rectangles, ovals, preset shapes, closed paths), in table
cells, and in speaker notes. All of it is the same rich text, and everywhere a command accepts it
you can pass a Markdown string instead of the JSON. This guide gives the exact Markdown, the style
fields, fitting, citations, fields, live values, and find and replace. Math is covered in
`equations`.

## Where Markdown is accepted

| Where | How |
|---|---|
| New text box | `object.add` with `"type": "text", "content": "…"` |
| New shape with a label | `object.add` with `"text": "…"`, or `"text": { "content": "…", "style": {…} }` |
| Existing text box | `object.update` with `props: { "content": "…" }` |
| Existing shape | `object.update` with `props: { "text": "…" }` (keeps the shape's text style) |
| Table cell | `table.setCell` (`slide`, `id`, `row`, `col`, `content`), or strings in `data` when adding a table |
| Inherited placeholder | `slide.fillPlaceholder` with `content` |
| Speaker notes | `slide.setNotes` with `notes` |
| Symbol instance text | `symbol.setText` |
| A whole block of Markdown | `slide.addMarkdown` (see below): also makes tables, code listings and theorem blocks |

The string is converted once, when the command runs. What is stored, and what `get_slide` returns,
is ProseMirror JSON (described at the end). Markdown is not stored.

The examples in this guide are single steps. Wrap them in `[ … ]` to make a script.

## The Markdown dialect

It is a slide-sized dialect, not CommonMark. The differences matter:

**Lines and blocks**

- **Every line is its own paragraph.** There is no soft wrapping and no need for blank lines
  between paragraphs; a blank line is an empty paragraph (a visible gap). The box wraps long lines.
- `#`, `##`, `###` at the start of a line make headings, drawn bold at 1.6×, 1.3× and 1.1× the box's
  font size. In a 20 pt box, `# Title` is 32 pt.
- `-`, `*` or `+` then a space: a bullet. `1.` or `1)` then a space: a numbered item; the first
  number sets where the list starts. Indent two spaces (or a tab) per level to nest. Nested bullets
  draw as en dashes.
- A line that is exactly `$$…$$`, or `$$` lines around a block, is display math. It ends any list,
  so display math cannot sit inside a list item.
- A line `{agenda}` is an agenda: the deck's sections, with the current one stressed.
- A code fence (```` ``` ```` lines) inside a text box becomes monospace lines. (On a slide, via
  `slide.addMarkdown`, it becomes a code listing instead.)
- A text box whose whole Markdown is one callout becomes a styled block (see Styled blocks).
- A line ending in `{align=center}` (or `left`, `right`, `justify`) aligns that paragraph. It must be
  the last thing on the line. Braces at the end of a line with anything other than a valid `align`
  stay in the text literally.

**Inline**

| Markdown | Result |
|---|---|
| `**bold**` or `__bold__` | bold |
| `*italic*` or `_italic_` | italic (`_` inside a word, as in `snake_case`, stays literal) |
| `~~strike~~` | strikethrough |
| `` `code` `` | monospace |
| `^sup^`, `~sub~` | superscript, subscript (only if there is no space between the marks) |
| `$…$` | inline math (rules below) |
| `[text](url)` | the text only; links are not kept |
| `[text]{color=accent1 size=28 font=mono}` | a styled span; any subset of `color`, `size` (pt, `28` or `28pt`), `font` (a role `body`/`heading`/`mono` or a family; quote names with spaces: `font="Source Serif 4"`). Math inside a span keeps the box's colour |
| `\alert{text}` or `[text]{.alert}` | text in the theme's alert colour |
| `\alert<2>{text}` or `[text]{alert=2}` | alerted from build step 2 of the frame on |
| `\cite{key}`, `\citep{…}`, `\citet{…}` | a citation (see Citations) |
| `\eqref{label}`, `\ref{label}` | an equation number, "(3)" or "3" (see `equations`) |
| `{slideNumber}`, `{slideCount}`, `{title}`, `{section}` | fields (see Fields) |
| `\` before punctuation | that character literally: `\*`, `\$`, `\_`, `\#`, `\[`, `\{`, `\|`, `\~`, `\^` … |

There is no Markdown for underline; use the rich-text `underline` mark.

**Dollar signs** follow Pandoc's rule: the opening `$` must be followed by a non-space, and the
closing `$` preceded by a non-space and not followed by a digit. So `costs $5 and $10` stays text,
and `$x$` is math. Write `\$` for a literal dollar sign anywhere it could pair up.

**Traps**

- `*` pairs inside words: `2*3*4` makes the 3 italic. Write `2\*3\*4`, or put it in math.
- Other backslash commands outside math (`\LaTeX`, `\textbf{x}`) are not interpreted; they show as
  typed. Only `\cite`, `\citep`, `\citet`, `\ref`, `\eqref`, `\alert` and escapes are recognised.
- `{title}`, `{section}`, `{slideNumber}` and `{slideCount}` become fields wherever they appear,
  including inside `{{…}}`. A data-merge column named `title` or `section` will not survive a
  Markdown string; set that text as JSON instead.
- In JSON, backslashes double: `"content": "$\\alpha$ and \\cite{knuth84}"`.

Example of a full content string:

```json
{ "command": "object.add", "args": { "slide": "results", "object": {
  "type": "text", "id": "results-body", "x": 48, "y": 127, "width": 864, "height": 300,
  "content": "## What we found\n- Loss falls as $O(1/\\sqrt{t})$ \\cite{bottou2018}\n  - even with noisy gradients\n- Accuracy [0.91]{color=accent1} on the test set\nDetails in the appendix. {align=right}" } } }
```

## Text box fields

| Field | Default | Meaning |
|---|---|---|
| `x y width height` | — | The box, in points |
| `rotation` | 0 | Degrees clockwise |
| `content` | empty | The text |
| `style` | see below | Box-level defaults |
| `autoHeight` | `true` | The box grows and shrinks to fit its text; the app rewrites `height` |
| `autofit` | none | `"shrink"` or `"fit"`, used only when `autoHeight` is `false` |
| `fontScale` | none | The scale the app computed for `autofit` (do not set it yourself) |
| `verticalAlign` | `top` | `top`, `middle`, `bottom` |
| `padding` | `{ top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }` | Insets in points (all four keys required) |
| `fill` | `none` | Background colour |
| `stroke` | null | Outline |
| `placeholder` | none | Grey prompt shown in the editor while the box is empty, never in the show |
| `block` | none | Draw as a theorem, proof, algorithm … (see Styled blocks) |

`style` fields: `fontFamily` (`body`; or `heading`, `mono`, or a family name), `fontSize` (20),
`color` (`text`), `colorOpacity` (0–1), `bold` (false), `italic` (false), `align` (`left`,
`center`, `right`, `justify`), `lineHeight` (1.2, a multiple of the size), `spaceBefore` /
`spaceAfter` (points around each paragraph and list item).

Change box-level style with `text.setStyle` (`slide`, `ids`, then any of `fontFamily`, `fontSize`,
`color`, `colorOpacity`, `bold`, `italic`, `align`, `lineHeight`, `spaceBefore`, `spaceAfter`). It
merges with the existing style, works on text boxes and shapes (and gives a shape without text
empty text with that style), and removes run-level formatting of the same kind so the whole text
takes it. Do not use `object.update` with a partial `style`: it replaces the whole object and
resets the rest to defaults.

`text.setList` (`slide`, `ids`, `list`: `bullet`, `ordered`, `none`) turns every paragraph of the
boxes into a list, or back.

Sizes: body text 20 pt is the default; 18 pt is a sensible floor for body text, and `check` flags
text under 12 pt (scaled up on bigger slides such as posters). Headings and titles are usually
28–36 pt.

## Fitting text to a box

Three behaviours, set by two fields:

| Want | Set |
|---|---|
| Box grows with the text | `autoHeight: true` (the file default) |
| Box keeps its size, text shrinks if it would overflow | `autoHeight: false, autofit: "shrink"` (the starter layouts use this) |
| Box keeps its size, text grows or shrinks to fill it | `autoHeight: false, autofit: "fit"` |
| Box keeps its size, text keeps its size | `autoHeight: false` and no `autofit` |

Fitted text is fitted when it is drawn. Every picture (`get_slide` in either mode,
`combodeck render`, PDF and PNG export) and the slide show measure each `shrink` or `fit` box and
draw it at the scale that fits, so the picture shows what the audience will see. What's stored in
the file can lag behind:

- `fontScale` is written only by the editor, so after a script it may be missing or stale. Ignore
  it and look at the picture.
- A growing box is drawn at its text's full height, whatever `height` says, but the stored
  `height` stays as you wrote it until the editor measures it. So don't use it to place what goes
  below; leave room going by the picture.
- `check` can't measure text. Its `overflow` rule only estimates fixed boxes without `autofit`, and
  `small-text` uses the stored size, so it won't flag a box that shrinks a lot.

So the test is the picture: if a box's text came out visibly smaller than its neighbours, cut the
text or split the slide rather than let it shrink further.

## Text in shapes

A `rect`, `ellipse`, `shape` or closed `path` may hold `text`: `{ content, style, verticalAlign,
padding, autofit }`, the same fields as a text box, with `style.align` defaulting to `center` and
`verticalAlign` to `middle`. A shape never grows with its text. An oval lays its text out in the
inscribed rectangle; a path in its bounding box. In `object.add`, `"text": "Label"` is shorthand for
the content.

```json
{ "command": "object.add", "args": { "slide": "method", "object": {
  "type": "rect", "id": "box-encoder", "x": 120, "y": 200, "width": 200, "height": 90, "cornerRadius": 8,
  "fill": "light", "stroke": { "color": "accent1", "width": 1.5 },
  "text": { "content": "**Encoder**\n$f_\\theta(x)$", "style": { "fontSize": 22, "align": "center" } } } } }
```

Note that a `style` you give here replaces the shape-text defaults entirely, so `align` falls back to
`left` unless you include `"align": "center"`. The same applies to `object.update` with `text` as an
object; a plain string for `text` keeps the existing style.

## Text in table cells

Each cell's `content` is the same rich text. `table.setCell` takes a Markdown string, `row` and `col`
counted from 0. In `object.add`, `"data": [["Method", "Acc"], ["ours", "$0.91$"]]` fills a table from
strings, each one Markdown. Cell formatting is separate from the text: `table.setCells` (`cells:
[{row, col}, …]`, then `fill`, `align`, `valign`, `fontSize`, `color`, `bold`, `italic`; `null`
clears one) and `table.setStyle` for the whole table. In a cell, a lone `$…$` stays inline (it is
not promoted to display math as it is in a text box). More on tables in `figures`.

## Styled blocks

A text box with `block` is drawn as a theorem-like block: `{ "kind": …, "title", "heading",
"number", "numbered" }`. Kinds: `theorem`, `lemma`, `proposition`, `corollary`, `definition`,
`example`, `remark`, `proof`, `algorithm`. Theorem-like kinds share one counter, algorithms have
their own, numbered over the visible slides; `number` fixes a number (`"3.2"`), `numbered: false`
drops it, `heading` renames the kind ("Conjecture"). A proof ends with ∎. `text.setBlock` (`slide`,
`id`, `block` or `null`) sets it.

The Markdown way: a text box whose whole content is a callout becomes the block, with a matching
preset style.

```
> [!theorem] Cauchy–Schwarz
> For all $u, v$: $|\langle u, v \rangle| \le \|u\| \|v\|$.
```

Callout names: the kinds above, plus `thm`, `lem`, `prop`, `cor`, `def`/`defn`, `algo`. Any other
name (`note`, `tip`, `warning`) becomes a remark headed by that name.

## `slide.addMarkdown`

`slide.addMarkdown` (`slide`, `markdown`, optional `x`, `y`, `width`, `fontSize`) turns a longer
Markdown document into objects stacked down a column: text runs become text boxes, each pipe table
a table (first row is the header; colons in the rule line align columns), each fence a code listing
in its language, each callout a styled block. Without `x`, `y`, `width`, it uses the slide's body
area (8% in from the sides, starting 22% down). Ids are generated; the result is `{ ids }`.

## Citations and references

`\cite{key}` in any text becomes a citation node. Variants: `\cite{a,b}` (several keys),
`\citep{…}` and `\citet{…}` (accepted, same node), `\cite[p. 3]{key}` (a locator), `\cite[see][ch.
2]{key}` (a prefix and a locator). Keys come from the `.bib` files that the project's `project.toml`
names (`bib = "refs.bib"`; see `equations` for where that file lives).

How a citation looks depends on the style: the deck's `citeStyle` if set (`deck.setCiteStyle` with
`style`, or `null` for the project's), else `cite_style` in `project.toml`, else
`author-year-footer`. Built-in names: `author-year-footer`, `numeric`, `apa`, `mla`, `chicago`,
`ieee`, `acm`, `vancouver`, `harvard1`, `nature`; the project may also name a `.csl` file.

- `author-year-footer` and other author-date styles show "(Knuth, 1984)" and list the slide's cited
  works along its bottom edge automatically.
- `numeric` and numeric CSL styles (IEEE, ACM, Vancouver, Nature) show "[1]", numbered by first
  citation over the visible slides, and need a `references` object to list the works:

```json
{ "command": "object.add", "args": { "slide": "refs", "object": {
  "type": "references", "id": "refs-list", "x": 48, "y": 110, "width": 864, "height": 380, "fontSize": 14 } } }
```

The cited entries are cached in `snapshots/project.json`, so citations render without the `.bib`.
On a deck reached as files, `check` warns "citations: no bibliography entry for …" for unknown keys.

## Fields

`{slideNumber}`, `{slideCount}`, `{title}` (the deck title) and `{section}` (the slide's section)
are filled in when drawn. Slide numbers count frames: build steps share their parent's number, and
hidden slides are not counted. Fields are most useful on a master slide or in the deck footer
(`deck.setFooter`, whose `text` and `header` take the same fields). As rich text, a field is
`{ "type": "field", "attrs": { "kind": "slideNumber" } }`.

## Live values

`{{source#pointer | format}}` in any text shows one value read from a data file and updates when the
file changes.

- `source`: a `.json`, `.csv`, `.tsv` or `.txt` file, relative to the deck's home (see `deck`) or
  absolute, with no spaces in the path.
- `pointer`: a JSON Pointer. In JSON, as written (`/test/acc`, `/runs/0/loss`). In CSV/TSV, rows by
  number (`/0/acc`) or by their first column (`/adam/acc`). A `.txt` file has no pointer: the whole
  file, trimmed. A pointer without a leading `/` gets one.
- `format` (optional), Python-like: `.3f` (fixed), `.1%` (percent), `.2e` (scientific), `.3g`, `d`
  (integer), `s` (as text), with `,` for thousands and `+` for a sign (`+,.2f`). Digits without a
  type mean fixed.

```json
{ "command": "object.update", "args": { "slide": "results", "id": "results-text",
  "props": { "content": "- Test accuracy: **{{../runs/summary.json#/test/acc | .1%}}**\n- Wall time: {{../runs/summary.json#/time_h | .1f}} h" } } }
```

The deck keeps the last values read in `deck.json` › `values`, so it renders without the files. A
value never read shows the placeholder as written, and `check` reports it (`live-value`), as it does
a format it does not know. In the app, values update when the file changes. On a deck reached as
files, `apply_commands` reads the values your script adds; run `refresh_live` (or
`combodeck refresh`) when the data file changes later, then `check`.

`{{column}}` without a data-file name is a data-merge placeholder instead: a hidden template slide
with a `merge` setting (`slide.merge`) makes one child slide per row of a CSV/TSV file and fills
`{{column}}` from it (`{{#}}` is the row's number, `{{##}}` the count). `check` reports a placeholder
the merge data has no column for (`merge-field`).

## Find and replace

`text.replace` replaces literal text in text boxes, shapes, table cells and blocks, and optionally
speaker notes. Equations, LaTeX boxes and code listings are not searched.

| Arg | Meaning |
|---|---|
| `query` | Text to find (literal, not a regex) |
| `replacement` | Literal replacement text (not Markdown) |
| `matchCase` | Default `false` |
| `wholeWord` | Default `false` |
| `slides` | Slide ids to search; every slide, hidden ones too, when absent |
| `notes` | Search speaker notes too; default `false` |
| `target` | `{ slide, object, occurrence }`: replace only that one match (`object: null` for notes; `occurrence` counts from 0 within that object) |

It returns `{ replaced }`. A match must lie inside one run of identically formatted text: a word
that is half bold is not found. If any slide searched holds a human-owned object whose text would
change, the whole script is refused, so restrict `slides` when the deck has human-owned text.

```json
{ "command": "text.replace", "args": { "query": "SGD", "replacement": "Adam", "wholeWord": true, "matchCase": true, "slides": ["results", "results-2"] } }
```

## The stored form

`get_slide` returns rich text as ProseMirror JSON. You can also write it directly when Markdown
cannot express something (underline, a field inside a heading with a colour, `full: true` on an
equation).

```json
{ "type": "doc", "content": [
  { "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "Results" }] },
  { "type": "paragraph", "attrs": { "textAlign": "center" }, "content": [
    { "type": "text", "text": "Loss ", "marks": [{ "type": "bold" }] },
    { "type": "inlineMath", "attrs": { "latex": "L(\\theta)" } },
    { "type": "cite", "attrs": { "keys": ["knuth84"], "locator": "p. 3" } } ] },
  { "type": "bulletList", "content": [
    { "type": "listItem", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "one" }] }] } ] }
] }
```

- Blocks: `paragraph` (`attrs.textAlign`), `heading` (`attrs.level` 1–3), `bulletList` /
  `orderedList` (`attrs.start`, `attrs.indent`, `attrs.hanging`), `listItem`, `displayMath`
  (`attrs.latex`, `attrs.full`), `agenda`.
- Inline: `text` with `marks`, `hardBreak`, `inlineMath` (`attrs.latex`, `attrs.inline`,
  `attrs.full`), `field` (`attrs.kind`), `cite` (`attrs.keys`, `attrs.locator`, `attrs.prefix`),
  `ref` (`attrs.key`, `attrs.kind`: `eqref` or `ref`).
- Marks: `bold`, `italic`, `underline`, `strike`, `code`, `subscript`, `superscript`, `textStyle`
  (`attrs.color`, `attrs.fontSize` as `"24pt"`, `attrs.fontFamily`, `attrs.colorOpacity`), `alert`
  (`attrs.from`: a build step).
- A document needs at least one block; an empty box is `{ "type": "doc", "content": [{ "type":
  "paragraph" }] }`. A text node's `text` must not be empty.
