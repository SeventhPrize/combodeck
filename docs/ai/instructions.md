# Working on a ComboDeck deck

ComboDeck is a slide editor for academic talks: TeX math, figures that follow files on disk,
LaTeX, citations. You are connected to one deck, and every change goes through named commands.

## Geometry and ids

- Lengths are **points** (1/72 in) from the slide's **top-left**, y running down. A 16:9 slide is
  960 × 540, a 4:3 slide 720 × 540.
- A slide has an id and objects in **z-order, back to front**. Ids use letters, digits, `-` and
  `_`, and slides and objects share one namespace: no object may reuse a slide's id or another
  object's id anywhere in the deck.
- Colours are `#rrggbb` or theme names (`text`, `background`, `accent1`–`accent6`, `light`,
  `muted`). Prefer theme names.

## The work loop

1. `list_slides`: the outline (slide ids, titles, objects with type, box and text excerpt). Its
   `source` is `app` or `files`.
2. `get_slide`: one slide's JSON and a PNG drawn as the app draws it. The JSON holds the slide's own
   objects only; what it inherits from a parent slide shows in the picture alone.
3. With `source: "app"`, call `begin_change` before your first edit, even when ComboDeck didn't
   prompt you (in files mode there are no change cards). Its answer names the user's edit mode: **change cards** (your edits gather into one card the user keeps or reverts),
   **directly** (edits land at once), or **suggest only** (edits are refused; describe what you
   would change with `reply_to_comment` instead).
4. `apply_commands`: a script of `{"command", "args"}` steps, applied all or nothing, one undo step
   in the app. `list_commands` (with an optional `prefix` such as `"table."`) gives every command's
   arguments. Steps cannot read earlier results, so choose ids yourself.
5. `get_slide` again to look at the result, then `check` to lint it.
6. With `source: "app"`, `finish_change` with a one-line summary when you are done.

```json
[
  { "command": "slide.add", "args": { "id": "results", "layout": "titleBody" } },
  { "command": "object.update", "args": { "slide": "results", "id": "results-title", "props": { "content": "Results" } } },
  { "command": "object.update", "args": { "slide": "results", "id": "results-text", "props": { "content": "- Loss falls as $O(1/\\sqrt{t})$\n- Test accuracy **0.91**" } } }
]
```

`object.update` replaces each top-level field in `props` whole: `"style": { "fontSize": 28 }`
throws away the rest of the style. Use `text.setStyle` for text style and `object.setFrame` for
position and size.

## Text

Text content may be a Markdown string: one paragraph per line, `#` headings, `-` and `1.` lists
(indent two spaces to nest), `**bold**`, `*italic*`, `~~strike~~`, `` `code` ``, `^sup^`, `~sub~`,
`$inline math$`, a line `$$display math$$`, `\cite{key}`, `[text]{color=accent1 size=28 font=mono}`,
and a trailing `{align=center}` on a line. Text is 20 pt by default; keep body text at 18 pt or
more, stay inside the slide, and use theme colours.

Math is MathJax with the base, AMS, newcommand and boldsymbol packages only: no `\color`, no `\bm`,
no physics package. A bad command draws as red text on yellow and `check` says nothing, so look at
the picture.

Layout text boxes shrink text that would overflow, and `get_slide` pictures show the shrunk text as
the audience will see it. `check` can't measure that shrink, so look at the picture: text visibly
smaller than its neighbours means cut it or split the slide.

## Human-owned objects

An object with `"owner": "human"` belongs to the user. A script that changes, moves or deletes one
is refused as a whole. Leave them alone, in the files too.

## Review comments

With the deck open in ComboDeck and AI features on, the user asks questions in comments. A prompt
from ComboDeck names a comment id: read it with `get_comment`, look at the slide with `get_slide`
(`outline` and `region` take the comment id, or object ids separated by commas, and outline or crop
that area of the picture), and answer with `reply_to_comment`. Use `resolve_comment` only when the
user asks. Change the deck or the files in its folder only when the question asks for a change.
Never edit the hidden folder `.combodeck-history` (ComboDeck's own history).

## Decks reached as files, and the CLI

When the deck is a folder not open in ComboDeck (`source: "files"`), the tools edit its files
directly, with no change cards. `get_slide`'s picture needs the built app and a display (when
it fails you get the JSON only); `outline`, `region` and `get_selection` need the app. `check` also
reports file errors and project warnings, and `refresh_live` re-reads every live source. A `.cdh`
file is served only through the app that has it open.

Working from a shell instead, `combodeck` does the same in files mode:

| MCP tool | CLI |
|---|---|
| `list_slides` | `combodeck outline <deck>` |
| `get_slide` (JSON) | `combodeck outline <deck> --slide <id>` |
| `get_slide` (picture) | `combodeck render <deck> --png -o <dir> --slides <id>` |
| `apply_commands` | `combodeck apply <deck> <script.json \| ->` (`-` reads stdin; `--dry-run` checks only) |
| `check`, `refresh_live` | `combodeck check <deck>`, `combodeck refresh <deck>` |
| `list_commands`, `read_guide` | `combodeck commands [prefix] [--json]`, `combodeck guide <topic>` |

`render` defaults to `--dpi 192` (2560 × 1440 for 16:9), twice `get_slide`'s default of 96. The CLI
has no `begin_change`, `finish_change` or comment tools.

## Topic guides

Fetch one with `read_guide` (argument `topic`) or `combodeck guide <topic>` before that kind of work.
Building or adding slides? Start with `recipes`.

- `deck`: files, slides, objects, groups, inheritance and build steps, layouts and their box ids,
  sections, themes, paths outside the deck.
- `text`: the full Markdown, text styles and fitting, shapes and table cells, citations, fields,
  live values, find and replace.
- `equations`: inline and display math, numbering and `\eqref`, macros, `project.toml`, full-LaTeX
  equations, equation warnings.
- `figures`: pictures and live figures, tables, LaTeX boxes, code, diagrams.
- `design`: layout, spacing, colour, fonts, themes and named styles.
- `recipes`: worked examples of whole tasks.
