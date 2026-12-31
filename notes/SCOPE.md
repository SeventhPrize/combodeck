# ComboDeck — Scope

> **ComboDeck** is the display name (UI, README, window title). Every identifier is `combodeck`,
> with no hyphen: command, packages (PyPI, npm, crates.io), GitHub org, config folder, app ID and
> file extension; environment variables use `COMBODECK_`. The name is a card-game pun: a combo deck
> wins by combining pieces that are ordinary alone, as this combines PowerPoint layout, Illustrator
> precision, LaTeX, live data and an LLM hook.

## Design philosophy

ComboDeck is a **modern graphic-design and communication tool whose content keeps up with the work
behind it**. A slide is not a static picture pasted in once: its figures, tables, numbers and LaTeX
snippets stay bound to their sources and adjust as new figures, data and results arrive. Clean,
conventional hooks let scripts and LLMs (Claude and similar) generate and update figures or whole
slides as naturally as a person editing in the UI.

## 1. What this is

A single-user, Linux-first slide editor for academic talks in math, ML, data science and
operations research. It combines:

- **PowerPoint's familiarity**: slide-deck layout, ribbon, Word-like text editing, edit-and-present.
- **Introductory Illustrator's precision**: exact transforms, stroke widths, layers, opacity.
- **Native TeX math**: real TeX syntax wherever text appears, with an optional full LaTeX install.
- **Live objects**: figures, tables and LaTeX snippets bound to files that refresh as the files change.
- **A script/LLM hook**: a plain-text file format, a Python SDK and an MCP server, so scripts and
  Claude can build figures and whole slides.

## 2. Guiding principles

1. **Precision and intuitiveness, not depth.** Rudimentary graphic design only. No deep Illustrator
   toolset, no Microsoft-style ecosystem.
2. **Familiar first.** The UI follows PowerPoint (ribbon: Home / Insert / Design) and introductory
   Illustrator (properties/transform panel, layers). Surprise is a bug.
3. **Math is first-class.** TeX works in every text box and table cell; one TeX environment per project.
4. **Files are the API.** The deck is human-readable, diffable text. Anything the UI can do, a script
   can do through the same named commands.
5. **Single user, local only.** No accounts, cloud, sync or collaboration.
6. **Good enough for me beats general-purpose.** Features earn their place by being used in real talks.

## 3. Non-goals (for now)

- pptx **import** (dropped permanently unless needs change).
- pptx / Google Slides **export** — deferred to Phase 3 (see §6.12). PDF is the sharing format until then.
- Real-time collaboration and line-by-line revision tracking (git covers revisions). Comments and
  grouped change review arrive with the Review tab and AI features (§6.11, decision 0050).
- A designed keyboard-shortcut scheme (deferred; the command registry makes it cheap later).
- A separate "meeting mode" — normal edit mode is used during screen-shared meetings.
- Animations and transitions beyond parent/child slide stepping.
- ODP export, Google Slides API integration.

## 4. Primary use cases

1. Build a 20–40 slide conference or seminar talk with heavy inline and display math.
2. Group meetings: screen-share the deck in edit mode and type notes onto slides live.
3. Slides whose figures and tables update as experiments run (trials finish, CSVs grow).
4. Reuse a paper's macros, bibliography, algorithms and figures without copy-paste.
5. Ask Claude (or a script) to generate a figure, a table or a full slide into the open deck.
6. Posters (A0, 48×36 in) via custom slide size.
7. Laser-cut drawings with exact stroke widths in mm.

## 5. Platform and quality targets

| Item | Target |
|---|---|
| OS | Linux (x86_64) first; Windows works as a side effect of the stack |
| Typing latency | No visible lag in text boxes on a 100-slide deck |
| Inline math (MathJax) | Rendered within ~100 ms of closing the expression |
| Full-LaTeX objects | Compile asynchronously; UI never blocks; previous render stays visible |
| Live image refresh | Visible within ~1 s of the file being written |
| Deck open | Under ~2 s for 100 slides |
| Geometry precision | Stored as float64; exact to 0.001 mm in any document unit |

## 6. Functional requirements

Priorities: **P0** prototype · **P1** usable for real talks · **P2** Illustrator depth and advanced
live objects · **P3** later / stretch. Phase mapping is in `PLAN.md`; §6.13 revises it after the Phase 1 sandbox.

### 6.1 Deck and slides

| Feature | Pri |
|---|---|
| New slide, duplicate, delete, reorder via thumbnail sidebar | P0 |
| Slide size: 16:9, 4:3, custom (any unit) | P0 |
| Slide size presets for posters (A0, A1, 48×36 in, 36×24 in) | P1 |
| **Parent/child slides**: a child shows its parent's objects as a locked base layer and adds its own; editing the parent updates all descendants; presenting steps through the chain (beamer `\pause`) | P1 |
| Child may hide individual inherited objects (beamer `\only`) | P1 |
| **Hidden parents** as masters: header/footer, slide numbers, preset text-box layouts (placeholders the child fills) | P1 |
| Presentation mode: full screen, next/previous, steps through children, slide counter | P0 |
| Presenter view (notes with math, timer, next slide) | P2 |

### 6.2 Text (hybrid engine)

Ordinary text is **rich text** (Word-like editing model). Markdown is an **input shortcut**, not the
storage format. Content that needs real LaTeX goes in a **LaTeX box** (§6.3).

| Feature | Pri |
|---|---|
| Text box: click anywhere and type; Word-like selection, cut/copy/paste, undo | P0 |
| Character: font family, size, bold, italic, underline, color, highlight, super/subscript | P0 |
| Paragraph: left/center/right/justify, line spacing, space before/after | P0 |
| Bullets and numbering, list levels, **custom bullet indent and hanging margin** | P0 |
| Box: internal margins, vertical alignment, autofit (off / shrink text / grow box) | P1 |
| Markdown input rules: `- ` bullet, `1. ` numbered, `**bold**`, `*italic*`, `` `code` `` | P0 |
| Paste Markdown and convert it to rich text | P1 |
| **Inline math**: text typed between single dollar signs becomes a MathJax node on closing | P0 |
| **Display math**: double dollar signs, or Insert → Equation | P0 |
| Click a math node → popover with TeX source and live preview | P0 |
| Per-equation fallback: "render with full LaTeX" when MathJax fails or on request | P1 |
| Styled block presets: theorem, definition, lemma, proof, algorithm, code (syntax-highlighted) | P1 |
| Citations: `\cite{key}` → short footer citation from the project `.bib` | P1 |

### 6.3 LaTeX box

| Feature | Pri |
|---|---|
| Object holding LaTeX source, compiled with the project preamble and engine; source editor with preview | P1 |
| Rendered to vector (PDF → SVG), cropped, scaled into the box; cached by content hash | P1 |
| Errors shown inline with the LaTeX log excerpt; last good render kept | P1 |

### 6.4 Project TeX environment

One environment per project, shared by MathJax, LaTeX boxes, live LaTeX floats and citations.
Configured in `project.toml` (auto-detected when the deck sits in or next to a paper folder).

```toml
tex_root   = "../paper/main.tex"        # floats and numbering (.aux) come from here
preamble   = ["../paper/macros.tex"]    # \newcommand, \DeclareMathOperator, ...
bib        = ["../paper/refs.bib"]
engine     = "lualatex"                 # pdflatex | xelatex | lualatex
cite_style = "author-year-footer"       # any CSL style
shell_escape = false                    # needed for minted
```

| Feature | Pri |
|---|---|
| MathJax loads the macro definitions it understands from `preamble` | P1 |
| Full-LaTeX objects use the whole preamble and the configured engine | P1 |
| Citations formatted in-app (bib parser + CSL), no LaTeX run needed | P1 |
| "References" live object listing every key cited in the deck | P1 |
| Inline macro support in MathJax without a project file (deck-level macros) | P0 |

### 6.5 Shapes and drawing

| Feature | Pri |
|---|---|
| Rectangle (with corner radius), ellipse/circle, line, line with arrow caps | P0 |
| Polygon (n-gon and click-to-place), block arrow shape | P1 |
| Scribble (freehand, smoothed) | P1 |
| Connectors: straight and **elbow**, snapping to shape anchor points, re-routing when shapes move | P1 |
| **Corner rounding on every polygon vertex** (per-vertex radius, live, editable) | P1 |
| Fill: solid color | P0 |
| Stroke: color, **exact width in any unit**, dash pattern, caps, joins | P0 |
| Opacity (object-level) | P0 |
| Color picker: hex / RGB / HSL, eyedropper, document swatches | P1 |

### 6.6 Precision and arrangement

| Feature | Pri |
|---|---|
| **Transform panel**: X, Y, W, H, rotation with a **9-point reference picker** (corners, midpoints, center) | P0 |
| Lock aspect ratio | P0 |
| **Document units** (mm, cm, in, pt, px) | P0 |
| **Custom nudge increment** for arrow-key moves | P1 |
| Align and distribute (to selection or slide) | P0 |
| Group / ungroup; bring to front / forward / backward / to back | P0 |
| Rotation handle and rotate tool | P0 |
| Snapping: slide edges and centers, other objects, guides, grid | P1 |
| **Layers panel** per slide: rename, reorder, show/hide, lock | P1 |
| Edit locks: an object can be locked against moving, or marked *human-owned* (scripts/agents may not change it) | P1 |

### 6.7 Images

| Feature | Pri |
|---|---|
| Insert picture: PNG, JPG, SVG | P0 |
| Insert PDF figure (first page or chosen page, vector) | P1 |
| Crop (handles plus numeric) | P1 |
| **Mask**: clip image (or any group) to any shape | P1 |
| Advanced masks (opacity masks, inverted) | P2 |

### 6.8 Tables

| Feature | Pri |
|---|---|
| Insert table (rows × cols); add/remove rows and columns; column widths | P1 |
| Rich text and math in cells | P1 |
| Merge / split cells | P1 |
| Table style: header row bold, first column, banded rows, border presets, **booktabs** preset | P1 |
| Per-column alignment, including decimal alignment | P1 |

### 6.9 Live objects

**Shared behaviour (all live objects)**

- Source path stored **relative to the deck**.
- Refresh triggers: manual button, file watcher (on by default), API/SDK call.
- Debounce file events (~250 ms); if the file fails to decode (half-written), keep the last render and retry.
- **Stale / missing badge** when the source changed but failed to render, or no longer exists.
- **Snapshot** of the last good render stored in the deck so it opens on another machine.
- Provenance on hover: path, modified time, content hash.
- **Freeze** (stop refreshing; keep the snapshot) and **convert to static object**.

| Object | Behaviour | Pri |
|---|---|---|
| **Live image** | Rectangle + image path (PNG, JPG, SVG). Image scaled as large as possible without exceeding the rectangle, aspect preserved, centered. | **P0** |
| Live image, extended | PDF sources; alignment setting; fill/cover mode; any shape as the clip | P1–P2 |
| **Live table** | CSV → formatted table (spec below) | P1 |
| **Live LaTeX float** | A `figure`, `table`, `algorithm`, code listing or marked region from `tex_root`, compiled with the paper's preamble (spec below) | P2 |
| References | Bibliography of every cited key | P1 |
| Live value | Field in text such as `{{results.json#/test/acc \| .2%}}` | P2 |
| ~~Live script~~ | **Dropped** in the v1 security review (2026-12-28): a deck could run commands. Live images just follow the file at their path; the user's own pipeline writes it (decision 0025). | — |

**Live table spec**

- Data: path, delimiter, encoding; choose / reorder / rename columns; sort and filter rows (e.g. top-k by a column); missing-value display.
- **All settings keyed by column name**, never by position, so new columns from later runs don't shift formatting.
- Number formats per column: decimals, percent, scientific, thousands separator.
- **Mean/std merge**: paired columns (`acc_mean`, `acc_std`) rendered as one cell, e.g. 0.91 ± 0.02, matching precision.
- **Best per column**: bold the max or min (chosen per column), optionally underline the second best.
- Optional per-column color scale.
- Style: same options as static tables (§6.8), including booktabs; headers may contain math.
- Fit: shrink font to fit, or fixed font with an overflow warning.
- Later formats: TSV, JSON (P2); Parquet (P3).

**Live LaTeX float spec**

- Target by `\label` (e.g. `alg:sgd`) or by a marked region:
  ```latex
  % combodeck:begin ablation-table
  ...
  % combodeck:end
  ```
- Compile standalone with the paper's document class and preamble, in the paper's directory
  (so `\includegraphics` paths resolve); crop; convert to SVG; cache by hash.
- Read the paper's `.aux` so numbering and `\ref`s match the paper.
- Options: caption on/off; size mode = *paper width scaled to fit* or *rewrap at box width*.
- **Unwrap**: if the float is just `\includegraphics{file}`, offer to replace it with a live image of
  that file and a normal text caption.
- Recompiles when the `.tex` (or its inputs) change.

### 6.10 Illustrator depth

| Feature | Pri |
|---|---|
| Gradients: linear and radial, on-canvas gradient editor | P2 |
| Pathfinder: unite, subtract, intersect, exclude | P2 |
| Outline stroke (stroke → filled path); text to outlines | P2 |
| Repeat / tile: linear and grid repeat with exact spacing | P2 |
| Recolor: remap document colors (swap one color for another everywhere, or within a selection) | P2 |
| Image trace (bitmap → vector) | P3 |

### 6.11 Scripting and LLM hook

| Feature | Pri |
|---|---|
| Deck format is documented, human-readable JSON with a published JSON Schema | P0 |
| App hot-reloads when deck files change on disk | P0 |
| Every UI action is a named command (also the basis for future keyboard shortcuts) | P0 |
| CLI: `combodeck export`, `combodeck refresh`, `combodeck render --png` | P0 |
| Python SDK (works offline on deck files, or live against the running app) | P1 |
| SDK accepts Markdown (+ attributes) for text and converts it to rich text | P1 |
| Local API (localhost only) to the running app: run commands, query selection | P1 |
| MCP server wrapping the local API: list/get slides as **structure + rendered PNG**, add/update objects, refresh live objects, read the current selection | P1 |
| `check` (lint): text overflow, off-slide objects, too-small text in figures, mixed fonts, low contrast | P1 |
| Edit locks honoured by SDK/MCP (human-owned objects are read-only to agents) | P1 |
| Size-aware figures: SDK call returns a live object's box size in inches for the plotting script | P2 |
| Theme → `.mplstyle` export so figures match slide fonts and colors | P2 |
| Review tab: comments pinned to objects, a point or a rectangle; never shown in the show or exports | P1 |
| Change sets: Track Changes, Keep, Revert, Compare; History of past change sets | P1 |
| AI features, off by default and turned on per deck with a disclosure; the local API runs only while they are on | P1 |
| Terminal tab running the user's own AI assistant (presets and a custom command), connected through MCP; no installs or sign-in handling | P1 |
| Ask AI about Slide, Selection or Comment; Auto-submit Prompts off by default; AI comments with Keep and Revert; snapshots of the deck folder's files | P1 |

### 6.12 Export

| Format | Notes | Pri |
|---|---|---|
| **PDF** | Vector, one page per slide (children flattened), selectable text | P0 |
| PNG per slide | Any DPI | P1 |
| **SVG / DXF** | Laser-cut presets: exact mm, hairline stroke option, text to outlines | P2 |
| Self-contained HTML | Single file, viewable in any browser | P3 |
| **pptx, export only** | The one editable format; Google Slides and Keynote import it. Tier 1: one picture per slide. Tier 2: native text boxes, shapes and tables; math and live objects as SVG pictures with PNG fallback and LaTeX source in alt text | P3 |
| Beamer `.tex` | Lossy; `\pause` from parent/child chains | P3 |

### 6.13 Additions after the Phase 1 sandbox (2026-12-25)

These come from trying Phase 1 in a sandbox. `PLAN.md` maps each to a milestone; where they overlap
an earlier row, this table wins.

| Feature | Phase |
|---|---|
| Shape adjustment handles (block arrow head/stem, polygon), rounding handle on every corner and freeform kink | 2 |
| Bézier pen tool; repeat last transform; group isolation mode; measure tool | 2 |
| Text autofit: shrink on overflow, or fit text to the box (computed when editing, stored in the file) | 2 |
| Automatic display equations (an equation alone in its paragraph), with an inline override | 2 |
| Theme linked from a file or embedded in the deck, switchable | 2 |
| Build steps that restyle inherited objects (alert a term); numbered equations and cross-references; sections and an agenda slide | 2 |
| Markdown structures (pipe tables, code fences, callouts) and speaker notes | 2 |
| Named object styles in the theme; symbols (reusable objects) | 2 |
| **Data merge**: a template slide with `{{field}}` placeholders plus a CSV makes one child slide per row; print sheets with bleed and crop marks | 2 |
| Video and animated GIF | 2 |
| Presenting tools: presenter view, go to slide, blackout, pen, laser pointer, drag-a-rectangle highlight | 3 |
| Keyboard-shortcut scheme; visual and wording pass over the whole app | 3 |
| Installers: AppImage, `.deb`, desktop entry | 3.5 |
| Markdown talk draft and export; backup slides with return links; morph | 4 (stretch) |
| Inline icons in text (mana-style symbols in card rules text, typed by name) | 4 (expected about 2027-12) |

## 7. File format (summary)

A deck is a folder bundle, so it diffs cleanly in git and LLMs can edit it with ordinary file tools:

```
talk.combodeck/
  deck.json          # deck settings, units, slide order, parent relationships, styles
  project.toml       # optional; TeX environment (or found in a parent directory)
  slides/<id>.json   # one file per slide; objects have stable ids and optional names
  assets/            # embedded images and fonts
  snapshots/         # last good render of each live object (kept, for portability)
  cache/             # rendered math and LaTeX (safe to delete; git-ignore)
```

The app saves a deck as one file (`.cdh`), the folder above zipped (decision 0044); the folder form
is for Git and scripts.

## 8. Success criteria

- **Phase 0**: I give a real group-meeting talk (≥10 slides, math, one live figure) made only in ComboDeck.
- **Phase 1**: I give a conference talk made only in ComboDeck and don't open PowerPoint for it.
- **Complete**: after Phase 3 (aesthetic and polish) and Phase 3.5 (installers); Phase 4 is stretch.
- **Ongoing**: Claude can add a correct, well-placed slide with a figure and an equation from one
  prompt, checking its own work through the rendered PNG and `check`.
