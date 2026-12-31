# Figures, pictures, tables, code and other non-text objects

This guide covers everything on a slide that isn't a plain text box: pictures (static, live, PDF,
video), figures your user's own scripts produce, live tables and live values, LaTeX boxes and paper
floats, code listings, theorem-style blocks, and symbols. Text and equations have their own guides
(`text`, `equations`); slide-level layout advice is in `design`; full worked scripts are in
`recipes`.

A few things hold everywhere:

- Lengths are points (1/72 in), origin at the slide's top-left, y going down. A 16:9 slide is
  960 × 540.
- Every object needs a unique id, and **object ids and slide ids share one namespace**: an object
  can't be called `results` if a slide is. Pick readable ids (`loss-fig`, `results-table`) so later
  steps can refer to them.
- You change the deck by sending command scripts to `apply_commands` (MCP) or `combodeck apply
  <deck> script.json` (CLI). A script is `[{"command": "...", "args": {...}}, ...]`, applied all or
  nothing. `list_commands` with an optional `prefix` such as `"image."` (CLI: `combodeck commands
  [prefix] [--json]`) gives the exact argument schema of every command; when this guide and that
  output disagree, trust the output.
- After every change, look at the slide (`get_slide` returns its JSON and a PNG) and run `check`.
  Figures are where things most often look wrong without being invalid.

## Which backend am I talking to?

The MCP server works in one of two modes, and it matters for figures:

- **App mode**: the deck is open in the ComboDeck window. Your commands go through the app, edits
  show immediately, and the app itself watches live files and compiles LaTeX. File reads are subject
  to Trusted Folders (below).
- **Files mode**: nobody has the deck open; the server edits the files on disk, like the CLI. Live
  files are read only when something refreshes them: `refresh_live`, `combodeck refresh`, or
  `apply`, which refreshes every live source each time it runs. There is no Trusted Folders gate:
  you're reading as the user who started you.

`list_slides` tells you which: its result has `"source": "app"` or `"source": "files"`.

## Pictures

A picture is an object of `type: "image"` with a box (`x`, `y`, `width`, `height`, optional
`rotation`) and exactly one of:

- `"src": "assets/diagram.png"` — a **static** picture: a file inside the deck bundle.
- `"live": { "path": "../figs/loss.pdf" }` — a **live** picture: it follows a file, and the deck
  keeps a copy of the last good version in `snapshots/<object id>.<ext>`.

Formats: PNG, JPEG, SVG and GIF, plus PDF for live pictures (shown as vector SVG, one page) and
video (see below). A static `src` must be a PNG, JPEG, SVG, GIF or video file already inside the
bundle; `check` reports a static `.pdf` as an error.

### Which kind to use

You usually can't drop a file into a deck's bundle (never into a `.cdh`), so **add every picture as
a live one**, even one that will never change, and let it be read once so the snapshot exists:

```json
[
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "image", "id": "loss-fig", "x": 60, "y": 120, "width": 520, "height": 340,
      "live": { "path": "../figs/loss.svg" } } } }
]
```

To keep it as it is from then on, freeze it in a **second** script:

```json
[
  { "command": "image.freeze", "args": { "slide": "results", "ids": ["loss-fig"], "frozen": true } }
]
```

Not in the same script as the add: a frozen picture is never read, so it would get no snapshot and
show only a grey dashed box with the file name. In between, confirm the read with `refresh_live`
(CLI: `combodeck refresh <deck>`): the picture should be `updated` or `unchanged` in files mode,
`ok` in app mode. Don't rely on the `apply` output for this: when the file isn't there, it writes
no snapshot and says nothing about the picture. `image.freeze` with `frozen: false` makes it follow
the file again.

Paths are relative to the deck folder, with forward slashes. A `.cdh` resolves them as if it were a
folder of the same name beside it, so `../figs/loss.svg` from `papers/talk.cdh` is
`papers/figs/loss.svg`. Absolute paths work but tie the deck to one machine.

Other picture commands:

| Command | Args | What it does |
|---|---|---|
| `image.setSource` | `slide`, `id`, `path` | Follow a different file (a static picture becomes live). |
| `image.freeze` | `slide`, `ids`, `frozen` | Stop or resume following the file. |
| `image.makeStatic` | `slide`, `id`, `src` | Make a live picture static, showing `src` (a file that must already be in the bundle). |
| `image.crop` | `slide`, `id`, `crop` | Crop; see below. |
| `image.setMedia` | `slide`, `id`, `media` | Video and GIF playback; see below. |
| `object.update` | `slide`, `id`, `props` | `fit`, `focus`, `sourceUrl`, `opacity`, `flipH`/`flipV`, and so on. |
| `object.setFrame` | `slide`, `id`, `x`, `y`, `width`, `height`, `rotation` | Move or resize; omitted fields keep their value. |

### Sizing the box

**Always give `x`, `y`, `width` and `height` for a new picture.** The CLI and files mode will fill a
missing size from the image file (its natural size, shrunk to fit 60% of the slide, centred), but in
app mode the object is validated as given and a picture without a full box is rejected.

The picture is drawn inside its box according to `fit`:

- `"contain"` (default): the whole image, aspect kept, centred. If the box's aspect ratio differs
  from the image's, you get empty bands.
- `"cover"`: fills the box, aspect kept, trims the overflow. `"focus": { "x": 0.5, "y": 0 }` keeps
  that point of the image (fractions of its width and height) in view; this one keeps the top.
- `"fill"`: stretches to the box. Almost never what you want for a plot.

So make the box's aspect ratio match the figure's: if the figure is 6.5 × 4 in, a box 520 wide
should be 320 tall. Better still, do it the other way round and draw the figure at the box's size
(see the next section).

### Cropping

Use `image.crop` rather than writing `crop` by hand. Its `crop` is fractions of the image trimmed
from each side (`left`, `top`, `right`, `bottom`, each 0–1, missing sides 0, and something must be
left). The command also moves and resizes the box so the image keeps its scale and place, which is
what a person cropping would expect. All zeros removes the crop. A crop replaces the fit.

```json
[
  { "command": "image.crop", "args": { "slide": "results", "id": "loss-fig",
      "crop": { "left": 0.05, "top": 0, "right": 0.05, "bottom": 0.12 } } }
]
```

### PDF figures

A live picture may point at a PDF. One page is shown as vector SVG; `"live": { "path":
"../figs/fig.pdf", "page": 2 }` picks the page (default 1). The conversion uses `pdftocairo` from
poppler-utils on the machine doing the reading. Without it, or for a page that doesn't exist, the
picture keeps its last good render and reports the problem (`failed` with a message in files mode,
`unreadable` in app mode). If you control the figure script, SVG output avoids the dependency
entirely and stays vector.

### Pictures from the web

There is no command that downloads a URL. In the app a person can drag an image from a browser and
it gets downloaded into the deck. As an agent, if you have the user's go-ahead and the image's
licence allows it, save the file somewhere in the user's project yourself, add it as a live picture,
and set `"sourceUrl": "https://..."` on the object so the origin is recorded and can be cited.

## Figures from the user's own scripts

This is the main workflow for academic decks, and the one place where the division of labour
matters: **ComboDeck never runs scripts.** There is no field that makes a deck execute a command (an
old `live.script` field is ignored and dropped on save). A live picture just shows whatever file is
at its path. So the loop is:

1. **Decide where the figure goes**, and add the picture if it isn't there yet, with a box sized
   for the layout and `live.path` pointing at the file the script writes. The file doesn't need to
   exist yet; until it does, the picture is a grey dashed box with the file name.
2. **Read the box size.** From `get_slide`, the object's `width` and `height` are in points; divide
   by 72 for inches. With the Python SDK, `deck.box_size(slide_id, object_id)` returns
   `(width_in, height_in)` directly.
3. **Draw the figure at exactly that size.** In matplotlib, `figsize=deck.box_size(...)`. When the
   figure is the same physical size as its box, one point of font in the figure is one point on the
   slide, so a 16 pt tick label really is 16 pt. Drawing at paper size and letting ComboDeck shrink
   it is the usual cause of unreadable axis labels. Aim for at least 14–16 pt for tick labels and
   18 pt or more for axis labels and legends.
4. **Match the deck's theme.** `combodeck theme <deck> --mplstyle theme.mplstyle` writes a
   matplotlib style sheet with the theme's accent colours as the colour cycle, its body font and
   its text, axis and background colours. Then `plt.style.use("theme.mplstyle")` in the script. (If
   the theme's font isn't installed for matplotlib, it falls back with a warning; that's harmless.)
   `combodeck theme <deck> --json` prints the full theme for other tools.
5. **Run the script** (or ask the user to). Write vector output where you can: SVG needs nothing
   extra, PDF needs `pdftocairo`. For PNG, save at 2× the box's pixel size or more (e.g.
   `dpi=200` with the figsize above).
6. **Refresh.** In app mode the app notices the file change on its own within a moment and swaps
   the new version in once it's completely written. Call `refresh_live` (optionally with
   `ids: ["loss-fig"]`) anyway: it re-reads and tells you the state. In files mode you **must**
   refresh: `get_slide` and exports draw from the snapshot, and the snapshot only updates on a
   refresh (`refresh_live`, `combodeck refresh`, or the SDK's `deck.refresh()`).
7. **Look and check.** `get_slide` on the slide, then `check`.

What `refresh_live` reports, per object:

- Files mode, pictures: `updated` (new snapshot written), `unchanged`, `frozen`, `missing` (no file
  at the path; the old snapshot stays), `unsupported` (not a picture format), `incomplete` (the file
  looks half-written; try again in a moment), `failed` (e.g. a PDF page that didn't convert; there's
  a `message`). Files-mode refresh also refreshes live tables, live values, data merges and LaTeX
  boxes, and it reports every picture, table and LaTeX box, whatever `ids` you pass. Tables report
  `updated`, `unchanged`, `frozen`, `missing` or `invalid`; LaTeX boxes `compiled`, `unchanged` or
  `error`.
- App mode, live pictures and tables only: `ok`, `missing`, `unreadable` (with a `message`),
  `unsupported`, `error` (a table whose file didn't parse, with a `message`), or `loading` if it
  didn't settle in time. Frozen objects are left out.

Snapshots are why a deck never shows an empty box: if the source goes missing or breaks, the last
good version stays on the slide and in exports, with a badge in the app. A deck sent to someone else
carries its snapshots but not the live source files.

### Writing the SVG yourself

With no plotting library at hand, or for a simple diagram or schematic, you can write the SVG file
directly and point a live picture at it. Two things make it come out right:

- **Make one SVG unit one point.** Give the root `width` and `height` in `pt` and a `viewBox` equal
  to the box size. For a 520 × 320 box:
  `<svg xmlns="http://www.w3.org/2000/svg" width="520pt" height="320pt" viewBox="0 0 520 320">`.
  Then `font-size="18"` is 18 pt on the slide and a `stroke-width="2"` line is 2 pt, and with the
  same aspect ratio as the box nothing is letterboxed.
- **Don't count on the deck's fonts.** The SVG is drawn as an image, so it can't use the fonts
  ComboDeck loads for text; naming the theme's font (Source Sans 3) gets an Arial-like fallback.
  Use a generic family (`font-family="sans-serif"`, `"serif"`, `"monospace"`), or convert the text
  to paths if the look matters. Quote any family name with spaces or digits
  (`font-family="'Source Serif 4', serif"`), or the whole declaration is ignored.

For colours, write the theme's hex values (`combodeck theme <deck> --json` prints them); an SVG
can't use theme names, so it won't follow a theme change. Keep text at the sizes above: 14–16 pt
for small labels, 18 pt or more for anything the audience must read.

## Trusted Folders: when a live source isn't read

In the app, a deck reads its own folder freely. A file **outside** it (`../figs/`, a shared
`../theme.json`, a `project.toml` above the deck) is read only from a folder the user has trusted,
or if the user picked it in a ComboDeck dialog. The list lives in the app's settings on this
computer, never in the deck (decision 0051). A `.cdh` deck's own folder is the app's private working
copy, so files next to the `.cdh` count as outside.

An untrusted source gets `refresh_live` status `unreadable` with the message "The file is outside
the deck and its trusted folders, so ComboDeck did not read it." The picture keeps its last
snapshot. One that was never read is a grey dashed box with the file name, badged Stale in the app
(Missing when the file isn't there at all). The user sees a bar over the slide offering to trust the
folder. Live tables, live values, the theme and the project file are gated the same way.

What to do:

- **Don't retry or work around it.** Nothing you write into the deck can grant trust, and don't go
  looking for the app's trust list.
- **Tell the user**, naming the folder: **Trust Folder** on the bar over the slide, or **File ›
  Trusted Folders**. The app then re-reads everything; `refresh_live` again should say `ok`.
- For a folder deck (`*.combodeck`), a script can write into the deck's own folder (`figs/` inside
  it), which is always readable. Not for a `.cdh`.
- The CLI and files mode have no gate; they read as the user running them. When the deck is open in
  the app, go through the app anyway.

LuaLaTeX is a special case: the app only runs it for a deck whose folder is inside a trusted folder.
Elsewhere LaTeX boxes under a `lualatex` project keep their last render.

## Videos and animated GIFs

A picture whose source is `.mp4`, `.m4v`, `.mov`, `.webm`, `.ogv` or `.gif` plays in the slide show.
Everywhere else (editor, thumbnails, PDF export, `get_slide`) it shows one frame. Set playback with
`image.setMedia`:

```json
[
  { "command": "image.setMedia", "args": { "slide": "demo", "id": "demo-video",
      "media": { "frame": 2.5, "autoplay": true, "loop": false, "muted": true, "controls": false, "start": 1, "end": 8 } } }
]
```

All `media` fields are optional and fields you leave out keep their value; `start`/`end` (video
only, seconds) set to `null` are removed, and `media: null` goes back to the defaults: frame 0,
autoplay on, no loop, sound on, no controls. `frame` is the still shown outside the show, so pick
one that makes sense on a printed handout. `image.setMedia` refuses a picture that isn't a
video or GIF.

## Live tables

A table can follow a CSV, TSV or JSON file. The rows stored in the slide are the last good version,
so it renders without the file. Add one without rows; `apply` (files mode) or the app fills them:

```json
[
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "table", "id": "acc-table", "x": 80, "y": 130, "width": 800,
      "style": { "borders": "booktabs", "fontSize": 20 },
      "live": {
        "path": "../results/summary.csv",
        "columns": [
          { "name": "method", "label": "Method" },
          { "name": "acc", "label": "Accuracy", "format": "percent", "decimals": 1, "std": "acc_std", "best": "max", "second": true },
          { "name": "time", "label": "Time (s)", "format": "fixed", "decimals": 0, "thousands": true }
        ],
        "filter": [{ "column": "split", "op": "==", "value": "test" }],
        "sort": { "column": "acc", "descending": true },
        "limit": 5
      } } } }
]
```

`live` fields: `path`; `frozen`; `delimiter` (default tab for `.tsv`, else comma); `pointer` (a JSON
Pointer to the table inside a JSON file); `columns` (each `{ "name": ... }` keyed by the column
name in the file, never by position, with optional `label` (may contain `$…$`), `format` (`auto`,
`fixed`, `percent`, `scientific`), `decimals`, `thousands`, `std` (a column of standard deviations
shown as mean ± std), `best` (`max`/`min`, bold), `second` (underline the runner-up), `colorScale`
(`{ "low": "#rrggbb", "high": "#rrggbb" }`), `align`, `width`); `filter` (ops `==`, `!=`, `<`,
`<=`, `>`, `>=`); `sort`; `limit`; `missing` (text for empty cells, default an em dash).

A JSON source may be a list of records, an object of columns, pandas `orient="split"`, or a list of
rows whose first row is the header. Refreshing, trust and statuses work as for live pictures. To
stop following, `object.update` the table with its whole `live` object and `"frozen": true`
(`props` replace top-level fields, so a `live` holding only `frozen` would lose the path). Static
tables, formatting commands
(`table.setCells`, `table.setColumns`, `table.setStyle`, ...) and the `data` shorthand are shown in
`recipes`.

## Live values

A single number from a data file can sit inside any text: write the placeholder in the Markdown,
e.g. `Test accuracy: {{../results.json#/test/acc | .1%}}`.

- Before `#`: the file, relative to the deck folder (`.json`, `.csv`, `.tsv` or `.txt`).
- After `#`: a JSON Pointer. For CSV/TSV, `/0/acc` is row 0's `acc`, and `/adam/acc` is the row
  whose first column is `adam`. A `.txt` file has no pointer; it's the whole file, trimmed.
- After `|`: a Python-style format: `.3f`, `.1%`, `.2e`, `.3g`, `d`, `s`, with `,` for thousands
  and `+` for a sign (`+,.2f`).

The values last read are kept in `deck.json` under `values`, so the deck renders without the file.
A value that hasn't been read shows the placeholder text as written, and `check` reports it (rule
`live-value`), as it does a format it doesn't know. In files mode `apply` reads them as it writes,
so there's no need to refresh after adding a placeholder; `refresh_live`, `combodeck refresh` and
`export`/`render` (which refresh first) read them again after the data changes. In app mode the app
reads them when the files change. Trust applies as for pictures.

## LaTeX boxes

A `latex` object compiles a LaTeX snippet with the user's own TeX installation: TikZ drawings,
`algorithm` environments, anything MathJax can't do. The result is kept as `snapshots/<id>.svg`.

```json
[
  { "command": "object.add", "args": { "slide": "model", "object": {
      "type": "latex", "id": "model-graph", "x": 100, "y": 140, "width": 300, "height": 200, "scale": 2,
      "preamble": "\\usepackage{tikz}",
      "source": "\\begin{tikzpicture}[>=latex]\\node (x) at (0,0) {$x$}; \\node (z) at (2,0) {$z$}; \\draw[->] (x) -- (z);\\end{tikzpicture}" } } }
]
```

- `source` is the body of a `standalone` document (with `varwidth`, so paragraphs and display math
  work). The preamble is `amsmath`, `amssymb`, the project's preamble (from `project.toml`), then
  the box's own `preamble`.
- **Size is controlled by `scale`, not by `width`/`height`.** After each compile the box becomes
  the render's natural size times `scale` (default 2, so 10 pt LaTeX text shows at 20 pt). Whatever
  width and height you give at creation are placeholders. To make it bigger, raise `scale`.
- Compiled by the app automatically, and by the CLI's `refresh`, `apply`, `export` and `render`.
  A failed compile keeps the last good render. In files mode, `refresh_live` reports
  `{ "type": "latex", "status": "error", "message": ... }` with the line in your source; in app mode
  look at the slide picture, since `refresh_live` there covers only pictures and tables.
- Change the source with `latex.setSource` (`slide`, `id`, `source`, optional `preamble`; an empty
  `preamble` removes it).
- Shell escape is always off, so packages that need it (`minted`) don't work; use a code listing.
  TeX also can't `\input` files by absolute path or via `..`.

### Floats from the user's paper

If the project has a `project.toml` with `tex_root` (the paper's main `.tex`), a LaTeX box can show
a figure, table or algorithm straight from the paper, compiled with the paper's class and preamble
and carrying the paper's number:

```json
[
  { "command": "object.add", "args": { "slide": "results", "object": {
      "type": "latex", "id": "paper-fig3", "x": 60, "y": 110, "width": 840, "height": 380, "source": "",
      "float": { "label": "fig:loss", "caption": true, "width": "paper" } } } }
]
```

- `float.label` names the float by its `\label`; or use `float.region` to take the lines between
  `% combodeck:begin <name>` and `% combodeck:end` in the paper. Exactly one of the two.
- `width: "paper"` (default) keeps the paper's text width and scales into the box; `"box"` rewraps
  the float at the box's width, and then the box keeps its width while the height follows.
- `caption: false` drops the caption.
- `latex.setFloat` sets or changes it on an existing box; `float: null` keeps the current source as
  an ordinary box and stops following the paper.

The project file and the paper are outside the deck folder in most setups, so they're subject to
Trusted Folders in the app.

## Code listings

```json
[
  { "command": "object.add", "args": { "slide": "impl", "object": {
      "type": "code", "id": "impl-code", "x": 80, "y": 130, "width": 800,
      "language": "python", "fontSize": 18, "lineNumbers": true,
      "source": "def sgd(w, data, lr):\n    for x, y in data:\n        w -= lr * grad(w, x, y)\n    return w\n" } } }
]
```

- Leave out `height`: `object.add` computes it from the line count, and `code.set` refits it. Lines
  never wrap, so make the box wide enough for the longest line (roughly 0.6 × `fontSize` per
  character, plus room for line numbers).
- `language` is a highlight.js name: `python`, `julia`, `r`, `matlab`, `cpp`, `c`, `csharp`,
  `java`, `kotlin`, `scala`, `rust`, `go`, `haskell`, `javascript`, `typescript`, `bash`, `sql`,
  `latex`, `json`, `yaml`, `markdown`, or `plaintext` (the default).
- Default `fontSize` 14 and `fill` `light`. Fourteen points is small from the back of a room; use 18
  or more for anything the audience should read, and cut the code down to the lines that matter.
- `code.set` takes `slide`, `id` and any of `source`, `language`, `fontSize`, `lineNumbers`.
- Token colours come from the theme's `code` section.

## Theorem, proof and algorithm blocks

A text box with a `block` is drawn as a styled block with a heading like "Theorem 2 (Cauchy–Schwarz)."

- `block.kind`: `theorem`, `lemma`, `proposition`, `corollary`, `definition`, `example`, `remark`,
  `proof`, `algorithm`. Optional `title` (in parentheses after the number), `heading` (renames the
  kind, e.g. "Conjecture"), `number` (a fixed string like `"3.2"` to match the paper), `numbered`
  (default true; proofs are never numbered and end with ∎).
- Theorem-like kinds share one counter, algorithms have their own, numbered in the order of the
  visible slides. A block inherited by a build step keeps its number.
- Theorem, lemma, proposition and corollary bodies are set in italics. The callout form below
  applies that (and the rest of the preset style) for you; a block you write out by hand with
  `block` needs `"style": { "italic": true }` itself.
- `text.setBlock` (`slide`, `id`, `block` or `null`) turns an existing text box into a block or
  back.
- Markdown shortcut, and the easier way: a text box whose whole content is one callout becomes that
  block with its preset style, e.g.
  `"content": "> [!definition] Step size\n> A sequence $(\\eta_t)$ with ..."`. Callout names that
  aren't block kinds (`note`, `tip`, ...) become remarks headed by that name. `slide.addMarkdown`
  does the same for callouts inside longer Markdown.
- Heading colours come from the theme's `blocks` section (theorem-like kinds default to `accent1`).

## Symbols

A symbol is a drawing stored once in `deck.json` and placed as instances; redefining it updates
every instance. Useful for a repeated diagram element (a network layer, a lab logo, a card).

- `symbol.create` (`slide`, `ids`, `name`, optional `symbol` id): makes a symbol from objects and
  puts an instance in their place. Returns `{ symbol, id }`.
- `symbol.place` (`slide`, `symbol`, optional `x`, `y`, `width`, `height`, `id`): adds an instance;
  without a size it gets the symbol's own, without a position it's centred.
- `symbol.setText` (`slide`, `id` of the instance, `child` = id of a text box or shape inside the
  symbol, `text` as Markdown or `null` to restore): gives one instance its own label.
- `symbol.redefine` (`slide`, `ids`, `symbol`), `symbol.detach` (`slide`, `ids`),
  `symbol.rename`, `symbol.delete` (refused while instances exist).

## Before you call it done

- `get_slide` on every slide you touched, and actually look at the PNG: is the figure readable at
  its size, are axis labels legible, is anything clipped, letterboxed or overlapping?
- `check`: fix `off-slide`, `small-text`, `overflow` and `live-value` findings (`design` lists
  every rule). In files mode it
  also returns bundle errors and warnings, such as live sources not found and pictures with no
  snapshot yet; in app mode it returns the lint findings only.
- `refresh_live` states should be `ok`/`updated`/`unchanged`/`frozen` (app mode never lists frozen
  objects). Anything `unreadable`
  because of Trusted Folders is a message to the user, not something to fix in the deck.
- If `get_slide` returns "(no picture: ...)" instead of a PNG (files mode needs the app built and a
  display to render), say so rather than assuming the slide looks right.
