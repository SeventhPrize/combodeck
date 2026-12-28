# ComboDeck — Implementation Plan

Companion to `SCOPE.md` (what and why). This file covers how and in what order.

Every technical choice below serves the design philosophy in `SCOPE.md`: a modern
graphic-design and communication tool whose content adjusts automatically to new figures and data,
with clean hooks for scripts and LLMs.

## 1. Architecture

```
┌────────────────────────── Electron app ──────────────────────────┐
│ Renderer (React UI)                                              │
│   ribbon · slide sidebar · canvas (SVG) · text boxes (TipTap)    │
│   properties/transform panel · layers panel                      │
│                    │ dispatches named commands                   │
│                    ▼                                             │
│   @combodeck/core: document model · commands · undo · geometry   │
│                    │ patches                                     │
│ Main process ──────┼──────────────────────────────────────────── │
│   deck I/O + hot reload · file watchers (live objects)           │
│   LaTeX runner (latexmk → PDF → SVG) · PDF export                │
│   local API (localhost only) ◄── CLI / Python SDK / MCP server   │
└──────────────────────────────────────────────────────────────────┘
```

**Rules that keep it simple**

- **One source of truth for logic.** The document model, schema, commands, geometry and
  Markdown↔rich-text conversion live in `@combodeck/core` (TypeScript, no DOM). The app, the CLI
  and the MCP server all use it. The Python SDK is a thin client and never re-implements logic.
- **Everything is a command.** Ribbon buttons, the properties panel, the local API, the CLI and the
  MCP server all dispatch the same named commands (`shape.setFill`, `slide.add`, `live.refresh`…).
  Undo, scripting and future keyboard shortcuts all come from this one registry.
- **Undo via patches.** Commands produce Immer patches; undo applies the inverse. Patches are also
  what hot reload and the local API stream.
- **Canonical units.** Geometry is stored in points (1/72 in) as float64; the UI converts to the
  document unit. The 9-point reference picker is a view concern only.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Shell | Electron + electron-vite + TypeScript | Bundled Chromium = identical rendering everywhere and vector `printToPDF`; avoids WebKitGTK quirks on Linux |
| UI | React | Largest ecosystem, TipTap bindings, and the framework LLM coding help is best at |
| State | Immer (document) + Zustand (UI state) | Patches for undo and sync; small API |
| Schema | Zod → generated JSON Schema | Validates decks; schema is published for the SDK and LLMs |
| Canvas | SVG | Exact geometry; direct export path to PDF / SVG / DXF |
| Rich text | TipTap (ProseMirror) | Word-like editing, input rules for Markdown shortcuts, custom nodes for math |
| Math | MathJax, SVG output | No TeX install needed; vector; MathML available for later pptx export |
| Full LaTeX | System TeX Live via `latexmk`; `dvisvgm` or `pdftocairo` for SVG | Real packages, TikZ, the paper's preamble |
| PDF figures | pdf.js | Render PDF sources for live images |
| File watching | chokidar | Mature, cross-platform |
| CSV | Papa Parse | Robust CSV parsing |
| Citations | citation-js + CSL styles | Instant formatting without a LaTeX run |
| Freehand | perfect-freehand | Smooth scribble strokes |
| Path booleans / offsets (P2) | Paper.js (or Clipper2-wasm) | Pathfinder and outline stroke |
| MCP server | Official TypeScript MCP SDK, stdio | Same language as core; launched as `combodeck mcp` |
| Python SDK | Small pure-Python package (`httpx` + generated pydantic models) | Familiar to the domain; thin client of the local API and CLI |
| Tests | Vitest · Playwright (Electron) · pixelmatch golden images · pytest | See §6 |
| Packaging | AppImage first (deb later) via electron-builder | Simplest single-file Linux install |

## 3. Repository layout

```
combodeck/
  packages/
    core/        document model, Zod schema, commands, undo, geometry, units,
                 markdown↔rich-text, CSV table formatting (no DOM)
    render/      slide → SVG/HTML renderer shared by app, export and CLI
    app/         Electron main + renderer (React UI, canvas, editors, ribbon)
    cli/         `combodeck` command: export · refresh · render · apply · check · mcp
  python/
    combodeck/   thin Python SDK
  docs/
    format.md    deck bundle format and schema reference
    commands.md  command registry reference (generated)
    decisions/   short decision records from spikes
  examples/
    demo.combodeck/   example deck used by tests and docs
  notes/
    SCOPE.md     what and why
    PLAN.md      how and in what order
  CLAUDE.md      architecture and conventions for Claude Code
```

pnpm workspaces; one `pnpm test` at the root runs everything except Playwright.

## 4. Milestones

Each milestone ends with a demo on the example deck and passing tests. Effort is rough, in
focused working days with Claude Code doing most of the typing.

### Phase 0 — Prototype (~3–4 weeks)

**M0 · Spikes (de-risk first, ~1 week).** Throwaway code; each ends with a note in `docs/decisions/`.

| Spike | Question to answer | Pass condition |
|---|---|---|
| S1 Text in canvas | TipTap editor as an HTML overlay vs `foreignObject`, inside a zoomed and rotated canvas | Caret and selection accurate at 37% and 300% zoom and at 30° rotation; PDF export keeps text selectable and vector |
| S2 Math node | Inline MathJax node inside TipTap | Correct baseline alignment; popover edit with live preview; deck macros applied; under ~100 ms per expression |
| S3 Live image | Watcher, debounce, half-written files | A matplotlib loop saving every 0.5 s never shows a broken image; refresh within ~1 s |
| S4 PDF export | Multi-page PDF with per-deck page size | Page size exact to 0.01 mm; shapes vector; fonts embedded |

**M1 · Skeleton.** *(done: see `docs/decisions/0005` and `packages/app/e2e/m1-skeleton.test.mjs`)*
electron-vite app; Zod schema; deck bundle load/save; slide sidebar
(add/duplicate/delete/reorder); canvas with zoom and pan; selection; command registry; undo/redo;
ribbon shell (Home / Insert / Design); hot reload on external file change.
*Done when:* a deck edited by hand in a text editor updates in the open app.

**M2 · Shapes and precision.** *(done: decision 0006, `packages/app/e2e/m2-shapes.test.mjs`; PDF
export landed here too)* Rectangle (corner radius), ellipse, line, arrow line; move, resize,
rotate handles; transform panel with 9-point reference and document units; fill, stroke (exact
width, dash, caps, joins), opacity; z-order; group/ungroup; align/distribute; slide size setting.
*Done when:* a 25.4 mm × 10 mm rectangle with a 0.1 mm stroke measures exactly that in exported PDF.

**M3 · Text.** *(done: decision 0007, `packages/app/e2e/m3-text.test.mjs`.)* TipTap text boxes; Home-ribbon character and paragraph formatting; bullets and
numbering with custom indent/hanging margin; Markdown input rules; inline and display math with
the source popover; deck-level macros.
*Done when:* a slide of bulleted text with mixed inline math is built without touching a keyboard
shortcut, and looks right in PDF.

**M4 · Live image.** *(done: decision 0008, `packages/app/e2e/m4-live.test.mjs`.)* Live rectangle per SCOPE §6.9 (PNG/JPG/SVG, contain-fit, centered); manual,
watcher and API refresh; stale/missing badge; snapshot in the bundle; freeze; convert to static.
*Done when:* S3's matplotlib loop drives a live figure in the app with no glitches.

**M5 · Present and export.** *(done: decision 0009, `packages/app/e2e/m5-present.test.mjs`.)* Presentation mode (full screen, next/prev, counter); PDF export of
all slides (done in M2); PNG export per slide.

**M6 · Hook v0.** *(done: decision 0010, `docs/format.md`, `packages/app/e2e/m6-hook.test.mjs`.)* Published JSON Schema; `docs/format.md`; CLI `export`, `refresh`, `render --png`,
`apply` (apply a JSON list of commands to a deck offline).
*Done when:* Claude Code adds a slide with a figure and an equation by editing the bundle (or via
`apply`), and the open app shows it.

**Phase 0 exit:** a real group-meeting talk (≥10 slides, math, one live figure) made only in ComboDeck.

**M6.5 · Feedback from first use (before M7).** *(done: decision 0011,
`packages/app/e2e/m65-feedback.test.mjs`, `pnpm smoke:dev`.)* From the user's sandbox trial,
2026-12-24.
- *Bugs:* MathJax glyphs from dynamic font files (`\mathbb`, `\mathcal`, `\mathfrak`) never render
  in dev mode (Vite pre-bundles a second copy of the font; exclude it from `optimizeDeps`) — add a
  dev-mode test; leftover `$…$` text converts when leaving the text box; arrowing into an equation
  opens its TeX (Enter on a selected equation too); dragging on the canvas selects nearby text.
- *Editing:* undo/redo buttons (quick access, top left); object cut/copy/paste/duplicate, across
  slides; pasting text with nothing in edit makes a text box (Markdown and `$…$` convert); drag in
  or paste images (offer a live picture for files on disk).
- *Saving:* autosave toggle and a Save button.
- *Text and shapes:* font size up/down (Ctrl+Shift+> / <); new text boxes default to *not*
  resizing to fit; one rectangle type with an on-canvas corner-radius handle (drop Rounded
  Rectangle); text inside rectangles and ellipses, as in PowerPoint.
- *Design:* deck palette (theme colours plus default fill, stroke and text colours for new
  objects), **in a theme file shared by the project's decks and figure scripts** (fonts too;
  `combodeck theme --mplstyle` for matplotlib); smart guides showing alignment with other objects
  and the slide (snapping, from M10). The colour grid of theme, standard and in-deck colours came
  along with the palette (from M10).
- *Left for M10:* regular polygon (n-gon); open polyline with click-to-add vertices (new).
  *Gradients* stay P2. *Ribbon layout* gets a pass once Phase 1 features land.

### Phase 1 — Usable for real talks (~2–3 months part-time)

- **M7 · Slide inheritance.** *(done: decision 0012, `packages/app/e2e/m7-inherit.test.mjs`.)* Parent/child slides; hide-inherited-object; hidden parents as masters
  (header/footer, slide number, placeholder layouts); presentation steps through children; PDF
  flattens children.
- **M8 · Tables.** *(done: decision 0013, `packages/app/e2e/m8-tables.test.mjs`.)* Static tables (rich text and math in cells, merge/split, column widths, styles
  incl. booktabs, decimal alignment); **live table** per SCOPE §6.9.
- **M9 · TeX environment.** *(done: decision 0014, `packages/app/e2e/m9-tex.test.mjs`.)* `project.toml` discovery; MathJax macro loading from the preamble;
  LaTeX box (async compile, cache, inline errors); per-equation full-LaTeX fallback; citations and
  references object; styled block presets.
- **M10 · Drawing and images.** *(done: decision 0015, `packages/app/e2e/m10-drawing.test.mjs`.)* Polygon, block arrow, scribble, per-vertex corner rounding; straight
  and elbow connectors snapping to anchors; image crop and shape masks; PDF figures; eyedropper (the
  swatch picker landed in M6.5); user guides and grid (object/slide smart guides landed in M6.5); custom nudge increment; poster size presets.
- **M11 · Layers and locks.** *(done: decision 0016, `packages/app/e2e/m11-layers.test.mjs`.)* Layers panel; object locks; human-owned vs agent-writable flag.
- **M12 · Agent integration.** *(done: decision 0017, `packages/app/e2e/m12-api.test.mjs`, `python/tests`.)* Local API; Python SDK (live + offline via CLI); Markdown-in for
  text; MCP server (`list_slides`, `get_slide` with rendered PNG, `apply_commands`,
  `refresh_live`, `get_selection`, `check`); `check` lint rules.

**Phase 1 exit:** a conference talk made only in ComboDeck, plus one slide fully generated by Claude
through MCP that needed no manual fixing.

### Phase 2 — Depth (revised 2026-12-25 after the Phase 1 sandbox)

- **M13 · Feedback batch and loose ends.** *(done: decision 0018,
  `packages/app/e2e/m13-feedback.test.mjs`, `packages/app/e2e/golden.test.mjs`.)* Drawing tools preview while dragging; tables, code,
  references and LaTeX boxes drag like other objects; the Insert Table menu sits above the panels;
  closed paths (block arrows, polygons, freeforms) hold text; dropping a web image downloads it into
  the deck; table vertical rules (setting plus per-column edges) and column resizing by dragging;
  new child slides go after their siblings; "Hidden" badge and parent marker in the slide list;
  clearer macros and Layers text; orphaned snapshots removed; golden-image tests; CI checked on Linux.
- **M14 · Shapes and precision.** *(done: decision 0019, `packages/app/e2e/m14-shapes.test.mjs`.)*
  Parametric block arrow and polygon with adjustment handles;
  rounding handles on every corner and freeform kink; Bézier pen tool; repeat last transform
  (Ctrl+D); repeat/tile; group isolation mode; measure tool.
- **M15 · Text and math.** *(done: decision 0020, `packages/app/e2e/m15-text.test.mjs`.)* Resize text to fit the box (shrink on overflow / fit); automatic display
  equations; Markdown paste in the app; theme link or embed (decision record); picture cover mode.
- **M16 · Beamer and TeX.** *(done: decision 0021, `packages/app/e2e/m16-beamer.test.mjs`.)* Build steps that restyle inherited objects (alert a term on a step);
  numbered equations with `\tag`, `\label`/`\ref`/`\eqref` across slides; sections with an agenda
  slide and a section footer field; CSL citation styles and `\cite[p. 3]{key}`.
- **M17 · Markdown structures and speaker notes.** *(done: decision 0022, `packages/app/e2e/m17-markdown.test.mjs`.)* Pipe tables → tables, fenced code → code,
  callouts (`> [!theorem]`) → styled blocks, wherever Markdown is accepted; speaker notes per slide.
- **M18 · Named styles and symbols.** *(done: decision 0023, `packages/app/e2e/m18-styles.test.mjs`.)* Named object styles in `theme.json` (blocks and code take
  theme colours); symbols: a reusable object whose instances update with it and may override text.
- **M19 · Data merge (nanDeck-style).** *(done: decision 0024, `packages/app/e2e/m19-merge.test.mjs`.)* A template slide with `{{field}}` placeholders and a linked
  CSV/TSV makes one child slide per row (key column keeps ids; copies column; `{{#}}`/`{{##}}`
  counters; empty fields can hide objects); print-sheet export (N-up, gap, bleed, crop marks).
- **M20 · Live data depth.** *(done: decision 0025, `packages/app/e2e/m20-live.test.mjs`.)* Live value fields; live script with size-aware env vars; live LaTeX
  float; TSV/JSON live tables.
- **M21 · Media.** *(done: decision 0026, `packages/app/e2e/m21-media.test.mjs`.)* Video and animated GIF on slides (play in the show; export uses a chosen frame).
- **M22 · Illustrator depth.** *(done: decision 0027, `packages/app/e2e/m22-illustrator.test.mjs`.)* Gradients; pathfinder; outline stroke; text to outlines; recolor;
  advanced masks.
- **M23 · SVG/DXF laser-cut export.** *(done: decision 0028, `packages/app/e2e/m23-cut.test.mjs`.)* Exact mm, hairline option,
  text as outlines, one layer per colour.
- **M24 · Phase 2 sandbox feedback.** *(done: decision 0029.)* Fixes from the hands-on deck: panel
  fields that covered their labels, an equation alone on its line, the font-size box, dragging
  inside an isolated group, the block arrow's rounding handle, the Repeat dialog, the measure
  readout, the inherited-objects list. A second round: butt-only rounding on block arrows, fills
  and outlines that come back in their old color, a compact position grid with angle presets, and
  wrapping tool hints. New: regular polygons and stars, No fill as a fill type, one
  color picker everywhere (recent colors, theme dialog), a citation style menu with IEEE, MLA,
  Chicago, ACM and Nature added, Child Slide making siblings with Promote/Demote (Shift+Tab/Tab),
  resizable slide list, panel and notes, a steady ribbon height, installed fonts in the font menu,
  collapsible panel sections, and a measure tool that gives a shape's area and perimeter or a
  line's length. `THIRD_PARTY_NOTICES.md` lists every outside work and its license.

### Phase 3 — Aesthetic and polish (the project is complete after Phases 3 and 3.5)

Order agreed with the user (2026-12-25): the features first, then a review deck, then the user's own
aesthetic review. pptx export and the user guide wait until after that review.

- **M25 · Keyboard scheme.** *(done: decision 0030.)* One shortcut table drives the key handling,
  the text editor, the slide list, ribbon tooltips, a reference card (F1) and a command palette
  (Ctrl+Shift+P). New: Ctrl+T / Ctrl+Shift+T for new and child slides, Alt+←/→ and Page Up/Down
  between slides, Tab through objects, copy and paste look, Ctrl+drag copies, rotation on Alt+</>,
  z-order on Ctrl+[ and ], tool letters with nothing selected, text keys (align, strike, sub- and
  superscript, lists, equation, citation, clear formatting), show or hide guides. The slide show
  keeps only next, previous and Escape.
- **M26 · Presenting tools.** *(done: decision 0031.)* Presenter view (notes with math, timer, next slide), pen, laser
  pointer, normal arrow, a rectangle highlight dragged with the mouse, erase all ink. No blackout or
  go-to-number keys (the user keeps the show's controls minimal).
- **M27 · Performance** on a 100-slide deck. *(done: decision 0033; `pnpm perf`.)*
- **M28 · Starter layouts.** *(done: decision 0032.)* Blank; title at the top; title and body; title and two columns; title and
  three columns. The TeX field strips stray `$…$` delimiters.
  Later (decision 0045): the deck's own layouts, saved from a slide (Save Slide as Layout) and
  listed under the starter ones; each new slide starts as a copy, optionally with prompts.
- **M29 · Review deck.** *(done: `pnpm sandbox 3`.)* A hands-on deck that walks through every ribbon tab, menu, picker and dialog,
  one area per slide, for the user's aesthetic review.

After Phase 3: the user's aesthetic review (the visual pass: ribbon layout, icons, spacing, dialogs,
UI strings, error messages, empty states), then the user guide and pptx export tier 1 (one picture
per slide, notes kept).

The aesthetic review (from the review deck's notes, 2026-12-26), in this order:

- **M30 · Ribbon redesign.** *(five rounds: decisions 0034 and 0035.)* No File tab or menu bar: Save ▾, the
  clipboard and Present ▾ live in the header. Tabs Home, Draw, Insert, View, plus Table while a
  table is selected.
  Second round: the export dialogs (PDF…, Images…, Vector File…, Print Sheet…), Find and Replace
  (Ctrl+F, Ctrl+H), Keep spacing for Align. Third round: Save/Export ▾ with AutoSave inside, Format
  Painter, Find ▾ in the header, Effects ▾, vertical alignment, Header and Footer (decision 0035),
  the Table tab always shown, row heights by dragging, panes that close to a bar, print-sheet
  columns and rows and crop-mark styles. Fourth round: Inherit ▾ in place of Child and masters,
  Spacing ▾, the table groups folded into Insert, Escape to the slide list, no "…" on labels.
  Fifth round: tabs by purpose (Home slides and words, Insert media, Draw everything
  Illustrator-like, View with Units), the Table tab only while a table is selected, paragraph
  space before and after, justified table cells. Sixth round: one up/down/▾ style in Spacing ▾,
  Table between Pictures and Math in Insert, the shapes on a five-column grid, and yellow handles
  on ovals for rings, pie slices and thick arcs (decision 0037). Seventh round: a denser Draw tab
  (Path, Transform with rotation and flips, Size; decision 0034) and flips as a setting (decision
  0038).
- **Adaptive ribbon** (safeguard, later): when the window is too narrow for a tab, fold its
  rightmost groups one at a time into a single dropdown button each, as PowerPoint does, so the
  ribbon never needs a horizontal scrollbar. Draw fits at about 1250 px today.
  Tests wait until the look is agreed, then run in one go.
- **M31 · Panel redesign** (the Format and Layers panels), after the ribbon.
- The rest of the review's notes (bugs, slide-show ink, color pickers, small fixes). *(Ellipse
  handles for rings and slices landed in M30, decision 0037.)*

### Phase 3.5 — Installers

AppImage and `.deb` builds (CI on tagged releases), desktop entry, application icon, opening
`*.combodeck` folders from the file manager.

- **License files in every installer**: follow the checklist in decision 0048 (our LICENSE and
  NOTICE, `third-party-licenses.txt`, Electron's notices, main-process packages with their own
  license files). A test on the built installer should check they are there.

- **Finish the launcher** (decision 0036; `.cdh` became the deck file in decision 0044).
  Maybe later: open a large `.cdh` without unpacking every file first. Start faster: no rebuild check on launch, a packaged app instead of `electron.cmd`,
  New and Open windows that do not start a second cold app. Replace the Windows scripts with the
  installers' shortcuts and file associations, on Linux too (`.cdh` MIME type, desktop entry).
- **Storage housekeeping**, a few seconds after the app starts:
  - delete `.cdh` working folders (`<user data>/portable/`) unused for a week and not open elsewhere;
  - cap the Chromium web cache (`--disk-cache-size`, about 50 MB) and clear it and the code cache
    when they pass that (now about 500 MB, mostly from `pnpm dev`);
  - delete `combodeck-*` folders in the temp folder older than a day (left by tests and probes);
  - keep any future log files to the last few runs.

### Review and AI features (planned 2026-12-28; decision 0050)

The last major feature: a Review ribbon tab with comments and tracked changes, and AI features that
connect a terminal AI assistant (Claude Code first, any MCP-capable one) to the deck. AI is off by
default and turned on per deck with a disclosure. No installs, downloads or sign-in handling.
Show each ribbon and panel layout in chat before building it.

- **M32 · Comments and the Review tab.** Comments pinned to objects, a point or a dragged rectangle;
  a Comments tab in the right panel; never shown in the show or exports; Check Deck moves to Review.
- **M33 · Change sets.** Track Changes and New Change group edits; Keep, Revert (inverse patches,
  warning on overlapping later edits), Compare; open change sets live in the deck.
- **M34 · AI switch and Terminal tab.** Per-deck consent (remembered in settings, not the deck); the
  local API runs only while AI is on, with the token file only under "Allow outside programs to
  connect"; Terminal tab (`node-pty`) in the deck's folder; AI assistant presets and custom command;
  "No AI assistant found."
- **M35 · Ask AI.** Ask AI about Slide, Selection and Comment; pasted prompts; Auto-submit Prompts
  (off by default, with its warning); the slide-picture setting; MCP `get_slide` region and outline,
  comment tools, `finish_change`.
- **M36 · AI comments, file snapshots and History.** AI change sets as AI comments; copies of the
  deck folder's files in `.combodeck-history/` at each Ask; History list with Compare, Revert, Open
  File, an on/off toggle and Clear History.

*(M32–M36 done after two rounds of hands-on review with `pnpm sandbox review`; the review's
colors follow the brand palette: chalk yellow for comments, the accent for what is selected, purple
for AI assistants' work.)*

### Prototype v0 done (2026-12-28)

Phases 0–3 and the Review and AI features are built and tested (unit tests, the full e2e suite and a
hands-on sandbox deck per phase). What remains for **v1**:

- **User guides**: grow `docs/user-guide.md` (today the Review tab and AI features) into a guide for
  the whole app, task by task, with screenshots taken by a script so they stay current.
- **Linux installer**: Phase 3.5 above (AppImage and `.deb`, desktop entry, `.cdh` MIME type,
  license files, a packaged app that starts without a rebuild check).
- **Windows installer**: the same for Windows, replacing the launcher scripts of decision 0036 with
  the installer's shortcuts and `.cdh` association.
- **Code safety and performance review** of the whole codebase: the local API, MCP and terminal
  (tokens, paths that leave the deck folder, what an AI assistant can reach), file handling
  (`.cdh` unpacking, live sources, scripts), dependencies, and `pnpm perf` on large decks.

*(Review done 2026-12-28: `docs/reviews/v1-safety-performance.md`, decision 0051. Installers done
2026-12-28, decision 0052: an NSIS installer for Windows, an AppImage and a `.deb` for Linux, built
on a `v*` tag into a draft release; storage housekeeping as in Phase 3.5. Opening a deck in a new
window still starts a second copy of the app. Left for v1: the user guides.)*

### Phase 4 — Stretch (if time permits)

pptx export tier 2 (native text, shapes and tables); self-contained HTML export; Beamer export;
image trace; Parquet live tables; Markdown talk draft → slides and Markdown export; backup
(appendix) slides with jump-and-return links; morph between build steps; per-cell table borders;
connectors routed around obstacles; `.xlsx` data-merge sources.

- **Inline icons in text** (added 2026-12-26; the user expects to need it around December 2027,
  for trading-card decks made with the data merge, decisions 0024 and 0040). Small pictures that sit
  in a line of text like letters, such as mana or energy symbols in rules text.
  - A new inline rich-text node, `icon` with a name, beside inline math and fields. It is drawn
    about 1 em tall on the baseline and follows the text size.
  - Icons are named pictures (SVG first) that the deck or the theme holds, so a set is shared by
    every card. Multi-color icons work, which a font cannot do without color-font tooling.
  - Typed by name: a shorthand such as `:fire:` in text, Markdown and merged CSV cells, and an Insert
    Icon menu in the editor. Unknown names show a visible stand-in, and `check` warns.
  - Every output draws it: editor, thumbnails, show, PDF and PNG, print sheets. Cut files outline
    it or report it as skipped; pptx export (if it exists by then) uses a picture.
  - Stopgap until then: an icon font in private-use code points works for one-color icons, with no
    code, if the font is installed or named in the theme.

## 5. Week one

1. ~~Create the repo~~ (done: `SeventhPrize/combodeck`); add `notes/SCOPE.md`, `notes/PLAN.md`, a
   `README.md`, and a `CLAUDE.md` describing §1 rules and §3 layout.
2. ~~Scaffold the pnpm workspace, electron-vite app and `core` package with Vitest wired up.~~
   (done: app shell window, `core` units + deck schema with tests, smoke test, CI workflow)
3. ~~Run spikes S1 and S2 (the two biggest unknowns) and write their decision notes.~~
4. ~~Run S3 and S4.~~ (done: all four pass; see `docs/decisions/0001`–`0004`)
5. Open GitHub issues for M1–M6 from this file.

## 6. Testing

- **core**: Vitest unit tests for commands, undo/redo, unit conversion, 9-point anchor math,
  connector routing, CSV formatting (column-name keying, mean/std merge, best-per-column).
- **render**: golden-image tests — render `examples/demo.combodeck` to PNG and compare with
  pixelmatch; any visual change must update the goldens deliberately.
- **app**: Playwright for Electron smoke tests (new slide, type math, insert live image, export PDF).
- **export precision**: parse exported PDF/SVG and assert sizes and stroke widths numerically.
- **python**: pytest against fixture decks and a running app in CI.
- **hands-on test deck**: every phase ends with `testing/phase-<n>/` (`pnpm sandbox <n>`), a deck
  with one slide per feature area of the phase, its objects to try and a panel of numbered checks,
  for the user to work through before the next phase starts.
- **CI**: GitHub Actions on `ubuntu-latest` (TeX Live installed for LaTeX tests); AppImage built on
  tagged releases.

## 7. Open decisions

| Decision | Default | Settled by |
|---|---|---|
| Project name | **Decided:** `combodeck` for every identifier, "ComboDeck" for display (all free on PyPI, npm, crates.io and as a GitHub org as of 2026-12-24) | Done |
| Text box hosting: HTML overlay vs `foreignObject` | Overlay | Spike S1 |
| UI framework | React | Default unless S1 shows a problem |
| Deck storage | JSON, one file per slide | Default |
| License | MIT (keep GPL tools such as potrace as optional external programs) | You |
| PDF → SVG converter for LaTeX objects | `dvisvgm`, fallback `pdftocairo` | M9 |
| MCP server language | TypeScript (shares `core`) | Default |

## 8. Risks

| Risk | Mitigation |
|---|---|
| Rich text inside a zoomable, rotatable canvas misbehaves | Spike S1 before anything else; fallback is editing unrotated at 100% in a pop-out |
| MathJax doesn't cover the paper's macros | Per-equation full-LaTeX fallback (M9) |
| LaTeX compile latency | Async compile, content-hash cache, keep last render visible |
| Live-file races (half-written files) | Debounce plus decode-retry; snapshot fallback |
| Scope creep toward "real Illustrator" | Phase gates; a feature ships only if used in a real talk |
| Polish long tail (text editing edge cases) | Lean on TipTap's defaults; fix only what bites in real use |
