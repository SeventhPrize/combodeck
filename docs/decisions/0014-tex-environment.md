# 0014 — The TeX environment (M9)

**Status:** accepted · 2026-12-25

## Context

SCOPE §6.4 asks that a talk reuse its paper's TeX world without copy-paste: the paper's macros in
every equation, real LaTeX where MathJax falls short (TikZ, `algorithmic`, a macro MathJax cannot
express), the paper's bibliography for citations, and theorem/proof/algorithm/code blocks. The
deck must still open and render on a machine without the paper, without a TeX install, and while a
compile is running or broken (architecture rule 6: never a blank box).

## Options

**Where the TeX environment lives.**

1. Copy macros and bibliography into `deck.json`. Self-contained, but goes stale the moment the
   paper changes, which is the problem the feature exists to solve.
2. **A `project.toml` next to the paper** (chosen), found from the deck, naming the preamble files,
   the `.bib`, the engine and the citation style. The app follows those files. The bundle keeps a
   copy of what it used (`snapshots/project.json`: macros, citation style and only the cited
   entries), so the deck renders without the project.

**How LaTeX is drawn.**

1. Compile to PDF and embed PDF pages in the slide. Needs a PDF renderer in the editor.
2. **Compile with `standalone`, convert page 1 to SVG with `pdftocairo`** (chosen), show it as an
   image. SVG scales crisply, prints as vectors through Chromium, and is cached by content hash.
   (`dvisvgm` is the alternative converter; `pdftocairo` handles every engine's PDF the same way.)

**Citations.** citeproc/CSL handles every style but is a large dependency for what talks use: an
author-year footer on the slide or numbers with a list at the end. We parse BibTeX ourselves and
build those two styles in; CSL is deferred.

**Blocks.** A theorem as a LaTeX box would look exactly like the paper but needs TeX for every
edit. Blocks are instead **text boxes with a `block`** (heading, numbering and decoration drawn by
the renderer), so they stay editable rich text with MathJax math. Code listings are a separate
`code` object, because code is plain text with highlighting, not rich text.

## Choice

- **`project.toml`** — found from `deck.json`'s `project` (a path relative to the bundle) or else
  the nearest `project.toml` beside the bundle or up to three folders above it. Keys: `tex_root`,
  `preamble` (file or list), `bib` (file or list), `engine` (`pdflatex` default, `xelatex`,
  `lualatex`), `cite_style` (`author-year-footer` default, `numeric`), `shell_escape` (default
  false; ignored since the v1 security review, which removed shell escape). Paths are relative to the toml. Unknown keys are kept (forward compatible).
- **Preamble → MathJax macros.** `\newcommand`, `\renewcommand`, `\providecommand`,
  `\DeclareRobustCommand`, `\DeclareMathOperator(*)` and `\def`/`\gdef` with `#1…` parameters,
  including an optional first argument (`[body, n, default]` in `macros`). Anything else is
  reported, not guessed. The deck's own `macros` win over the project's.
- **LaTeX box** (`type: "latex"`): `source` (the document body), optional `preamble`, `scale`
  (default 2: 10 pt text shows at 20 pt). The document is `\documentclass[varwidth,border=1pt]
  {standalone}` + amsmath/amssymb + the project preamble + the box preamble. Compiles run one at a
  time with `-interaction=nonstopmode -halt-on-error -file-line-error`, `-no-shell-escape` unless
  the project allows it, and `--disable-installer` on MiKTeX (a hidden install prompt would hang
  the compile). Renders are cached by a hash of engine, options and full document under the user
  cache folder (`COMBODECK_CACHE` overrides) and kept in the bundle as `snapshots/<id>.svg`, tagged
  with the hash, so an unchanged box never recompiles and the deck renders without TeX. After a
  compile the box takes the render's natural size times `scale` (an amended, label-less step);
  resizing changes `scale`. Errors show the log line and an excerpt, and the last good render stays
  with a badge.
- **Full-LaTeX equations.** A math node may carry `full: true`. It compiles
  `\sbox0{$…$}\typeout{combodeck-depth=\the\dp0}\usebox0` with `border=0pt`, reads the depth from
  the log, and shows the SVG on the text baseline (height and depth in `em` of a 10 pt render).
  MathJax draws it until the render arrives, or if it fails. Snapshots: `snapshots/math-<hash>.svg`.
- **Citations.** `\cite{a,b}` (also `\citep`, `\citet`) typed in text becomes a `cite` node
  (`{ "type": "cite", "attrs": { "keys": ["a", "b"] } }`). `author-year-footer` shows
  "(Knuth, 1984)" and lists the slide's references along its bottom edge; `numeric` shows "[1]" in
  order of first citation over the visible slides and leaves the list to a **`references`** object.
  An unknown key shows as `key?` (or `?` when numbered), and `combodeck check` reports it.
- **Blocks.** `block: { kind, title?, heading?, number?, numbered }` on a text box, kinds
  `theorem`, `lemma`, `proposition`, `corollary`, `definition`, `example`, `remark`, `proof`,
  `algorithm`. Theorem-like kinds share one counter (as `\newtheorem{lemma}[theorem]{Lemma}`),
  algorithms have their own, proofs none; numbers follow the visible slides, and a build step that
  inherits a block shows the same number. `number` fixes it to match the paper. Theorem-like
  statements are italic (amsthm's plain style) and get an accent bar; proofs end with ∎; algorithms
  are ruled like `algorithm2e`'s `ruled`. For the paper's exact algorithm, Insert › Block ›
  Algorithm (LaTeX) makes a LaTeX box with `algpseudocode`.
- **Code** (`type: "code"`): `source`, `language` (highlight.js names), `fontSize`, `lineNumbers`,
  `fill`, `stroke`. Lines do not wrap, and the height follows the line count (`code.set` refits it),
  so the layout needs no measuring and is the same in every renderer.
- Commands: `latex.setSource`, `latex.fitRender`, `text.setBlock`, `code.set`. `combodeck refresh`
  (and `export`/`render`, `apply`) compile stale LaTeX boxes and update the snapshots.

## Deferred

- CSL styles, `\cite` with page notes (`\cite[p.~3]{key}`), `\ref`/`\label` across slides.
- Live LaTeX floats from `tex_root` (SCOPE P2), SyncTeX, TikZ externalisation of whole figures.
- Theme-defined block and code colours (blocks use `accent1`; code uses a fixed light palette).
