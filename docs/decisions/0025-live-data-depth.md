# 0025 · Live data depth

**Context.** M20 (SCOPE Phase 2): an academic deck should follow the paper and the experiments
without copy and paste. Four pieces: single numbers from result files in running text, figures
made by a script at the size of their box, floats (figures, tables, algorithms) taken from the
paper itself, and JSON result files as live tables. JSON tables landed with M19 (`pointer`, four
JSON table shapes; decision 0024), so this record covers the other three.

## Live values

Options for "show `test.acc` from `results.json` in this sentence":

1. **A new inline node** (`value` with source, pointer and format). The text model, the Markdown
   conversion, the editor, the renderer and the lint would all need to know the node.
2. **Placeholders in the text (chosen).** `{{results.json#/test/acc | .2%}}` reuses the merge
   placeholder syntax (decision 0024). The name holds a file with a value extension
   (`.json`, `.csv`, `.tsv`, `.txt`), an optional JSON Pointer after `#` and an optional format
   after `|`. Display fills it like a merge field (`fillObject` with a lookup), so text, shape
   text, table cells, code, symbol text, names and image paths all work, and the source text keeps
   the placeholder for editing and for agents.

The values last read live in `deck.json` as `values: { source: { pointer: value } }`, so the
deck renders without the files (rule 6). `deck.setValues {source, text}` reads a file's text: it
writes only when a value changed (no undo step for a touched file) and drops sources no
placeholder uses any more. The app follows each source with the live-file watcher (ids
`value:<source>`, keyed on the pointers wanted so a new placeholder re-reads the loaded text);
`combodeck refresh`, `export` and `render` read the files first.

- **CSV/TSV.** Rows are records, reachable by index (`/0/acc`) and by their first column
  (`/adam/acc`), which survives reordering. Numeric strings become numbers so formats apply.
- **Formats** are a small Python-like spec, `[+][,][.N][f%egds]`, because that is what the people
  writing the result files already use. Minus is U+2212, as in the live tables.
- **Missing** values show the placeholder as written; `check` reports a value not read and an
  invalid format (rule `live-value`), and `merge-field` leaves value references alone.

## Live scripts

*Removed in the v1 review (2026-12-28): see Superseded at the end.*

A live picture may carry `live.script: {command, cwd?, inputs?, timeout?}`: a command that writes
the picture's file. It runs with the box size in its environment (`COMBODECK_WIDTH_IN`,
`COMBODECK_HEIGHT_IN`, `COMBODECK_WIDTH_PT`, `COMBODECK_HEIGHT_PT`), the file to write
(`COMBODECK_OUTPUT`, absolute), and `COMBODECK_DECK`, `COMBODECK_SLIDE`, `COMBODECK_OBJECT`. The
Python SDK reads these through `combodeck.figure_size()` and `combodeck.output_path()`, so one
script works from the deck and on its own. The picture then follows the output like any live
picture.

**Trust.** A deck's files are data, and a script is a command line taken from them. Opening a deck
must never run one. Options were a per-script approval, a per-deck trust, or never running
automatically. Chosen:

- In the app, a script runs when the user presses Run script in the picture's panel.
- The user may also tick "Run this deck's scripts by themselves …" for the deck. The trust is kept
  outside the deck (`trusted-decks.json` in the app's state folder, keyed by the deck's path), so a
  shared or downloaded deck can never trust itself. A trusted deck re-runs a script when its box
  size changes (debounced) or one of its `inputs` changes.
- The CLI runs scripts only with `--run-scripts` (`refresh`, `export`, `render`). The MCP server's
  refresh never runs them.

A run has a timeout (default 120 s) and stops the whole process tree (`taskkill /T` on Windows, a
process group elsewhere). The panel shows the last 2000 characters of output. A failed run keeps
the last good picture.

## Floats from the paper

A LaTeX box may carry `float: {label | region, caption, width}`. Its `source` is then read from the
paper (`tex_root` of the project, with `\input`/`\include` expanded): the outermost float-like
environment holding `\label{label}` (figure, table, algorithm, listings, and their starred forms),
or the text between `% combodeck:begin name` and `% combodeck:end`.

- **Document.** The paper's own class and preamble, so the float looks as it does in the paper,
  then `preview` with `active,tightpage,floats` to crop to the float. The box's `source` keeps the
  last source read, shown read-only in the panel.
- **Numbering.** The paper's `.aux` gives the float's number: the box defines `\the<counter>` to
  it, so "Figure 3" stays "Figure 3". The aux's `\newlabel` and `\bibcite` lines go into the
  preamble so `\ref` and `\cite` inside the float resolve. Without an aux, numbers start at 1.
- **Caption.** `caption: false` strips `\caption` (and `\captionof`).
- **Width.** `paper` (default) sets the float at the paper's text width and scales it into the
  box, like any LaTeX box. `box` rewraps it at the box width: the box keeps its scale when resized,
  and a compile keeps the box width and sets only the height, so resizing cannot loop.

Not done: unwrapping a float's figure into a live picture of its `\includegraphics` file. A plain
live picture of that file already does this.

## Superseded (2026-12-28, v1 review)

Live scripts are removed. A deck's files could carry a command line, and even behind Run script
and per-deck trust that let a shared deck run commands on the user's machine. Live pictures now
only follow their files: the user's own pipeline writes a folder of figures, which is also easier
to reproduce than a command kept in a deck. Older decks still open: their `live.script` is accepted,
ignored and dropped on save. Gone with it: Run script and the "Run this deck's scripts by
themselves" setting (`trusted-decks.json`), `--run-scripts`, the script's environment variables
(`COMBODECK_WIDTH_IN` and the rest), and the SDK's `figure_size()` and `output_path()`. `Deck.box_size()` still tells a
plotting script the size to draw at.
