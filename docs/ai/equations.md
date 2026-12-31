# Equations

Math in ComboDeck is TeX inside ordinary text: in text boxes, shape labels and table cells. It is
drawn by MathJax as you write it, numbered and cross-referenced the way LaTeX would, with macros from
the deck and from the paper's preamble. When MathJax cannot draw something, one equation at a time
can be typeset by the real LaTeX install instead. Whole LaTeX snippets (TikZ, tables, floats from the
paper) go in LaTeX boxes, which are covered in `figures`.

## Writing math

In any Markdown text string (see `text` for where those are accepted):

- `$…$` is inline math. Pandoc's rule decides what counts: the opening `$` must be followed by a
  non-space, the closing `$` preceded by a non-space and not followed by a digit. `$x$` is math;
  `costs $5 and $10` is not. `\$` is a literal dollar sign.
- A line that is exactly `$$…$$` is a display equation. For a multi-line source, put `$$` on lines of
  their own around it:

```
The update rule:
$$
\begin{aligned}
  m_t &= \beta m_{t-1} + (1-\beta) g_t \\
  \theta_{t+1} &= \theta_t - \eta\, m_t
\end{aligned}
$$
```

In JSON every backslash doubles, so that block is
`"content": "The update rule:\n$$\n\\begin{aligned}\n  m_t &= \\beta m_{t-1} + (1-\\beta) g_t \\\\\n  \\theta_{t+1} &= \\theta_t - \\eta\\, m_t\n\\end{aligned}\n$$"`.
Note the four backslashes for TeX's `\\` row break. Getting this wrong is the most common way to
break an equation through the API; look at the picture afterwards.

Display math cannot sit inside a list item in Markdown (a `$$` line ends the list). Inside a bullet,
use inline math.

**Lone inline math displays.** In a text box or shape, a paragraph that holds nothing but one `$…$`
is drawn as display math, centred and in display style. To keep it inline, write the rich-text node
with `"attrs": { "latex": "…", "inline": true }`. In table cells a lone `$…$` stays inline.

**Stored form.** `get_slide` shows math as `{ "type": "inlineMath", "attrs": { "latex": "…" } }`
inside a paragraph, or `{ "type": "displayMath", "attrs": { "latex": "…" } }` as a block. The
`latex` string has no surrounding dollars.

## What MathJax covers

Equations are drawn with MathJax 4 with these TeX packages loaded: `base`, `ams` (amsmath and
amssymb: `align`, `aligned`, `gather`, `cases`, `pmatrix`, `\operatorname`, `\mathbb`, `\text`,
`\tag` …), `newcommand` (`\newcommand` and `\def` inside an equation), `configmacros` (the deck's
macros), and `boldsymbol` (`\boldsymbol`). Nothing else is loaded, and there is no autoloading. So
commands from other packages are missing: for example `physics` (`\dv`, `\qty`), `mathtools`
(`\coloneqq`, `\DeclarePairedDelimiter`), `cancel`, `braket`, `bm` (`\bm`; use `\boldsymbol`),
`color` (`\color`, `\textcolor`), and text-mode commands such as `\emph`. Define what you need as a
macro (below) or mark that equation for full LaTeX. Math takes the colour of its text box
(`style.color`), but a `[…]{color=…}` span around it does not colour it. So to colour a formula,
give it a text box of its own with that colour, or colour the words next to it instead.

A command MathJax does not know replaces the whole equation with a message in red on a yellow
background, such as "Undefined control sequence \dv". **`check` does not report MathJax
errors**: the only way to see them is the picture from `get_slide`. In the app, a `region` crop on
the object gives a sharp look at a small equation; on a deck reached as files there is no crop, so
raise the resolution instead: `get_slide`'s `dpi` argument (192, say), or `combodeck render --dpi`.

## Numbering and references

- A display equation with `\label{key}` is numbered; one without is not (like `equation` versus
  `equation*`). No `equation` environment is needed, and none should be written.
- `\tag{…}` sets the number by hand (`\tag{A.1}`), as in amsmath; `\tag*{…}` is accepted.
- Rows of `align`, `alignat`, `gather`, `flalign` and `eqnarray` are numbered one by one: each row
  with a `\label` gets a number. An equation using `aligned` (or `gathered`, `split`) inside is one
  equation with one number.
- Numbers run through the visible slides in deck order, counting each equation object once. A build
  step that inherits an equation shows the same number; hidden slides are skipped. Adding a labelled
  equation early in the deck renumbers everything after it, and references follow.
- `\label` in inline math is dropped, unless the math is alone in its paragraph and therefore drawn
  as display.
- `\eqref{key}` shows "(3)" and `\ref{key}` shows "3". Both work in text (Markdown makes a `ref`
  node: `{ "type": "ref", "attrs": { "key": "eq:loss", "kind": "eqref" } }`) and inside equations.
  A key in text may not contain spaces.
- A reference to a label no visible equation has shows "??". If two equations use the same label,
  the first (in deck order) keeps it.

```json
[
  { "command": "object.add", "args": { "slide": "method", "object": {
    "type": "text", "id": "method-loss", "x": 48, "y": 140, "width": 864, "height": 60,
    "content": "$$L(\\theta) = \\frac{1}{n}\\sum_{i=1}^n \\ell(f_\\theta(x_i), y_i) \\label{eq:loss}$$" } } },
  { "command": "object.add", "args": { "slide": "method", "object": {
    "type": "text", "id": "method-note", "x": 48, "y": 220, "width": 864, "height": 40,
    "content": "We minimise \\eqref{eq:loss} with SGD." } } }
]
```

## Macros

Two sources, merged for every equation; the deck's own win on a name clash:

**Deck macros** live in `deck.json` › `macros`, MathJax style:

```json
"macros": {
  "R": "\\mathbb{R}",
  "E": "\\mathbb{E}",
  "norm": ["\\left\\lVert #1 \\right\\rVert", 1],
  "set": ["\\left\\{ #1 \\right\\}_{#2}", 2, "i"]
}
```

A name is letters only (no backslash). A value is the body, or `[body, number of arguments]` (1–9),
or `[body, n, default]` where the default fills an optional first argument. Set them with
`deck.setMacros` (`macros`), which **replaces the whole set**: read the current `macros` from
`deck.json` first (the MCP tools do not return it; read the file if you can, or ask) and send the
merged result.

```json
{ "command": "deck.setMacros", "args": { "macros": { "R": "\\mathbb{R}", "E": "\\mathbb{E}", "norm": ["\\left\\lVert #1 \\right\\rVert", 1] } } }
```

**Project macros** come from the paper's preamble through `project.toml`. ComboDeck reads these
definitions out of the preamble files: `\newcommand`, `\renewcommand`, `\providecommand`,
`\DeclareRobustCommand` (with arguments and an optional default), `\DeclareMathOperator` (starred
too, becoming `\operatorname`), and `\def`/`\gdef` with plain `#1#2…` parameters. A `\def` with
delimited parameters cannot be used in MathJax and is skipped; so are definitions with more than 9
arguments. Other preamble content (packages, environments) does not reach MathJax.

The macros last used are saved in `snapshots/project.json`, so the deck still renders where the
project is missing.

## `project.toml`

The project file shares the paper's TeX setup with its decks. Paths in it are relative to the file
itself.

```toml
tex_root = "main.tex"              # the paper; LaTeX boxes can take floats from it
preamble = ["macros.tex"]          # one file or a list: macros for equations, preamble for LaTeX
bib = "refs.bib"                   # one file or a list: citations
engine = "pdflatex"                # or xelatex, lualatex
cite_style = "author-year-footer"  # or numeric, apa, mla, chicago, ieee, acm, vancouver, harvard1, nature, or a .csl file
```

Where it is found: the path in `deck.json` › `project` if set (relative to the deck's home);
otherwise the first `project.toml` in the folder that holds the deck (the `*.combodeck` folder or
the `.cdh` file), or in up to three folders above that. A file inside the deck folder itself is not
found. The app reads files outside the deck only from folders the user has trusted; `combodeck`
reads them as the user running it.

TeX never runs other programs (shell escape is always off, and `shell_escape` in the file is
ignored), and it opens files only by relative name. LuaLaTeX runs only for decks in a trusted
folder.

## Full LaTeX for one equation

A math node with `"full": true` in its attrs is typeset by the installed LaTeX (the project's
engine) instead of MathJax. Its document is `standalone` with `amsmath`, `amssymb` and the
project's preamble, so packages and commands the paper loads are available. MathJax's drawing shows
until the render arrives, and stays if LaTeX fails or is not installed. Renders are kept in
`snapshots/math-<hash>.svg`, so the deck renders elsewhere without TeX.

There is no Markdown for this; write the node as JSON. To switch one equation of an existing box,
take the box's `content` from `get_slide`, add `"full": true` to that node's `attrs`, and send the
whole `content` back with `object.update`:

```json
{ "command": "object.update", "args": { "slide": "method", "id": "method-grad", "props": { "content":
  { "type": "doc", "content": [
    { "type": "paragraph", "content": [ { "type": "text", "text": "The gradient: " } ] },
    { "type": "displayMath", "attrs": { "latex": "\\dv{L}{\\theta} = \\qty(\\frac{\\partial L}{\\partial z}) \\pdv{z}{\\theta}", "full": true } }
  ] } } } }
```

(That example assumes the project preamble loads `physics`.)

Limits that follow from how it is compiled:

- The formula is set inside `$…$` (with `\displaystyle` for display math), so it must be math-mode
  material: use `aligned`, `gathered`, `cases`, not `align`, `gather` or `equation`.
- **The deck's own `macros` are not passed to LaTeX.** Only the project's preamble is. A full-LaTeX
  equation that uses a deck macro fails and falls back to MathJax; put such macros in the preamble.
- **One number works; several don't.** A display equation with a single `\label`, `\tag{…}` or
  `\tag*{…}` can be full LaTeX: LaTeX sets the formula without the number, and ComboDeck draws the
  number at the right edge beside the render. An equation with a number per row (`align` or
  `gather` with several labels) can't be set this way, because those environments can't go inside
  `$…$`, so MathJax draws it whatever `full` says. Split it into one equation per number if each
  row needs full LaTeX.
- The app compiles full-LaTeX math as soon as it sees it. On a deck reached as files,
  `apply_commands` and `refresh_live` don't compile it; `get_slide`, `combodeck render` and
  `combodeck export` do (they draw through the app's export mode) and store the result in
  `snapshots/`. Either way it needs TeX installed, and a failure shows only in the picture, as the
  MathJax drawing.

For anything bigger than a formula (a TikZ diagram, a LaTeX table, a float from the paper) use a
LaTeX box: `{"type": "latex", "source": "…", "preamble": "…"}`, see `figures`.

## What `check` says about equations

| Finding | Where | Meaning and fix |
|---|---|---|
| `equation-ref`: "refers to the equation label "x", which no equation on a shown slide has" | lint, app and files | A `\eqref`/`\ref` (in text or in an equation) to a label that no visible slide shows (a typo, a missing `\label`, or an equation only on a hidden slide). Fix the key or add the `\label`. |
| `equation-ref`: "uses the equation label "x", which another equation also uses" | lint, app and files | Duplicate label; rename one. |
| `project: not usable in equations: \def…` | files only | A preamble definition MathJax cannot use. Rewrite it as `\newcommand`, add a deck macro, or use full LaTeX for the equations that need it. |
| `project: <file>: not found` | files only | A `preamble` or `bib` file named in `project.toml` is missing. |
| `project: …project.toml not found; using the macros saved with the deck` | files only | The deck names a project file that is gone; the last saved macros are used. |
| `project: … is not valid: …` | files only | The TOML did not parse or has a wrong field. |

`check` reached through the app returns the lint findings only; the `project:` warnings come from
`check` on a deck reached as files, or from `combodeck check <deck>`.

Not reported by `check`: MathJax errors (an unknown command, unbalanced braces), and full-LaTeX
compile failures. Both show only in the drawing, so look at `get_slide` after writing math.

## Checklist for math edits

1. Write the TeX, doubling every backslash in JSON (`\\frac`, and `\\\\` for a row break).
2. Use only `base`/`ams`/`boldsymbol` commands and the deck's and project's macros, or mark the
   equation `full`.
3. Label display equations you will refer to (`\label{eq:…}`); refer with `\eqref{eq:…}`.
4. `get_slide` and look at the equations: crop with `region` in the app, or raise the dpi on a deck
   reached as files (`get_slide`'s `dpi`, or `combodeck render --dpi`). Red on yellow means MathJax didn't know a command.
5. `check` for `equation-ref` findings.
