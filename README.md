# ComboDeck

A Linux-first slide editor for academic talks: PowerPoint's familiar layout and Word-like text,
introductory Illustrator's precision, native TeX math, and **live objects** — figures, tables and
LaTeX snippets bound to files that update as your experiments run. Clean hooks (a plain-text deck
format, a Python SDK and an MCP server) let scripts and LLMs build figures and whole slides.

> **Status:** version 1.0. Install it for Windows or Linux from the Releases page, or build it from
> source (both below). The user guide is growing: today it covers the Review tab and AI features.

## Documents

- [User guide](docs/user-guide.md) — how to use the app.
- [Deck format](docs/format.md) — the files of a deck, the CLI, the local API and the MCP server.
- [Security](SECURITY.md) — what ComboDeck protects against, and how to report a problem.
- [Scope](notes/SCOPE.md) and [plan](notes/PLAN.md) — requirements, architecture and milestones.

## Stack

TypeScript · Electron · React · ProseMirror · MathJax · SVG canvas · optional TeX Live or MiKTeX
for full-LaTeX objects · Python SDK.

## Install

Download the installer for your computer from the
[Releases](https://github.com/SeventhPrize/combodeck/releases) page.

- **Windows 10 or 11 (64-bit):** `ComboDeck-Setup-<version>.exe`. It installs ComboDeck for you
  alone, without administrator rights, adds Start-menu and desktop shortcuts, and opens `.cdh`
  decks on a double-click. The installer is not signed, so Windows SmartScreen may say "Windows
  protected your PC": choose **More info**, then **Run anyway**. Uninstall it from Settings › Apps.
- **Debian, Ubuntu and their derivatives:** `combodeck_<version>_amd64.deb`. Install it with
  `sudo apt install ./combodeck_<version>_amd64.deb`. It also installs `poppler-utils` (for LaTeX
  boxes and PDF figures) and suggests `texlive-latex-recommended`.
- **Other Linux distributions:** `ComboDeck-<version>-x86_64.AppImage`. Make it executable
  (`chmod +x`) and run it; it needs FUSE 2 (`libfuse2`). On Ubuntu 24.04 and later, use the `.deb`
  instead: Ubuntu's AppArmor stops an AppImage's Chromium sandbox, and the `.deb` installs the
  profile that allows it.

Each release lists SHA-256 checksums in `SHA256SUMS.txt`. Check a download with
`sha256sum -c SHA256SUMS.txt --ignore-missing` on Linux, or compare the output of
`Get-FileHash ComboDeck-Setup-<version>.exe` in PowerShell.

ComboDeck does not update itself: to update, install the new version over the old one. Your
settings stay in `%APPDATA%\ComboDeck` (Windows) or `~/.config/ComboDeck` (Linux), and uninstalling
leaves them.

## Build and run from source

An installer is the easy way, but you can also run ComboDeck straight from a copy of this
repository, for example on a computer where you cannot run an installer.

You need [Node.js](https://nodejs.org/) 26 or later and Git. pnpm comes with Node through Corepack.

```sh
git clone https://github.com/SeventhPrize/combodeck.git
cd combodeck
corepack enable        # once: makes the pnpm version this repository names available
pnpm install
pnpm build
pnpm start             # opens a new deck; add the full path of a .cdh file or .combodeck folder to open it
```

The first `pnpm start` downloads Electron's program (about 100 MB) from GitHub. To update later,
run `git pull`, `pnpm install` and `pnpm build` again. `pnpm dev` runs the app with hot reload
for development; see [CLAUDE.md](CLAUDE.md) for the other commands.

Optional: TeX Live or MiKTeX (with `pdflatex` and `pdftocairo` on the PATH) for full-LaTeX boxes and
equations, and Python 3 for the Python SDK in `python/`.

On a work computer, check before you start:

- Some organizations do not allow installing Node.js or running programs you built yourself
  (Windows AppLocker or similar policies). Ask your IT department first.
- A proxy may block Electron's download. Set `ELECTRON_MIRROR` to a mirror your network allows,
  or ask IT to allow `github.com` downloads.
- Nothing needs administrator rights: Node, pnpm and the app all run from your own folders.

## License

ComboDeck is released under the [Apache License 2.0](LICENSE). Anyone who redistributes it, changed
or not, must pass on the attribution in [NOTICE](NOTICE). The packages, fonts and styles ComboDeck
uses are listed with their licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Versions up to and including commit `0ba8787` (28 December 2026) were released under the MIT
License, and copies taken from them keep those terms.

## Security

A slide deck can come from anyone, so ComboDeck treats an opened deck as untrusted:

- It never runs a program a deck names. TeX runs without shell escape, always; with TeX Live it
  also cannot open files above its folder or by an absolute path.
- A deck reads files outside its own folder only from folders you trust on this computer (File ›
  Trusted Folders). Until then it shows the last copy saved inside it.
- The window shows only ComboDeck's own page: links open in your browser, and nothing else can load.
- AI features are off for every deck until you turn them on for it.

See [SECURITY.md](SECURITY.md) for details and for how to report a vulnerability, and
[docs/reviews](docs/reviews/v1-safety-performance.md) for the full review.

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
