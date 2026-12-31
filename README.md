# ComboDeck

ComboDeck is a free slide editor for talks with equations and figures. It looks and works like
PowerPoint, and it adds what researchers in math, statistics, machine learning and operations
research need for their slides.

![The ComboDeck window, with the ribbon at the top, the slide list on the left, the slide in the middle and the Format panel on the right](docs/guide/images/getting-started-window.png)

What ComboDeck does that PowerPoint does not:

- **Equations written in TeX.** Type `$\alpha + \beta$` in any text box, and the equation appears
  as you type. Equations can be numbered and referred to by number, as in a LaTeX paper, and can use
  the macros of your paper.
- **Figures that update themselves.** A figure on a slide can follow a file on your computer. When
  your plotting script saves a new version of the file, the slide shows the new figure. Tables and
  single numbers, such as a test accuracy, can follow a data file in the same way.
- **Precise drawing.** You can place and size objects by number, in points, millimeters or inches,
  and align, measure and combine shapes, as in an introductory drawing program.
- **Academic writing tools.** Citations come from your `.bib` file, and there are numbered theorem
  and proof blocks, code listings, and boxes that compile LaTeX, such as TikZ drawings.
- **Builds without animations.** A slide can build up in steps, each step adding to the one
  before.
- **Files that scripts and AI assistants can edit.** A deck can be saved as plain text files, and
  AI assistants such as Claude Code can read and change the open deck while you watch.

ComboDeck runs on Windows and Linux. It has no accounts, no cloud service and no telemetry.


## Installation

Download ComboDeck from the
[Releases page](https://github.com/SeventhPrize/combodeck/releases). Under the newest release, open
**Assets** and pick the file for your computer:

| Your computer | File to download | Example name |
|---|---|---|
| Windows | The installer, ending in `.exe` | `ComboDeck-Setup-1.0.0.exe` |
| Ubuntu or Debian Linux | The `.deb` package | `combodeck_1.0.0_amd64.deb` |
| Other Linux | The AppImage | `ComboDeck-1.0.0-x86_64.AppImage` |

The number in each name is the version. All three files are for 64-bit Intel and AMD processors.
There is no installer for macOS.

### Windows

**Install**

1. Download the `.exe` file from the Releases page.
2. Double-click the file in your Downloads folder.
3. Windows may show a blue window that says **Windows protected your PC**, because the installer
   is not signed with a paid certificate. Click **More info**, then **Run anyway**.
4. Read the license and click **I Agree**, then follow the remaining steps.

The installer needs no administrator rights. It installs ComboDeck for your user account only,
adds ComboDeck to the Start menu and the desktop, and makes `.cdh` files (ComboDeck decks) open in
ComboDeck when you double-click them.

**Open ComboDeck.** Click **ComboDeck** in the Start menu or on the desktop, or double-click a
`.cdh` file.

**Update.** ComboDeck does not update itself. To update, download the newer installer from the
Releases page and run it.

**Uninstall.** Open **Settings › Apps › Installed apps**, find **ComboDeck**, and choose
**Uninstall**. Your decks and settings stay.

### Linux

**Ubuntu or Debian: install the `.deb` package**

On Ubuntu 24.04 and later, use the `.deb` package rather than the AppImage. These versions of
Ubuntu need a security profile for the app's built-in browser engine, and only the `.deb` package
installs that profile.

1. Download the `.deb` file from the Releases page.
2. Open a terminal. On Ubuntu, press Ctrl+Alt+T.
3. Type this command, with your file's name, and press Enter. It asks for your password.

   ```sh
   sudo apt install ~/Downloads/combodeck_1.0.0_amd64.deb
   ```

The package adds ComboDeck to the applications menu, makes `.cdh` files open in ComboDeck on a
double-click, and puts a `combodeck` command on the PATH that starts the app. It also installs
`poppler-utils`, which ComboDeck needs to show PDF figures.

To **open** ComboDeck, choose **ComboDeck** in the applications menu (it is in the Office
category), or double-click a `.cdh` file.

To **update**, download the newer `.deb` file and run the same command with its name.

To **uninstall**, run this command. Your decks and settings stay.

```sh
sudo apt remove combodeck
```

**Other Linux: run the AppImage**

An AppImage is a single file that runs without installing.

1. Download the `.AppImage` file from the Releases page.
2. Allow the file to run as a program. In most file managers, right-click the file, choose
   **Properties**, and turn on the option to run it as a program. In a terminal, run:

   ```sh
   chmod +x ~/Downloads/ComboDeck-1.0.0-x86_64.AppImage
   ```

3. Double-click the file to open ComboDeck.

If the file does not open, your distribution may need the FUSE 2 library, often packaged as
`libfuse2`, which AppImages use.

The AppImage does not add ComboDeck to the applications menu, and does not make `.cdh` files open
on a double-click. To update, download the newer AppImage and delete the old one. To uninstall,
delete the file.

### Optional: install LaTeX

ComboDeck draws equations by itself, so you do not need LaTeX for ordinary math. Install a LaTeX
distribution, TeX Live or MiKTeX, only if you want these extras:

- equations that use commands ComboDeck's built-in math renderer (MathJax) lacks,
- LaTeX boxes, such as TikZ drawings and `algorithm` environments,
- figures, tables and algorithms shown straight from your LaTeX paper.

These extras also need the program `pdftocairo`, from Poppler, which also shows PDF figures. On
Ubuntu or Debian, this command installs both LaTeX and Poppler:

```sh
sudo apt install texlive-latex-recommended poppler-utils
```

On Windows, MiKTeX includes `pdftocairo`.

Prefer TeX Live to MiKTeX if you open decks from other people, because MiKTeX lets a deck's LaTeX
read any file on your computer (see [Security](SECURITY.md)).

A deck keeps a copy of every compiled LaTeX result, so it looks the same on a computer without
LaTeX.

### Optional: check the download

The installers are not code-signed, so each release lists a SHA-256 checksum for every file in
`SHA256SUMS.txt`. A checksum lets you confirm that the file you downloaded is the file that was
published. On Linux, run this in the folder that holds the download and `SHA256SUMS.txt`:

```sh
sha256sum --check --ignore-missing SHA256SUMS.txt
```

On Windows, run this in PowerShell, and compare the result with the line for the file in
`SHA256SUMS.txt`:

```powershell
Get-FileHash $HOME\Downloads\ComboDeck-Setup-1.0.0.exe
```

### Build and run from source

Skip this section unless you want to change ComboDeck, or cannot run an installer. Running from
source needs a terminal.

**Prerequisites**

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 26 or later
- pnpm 12. With Node.js installed, run `npm install --global pnpm@12.30.1`.
- On Linux, a C++ compiler and Python, because `pnpm install` compiles one package (`node-pty`).
  On Ubuntu or Debian: `sudo apt install build-essential python3`.

**Steps.** Run each command in a terminal, one at a time.

1. Download the source code:

   ```sh
   git clone https://github.com/SeventhPrize/combodeck.git
   ```

2. Go into its folder:

   ```sh
   cd combodeck
   ```

3. Install the packages ComboDeck uses:

   ```sh
   pnpm install
   ```

4. Build the app:

   ```sh
   pnpm build
   ```

5. Start the app. The first start downloads Electron, the framework ComboDeck runs in, so it needs
   an internet connection.

   ```sh
   pnpm start
   ```

To open a deck, add its full path after `pnpm start`, such as
`pnpm start /home/me/talks/seminar.cdh`.

To update, run `git pull`, then `pnpm install` and `pnpm build` again.

**Windows shortcuts.** To start a source copy from the Start menu and the desktop, and to open
`.cdh` files on a double-click, run this once in PowerShell from the `combodeck` folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\install-launcher.ps1
```

The shortcuts rebuild the app first whenever the source code has changed. To remove them, run
`scripts\windows\uninstall-launcher.ps1` the same way. Remove them before you install ComboDeck
with the installer, so that the Start menu does not list ComboDeck twice.

**Build the installers yourself.** `pnpm dist` builds the installers for the computer you are on,
into `packages/app/dist/`.


## Features

Each group links to its user guide.

### Text and equations ([Text](docs/guide/text.md), [Equations](docs/guide/equations.md))

- **Markdown as you type.** Typing `**bold**`, `- ` or `1. ` turns into bold text, a bulleted
  list or a numbered list.
- **TeX math everywhere.** Type TeX between dollar signs in a text box, a table cell or the speaker
  notes. The equation editor shows the TeX source and a preview.
- **Numbered equations.** A display equation with `\label{key}` gets a number, and `\eqref{key}`
  shows that number in text. Numbers follow slide order and update when you add an equation.
- **Your paper's macros.** Define macros for the whole deck, or point the deck at your paper's
  preamble.
- **Citations.** Type `\cite{key}` to cite an entry of your `.bib` file, in a citation style you
  choose, and add a reference list.
- **Text that fits.** A text box can grow with its text, shrink the text to fit, or fill the box.
- **Find and replace** across every slide, one section or one slide.

### Shapes and drawing ([Shapes and Drawing](docs/guide/drawing.md))

- **Shapes, lines, arrows and connectors.** Connectors stay attached to shapes when the shapes move.
- **The Pen and Freeform tools** draw straight and curved paths, with points you can edit.
- **Exact placement.** Type a position and size, use a grid and guides, and measure distances,
  areas and lengths.
- **Combine and clip.** Unite, intersect or subtract shapes, and show objects only inside a shape.
- **Named styles** keep a look in the theme, so every object that uses the style changes together.
- **Repeat.** Duplicate at a fixed spacing, or make a grid of copies.

### Layouts and themes ([Layouts and Themes](docs/guide/layouts.md))

- **Layouts** for new slides, including your own slides saved as layouts.
- **Child slides** build a slide in steps. A child shows everything on its parent and adds its own
  objects, and can dim earlier points.
- **Masters.** A hidden slide holds a logo, a background or a footer for every slide that builds on it.
- **Themes** set the colors and fonts of the deck. Several decks can share one theme file, and the
  theme can be exported as a matplotlib style so that Python figures match the slides.
- **Slide sizes** from 16:9 and 4:3 to A4, letter and posters, or a custom size.
- **Header and footer, sections and agendas,** with slide numbers and section names.

### Figures, tables and code ([Figures, Tables and Code](docs/guide/figures.md))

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
  paper with its own number and caption. These need LaTeX (see
  [Optional: install LaTeX](#optional-install-latex)).
- **Symbols**: a drawing kept once and shown in many places, so one change updates every copy.

### Presenting and exporting ([Presenting](docs/guide/presenting.md))

- **Slide show** with a pen, a laser pointer and a highlighter.
- **Presenter view** with your notes, the next slide and a timer on your own screen.
- **Speaker notes** with formatting and equations.
- **Export** a PDF (with speaker notes if you like, or only the last build step of each slide, for
  handouts), PNG or JPG images, print sheets with crop marks, and SVG or DXF files for laser
  cutters.

### Review and comments ([Review and AI](docs/guide/review.md))

- **Comments** pinned to objects or to an area of a slide, with replies and resolving.
- **Track Changes** gathers your edits into a change card that you keep, revert or compare
  before and after.
- **History** keeps the changes you kept or reverted, so you can compare or revert them later.

### AI assistants ([Review and AI](docs/guide/review.md#ai-features))

These features are off for every deck until you turn them on for that deck.

- **Ask AI** about a slide, a selection or a comment. ComboDeck starts your AI assistant in its
  Terminal tab, and the assistant answers in the comment thread.
- **Works with the assistant you already use**: Claude Code, Codex CLI, or another command-line
  assistant. Gemini CLI starts in the Terminal tab but cannot use ComboDeck's tools yet. ComboDeck
  does not install assistants, sign in to them, or read their credentials.
- **You choose how the assistant edits**: as change cards you review (the default), directly, or
  not at all (suggestions only).

### Files and scripting ([Files and Sharing](docs/guide/files.md))

- **One file per deck.** ComboDeck saves every change as you make it, into one `.cdh` file that
  you can email or keep in a synced folder.
- **Plain-text deck folders.** A deck can also be saved as a folder of text files, one per slide,
  which works well with git, scripts and AI assistants.
- **Trusted Folders.** A deck reads files outside its own folder only from folders you trust, so
  a deck someone sends you cannot copy your files into itself.
- **A command-line tool** that checks, changes, refreshes and exports decks (see
  [For scripters and AI assistants](#for-scripters-and-ai-assistants)).


## Getting help

ComboDeck has its guides built in. Click **Help** at the top right of the window:

- **Help › User Guides** opens a guide in a separate window.
- **Help › Example Slides** opens a practice copy of example slides, so you can try each step. A
  practice copy is deleted when you close its window, unless you save it with **File › Save As**.

In the app, F1 lists every keyboard shortcut, and Ctrl+Shift+P finds any command by name.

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


## Your files

- **A deck is one `.cdh` file.** It holds the slides, the pictures and the settings. A `.cdh` file
  is a zip file of a deck folder, so either form can become the other.
- **Saving is automatic.** ComboDeck saves every change as you make it. To save only when you
  press Ctrl+S, untick **AutoSave** in the **File** menu.
- **Crashes do not lose work.** If ComboDeck stops before it saves, it offers to recover your
  changes the next time you open the deck.
- **Sharing.** A `.cdh` file keeps copies of its live figures and compiled LaTeX, so it looks the
  same on another computer. For someone without ComboDeck, export a PDF.
- **Settings** live in `%APPDATA%\ComboDeck` on Windows and `~/.config/ComboDeck` on Linux.
  Uninstalling ComboDeck leaves this folder in place.
- **History** is kept in a hidden folder named `.combodeck-history` beside the deck.


## For scripters and AI assistants

This section is optional and assumes you use a terminal. The tools below run from a copy of the
source code (see [Build and run from source](#build-and-run-from-source)).

- **The deck format.** A deck folder is pretty-printed JSON, one file per slide, which people,
  scripts and AI assistants can edit while the deck is open in ComboDeck. The format is described in
  [docs/format.md](docs/format.md), and JSON Schemas are in [schema/](schema).
- **The `combodeck` command.** `pnpm combodeck <command>` checks, changes, refreshes and exports
  decks, for example in a script that rebuilds a PDF after your figures change. Every command is
  listed in [The combodeck command](docs/format.md#the-combodeck-command).
- **MCP server.** `combodeck mcp` lets an AI assistant work on a deck. For Claude Code:

  ```sh
  claude mcp add combodeck -- node /path/to/combodeck/packages/cli/bin/combodeck.mjs mcp
  ```

- **Local API.** While AI features are on, the app serves a local API on `127.0.0.1` for programs
  on the same computer. See
  [Agents: the local API, MCP and Python](docs/format.md#agents-the-local-api-mcp-and-python).
- **Python.** A small Python package is in [python/](python/README.md). Install it with
  `pip install -e python`.
- **Guides for AI assistants** are in [docs/ai/](docs/ai/instructions.md). The MCP server gives
  them to assistants, and `pnpm combodeck guide` prints them.


## AI integration: no responsibility

ComboDeck can connect to AI assistants: through its MCP server, local API and Python SDK, and
through the AI features in the app (see the [user guide](docs/guide/review.md#ai-features)). An AI assistant is a separate program
that you choose, install and run under its own terms; ComboDeck does not supply, control or check
it.

ComboDeck's authors and contributors accept no responsibility and no liability for any loss or
damage arising from AI integration, including:

- changes or deletions an AI assistant makes to decks, slides or other files;
- content that an AI assistant reads and sends to its provider;
- costs or usage charged by an AI provider;
- commands an AI assistant runs, and requests answered by Auto-submit Prompts;
- the accuracy of anything an AI assistant writes, draws or reports.

You use AI integration at your own risk. Keep backups, review every change, and do not turn on AI
features for material you may not share with an AI provider. This statement repeats, and does not
replace or narrow, the disclaimer of warranty and limitation of liability in sections 7 and 8 of
the [Apache License 2.0](LICENSE).


## Security

Opening a deck from someone else is designed to be safe. No program runs because a deck says so,
a deck's LaTeX cannot start programs, and a deck reads files outside its own folder only from
folders you trust. The app's local API is off unless AI features are on, and listens only on your
own computer.

Some risks are left to you. An AI assistant you turn on for a deck can read and change the deck and
the files in its folder, and its provider receives what it reads. The command-line tool reads
whatever files a deck names, so look at a deck from someone else before you refresh or export it
from the command line. The installers are not code-signed, so check the checksum of a download, or
build from source.

[SECURITY.md](SECURITY.md) gives the details. To report a vulnerability, use **Report a
vulnerability** on this repository's Security tab rather than a public issue. Only the latest
release gets security fixes.


## License

ComboDeck is released under the [Apache License 2.0](LICENSE). Anyone who redistributes it, changed
or not, must pass on the attribution in [NOTICE](NOTICE). The packages, fonts and styles ComboDeck
uses are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Versions up to and including commit `0ba8787` (28 December 2026) were released under the MIT
License, and copies taken from them keep those terms.
