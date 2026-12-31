# ComboDeck

ComboDeck is a free slide editor that combines familiar slide-builder tools with features for graphic design, dynamic data-connected figures, scientific LaTeX writing, and AI assistant connectivity:

- **Precise drawing.** Graphic design tools for placing, sizing, combining, measuring, and aligning vector shapes.
- **Figures that update themselves.** Figures and tables automatically re-render as new data and results arrive in your project.
- **Equations written in TeX.** MathJax equations render in-text as you type. Equations can be numbered and referenced. Macros and floats can be mirrored from those in LaTeX projects. Add theorem and proof blocks, code snippets, and automatic `.bib` citations.
- **Inheritance-based slides.** Define objects, layouts, and formats to reuse across slides.
- **AI connectivity.** Use comments to tell AI assistants exactly where you need help on your slide.

**Contents:**

- [Features](#features)
- [Getting help](#getting-help)
- [Installation](#installation)
- [License](#license)

ComboDeck runs on Windows and Linux. It has no accounts, no cloud service and no telemetry.

![The ComboDeck window on the Insert tab, which adds pictures and tables that follow files, equations and citations. A square is selected on the slide, and the Format panel on the right shows its exact position and size.](docs/images/readme-window.png)


## Features

### [Text](docs/guide/text.md)

- **Markdown as you type.** Typing `**bold**`, `- ` or `1. ` turns into bold text, a bulleted
  list or a numbered list.
- **Text that fits.** A text box can grow with its text, shrink the text to fit, or fill the box.
- **Find and replace** across every slide, one section or one slide.

### [Equations](docs/guide/equations.md)

- **TeX math everywhere.** Type TeX between dollar signs in a text box, a table cell or the speaker
  notes. The equation editor shows the TeX source and a preview.
- **Numbered equations.** A display equation with `\label{key}` gets a number, and `\eqref{key}`
  shows that number in text. Numbers follow slide order and update when you add an equation.
- **Your paper's macros.** Define LaTeX macros for the whole deck, or point the deck at your paper's
  preamble.
- **Citations.** Type `\cite{key}` to cite an entry of your `.bib` file and add a reference list.

### [Shapes and Drawing](docs/guide/drawing.md)

- **Exact placement.** Type a position and size, use a grid and guides, and measure distances,
  areas and lengths.
- **Combine and clip.** Unite, intersect or subtract shapes, and show objects only inside a shape.
- **The Pen and Freeform tools** draw straight and curved paths, with points you can edit.
- **Named styles** keep a look in the theme, so every object that uses the style changes together.
- **Repeat.** Duplicate at a fixed spacing, or make a grid of copies.

### [Layouts and Themes](docs/guide/layouts.md)

- **Layouts** for new slides, including your own slides saved as layouts.
- **Child slides** build a slide in steps. A child shows everything on its parent and adds its own objects.
- **Masters.** A hidden slide holds a logo, a background or a footer for every slide that builds on it.
- **Themes** set the colors and fonts of the deck. Several decks can share one theme file, and the
  theme can be exported as a matplotlib style so that Python figures match the slides.

### [Figures, Tables and Code](docs/guide/figures.md)

- **Pictures** in PNG, JPEG, SVG, GIF and PDF, with cropping. A PDF figure stays a vector drawing.
- **Live pictures** follow a figure file and show its newest version. If the file goes missing, the
  slide keeps the last version and marks it.
- **Live tables and live values** follow a CSV, TSV or JSON file. Your formatting stays when the
  numbers change.
- **Videos** in MP4, MOV, WebM and OGV, and animated GIFs, which play in the slide show.
- **Tables** with merged cells, header rows and banded rows.
- **Code listings** colored for their language, with optional line numbers.
- **Theorem blocks**: Theorem, Lemma, Definition, Proof, Algorithm and others, numbered in slide
  order.
- **LaTeX boxes and paper floats** compile a LaTeX snippet, or show a figure or table from your
  paper with its own number and caption.
- **Symbols**: a drawing kept once and shown in many places, so one change updates every copy.

### [Presenting](docs/guide/presenting.md)

- **Slide show** with a pen, a laser pointer and a highlighter.
- **Presenter view** with your notes, the next slide and a timer on your own screen.
- **Speaker notes** with formatting and equations.
- **Export** a PDF (with speaker notes if you like, or only the last build step of each slide, for
  handouts), PNG or JPG images, print sheets with crop marks, and SVG or DXF files for laser
  cutters.

### [Review and Comments](docs/guide/review.md)

- **Comments** pinned to objects or to an area of a slide, with replies and resolving.
- **Track Changes** gathers your edits into a change card that you keep, revert or compare
  before and after.
- **History** keeps the changes you kept or reverted, so you can compare or revert them later.

### [AI Assistants](docs/guide/review.md#ai-features)

ComboDeck can connect to AI assistants through its MCP server, local API and Python SDK, and
through the AI features in the app. The AI features are off for every deck until you turn them on.

- **Ask AI** about a slide, a selection or a comment. ComboDeck starts your AI assistant in its
  Terminal tab, and the assistant answers in the comment thread.
- **Works with the assistant you already use**: Claude Code, Codex CLI, or another command-line
  assistant. ComboDeck does not install assistants, sign in to them, or read their credentials.
- **You choose how the assistant edits**: as proposed revisions, directly, or
  not at all (suggestions only).
- **Guides for AI assistants** in [docs/ai/](docs/ai/instructions.md) explain to an assistant how
  to build and edit decks. The MCP server gives these guides to assistants. How to connect an
  assistant is described in
  [Agents: the local API, MCP and Python](docs/format.md#agents-the-local-api-mcp-and-python).

ComboDeck's authors and contributors accept no responsibility and no liability for any loss or
damage arising from AI integration.

### [Files and Sharing](docs/guide/files.md)

- **One `.cdh` file per deck.** The file holds the slides, the pictures and the settings, so you can
  email it or keep it in a synced folder.
- **Plain-text deck folders.** A deck can also be saved as a folder of text files, one per slide,
  which works well with git, scripts and AI assistants.
- **AutoSave.** Once a deck is saved to a file, ComboDeck saves every change as you make it. To
  save only when you press Ctrl+S, untick **AutoSave** in the **File** menu.
- **A command-line tool** checks, changes, refreshes and exports decks, for example in a script
  that rebuilds a PDF after your figures change (see
  [The combodeck command](docs/format.md#the-combodeck-command)).


## Getting help

ComboDeck has built-in guides. Click **Help** at the top right of the window:

- **Help › User Guides** opens a guide in a separate window.
- **Help › Example Slides** opens a practice copy of example slides, so you can try each step. A
  practice copy is deleted when you close its window, unless you save it with **File › Save As**.

In the app, F1 lists every keyboard shortcut, and Ctrl+Shift+P finds any command by name.

To report a problem or ask a question, open an issue on the
[Issues page](https://github.com/SeventhPrize/combodeck/issues).

The same guides are in this repository:

| Guide | What it covers |
|---|---|
| [Getting Started](docs/guide/getting-started.md) | The window, slides, text, shapes, saving and presenting |
| [Text](docs/guide/text.md) | Typing, Markdown, formatting, fitting text, citations, find and replace |
| [Equations](docs/guide/equations.md) | TeX math, numbered equations, macros and full LaTeX |
| [Shapes and Drawing](docs/guide/drawing.md) | Shapes, lines, the Pen, styles, aligning, combining and clipping |
| [Layouts and Themes](docs/guide/layouts.md) | Layouts, child slides, masters, themes, headers and footers, sections |
| [Figures, Tables and Code](docs/guide/figures.md) | Pictures, live pictures, videos, tables, live values, code, theorem blocks, LaTeX |
| [Presenting](docs/guide/presenting.md) | The slide show, presenter view, speaker notes and exports |
| [Review and AI](docs/guide/review.md) | Comments, Track Changes, History and the AI features |
| [Files and Sharing](docs/guide/files.md) | `.cdh` files, deck folders, sharing, Trusted Folders and the command line |

## Installation
Download ComboDeck from the
[Releases page](https://github.com/SeventhPrize/combodeck/releases). Under the newest release, open
**Assets**, download the file for your computer, and follow its guide:

| Your computer | File to download | Guide |
|---|---|---|
| Windows | The installer, such as `ComboDeck-Setup-1.0.0.exe` | [Install on Windows](docs/install/windows.md) |
| Ubuntu, Debian or Linux Mint | The `.deb` package, such as `combodeck_1.0.0_amd64.deb` | [Install on Ubuntu, Debian or Linux Mint](docs/install/ubuntu-debian.md) |
| Other Linux | The AppImage, such as `ComboDeck-1.0.0-x86_64.AppImage` | [Run the AppImage](docs/install/appimage.md) |

All three files are for 64-bit Intel and AMD processors. There is no installer for macOS.

To change ComboDeck, or if no file fits your computer, see
[Build and run from source](docs/install/source.md).

### Optional: LaTeX

ComboDeck draws equations by itself, so you do not need LaTeX for ordinary math. Install a LaTeX
distribution, TeX Live or MiKTeX, only if you want these extras:

- equations that use commands ComboDeck's built-in math renderer (MathJax) lacks,
- LaTeX boxes, such as TikZ drawings and `algorithm` environments,
- figures, tables and algorithms shown straight from your LaTeX paper.

Each installation guide says how to install LaTeX on that system.

## License

ComboDeck is released under the [Apache License 2.0](LICENSE). The packages, fonts and styles ComboDeck
uses are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
