# Third-party notices

ComboDeck is built on other people's work. This file lists every package and outside work the
project uses, with its license, so the credits and the obligations are in one place. Licenses were
read from the installed packages (`package.json` and license files), not from memory.

Keep this file current: add a row whenever a dependency, font, style or other outside file is added,
and remove the row when it goes. A `pnpm install` that changes a version may change a license.

## Packages

These are runtime dependencies shipped with the app, the CLI or the core library, so their code (or
data) is part of what ComboDeck distributes.

| Package | Version | License | Used by | What for |
|---|---|---|---|---|
| [citeproc](https://github.com/juris-m/citeproc-js) (citeproc-js) | 2.5.0 | CPAL-1.0 (chosen) OR AGPL-3.0-or-later | core | Formats citations and reference lists in CSL styles |
| [@citation-js/plugin-csl](https://citation.js.org/) | 0.9.0 | MIT (code), CC BY-SA 3.0 (styles and locales) | core | Built-in APA, Vancouver and Harvard styles and the CSL locales |
| [immer](https://github.com/immerjs/immer) | 11.2.26 | MIT | core | Undo through patches |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.4 | MIT | core | Packs and unpacks single-file decks (`.cdh`) |
| [polygon-clipping](https://github.com/mfogel/polygon-clipping) | 0.15.7 | MIT | core | Pathfinder (unite, intersect, subtract, exclude) and outline stroke |
| [smol-toml](https://github.com/squirrelchat/smol-toml) | 1.9.1 | BSD-3-Clause | core | Reads `project.toml` |
| [zod](https://zod.dev) | 4.6.7 | MIT | core, cli | Deck schema and command arguments |
| [highlight.js](https://highlightjs.org/) | 11.13.0 | BSD-3-Clause | render | Code listing colors |
| [react](https://react.dev/), [react-dom](https://react.dev/) | 19.3.1 | MIT | render, app | User interface and slide rendering |
| [@tiptap/core](https://tiptap.dev), `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-subscript`, `@tiptap/extension-superscript`, `@tiptap/extension-text-align`, `@tiptap/extension-text-style` | 3.35.3 | MIT | app | The rich-text editor (built on ProseMirror, MIT) |
| [zustand](https://github.com/pmndrs/zustand) | 5.1.1 | MIT | app | Editor state |
| [chokidar](https://github.com/paulmillr/chokidar) | 6.0.1 | MIT | app | Watches files for live objects |
| [pdf-lib](https://pdf-lib.js.org) | 1.17.1 | MIT | app | PDF export (outline, metadata, merging) |
| [marked](https://github.com/markedjs/marked) | 18.4.5 | MIT; its license file also carries Markdown's BSD-3-Clause license (John Gruber) | app | Shows the user guides in the guide window (decision 0054) |
| [opentype.js](https://github.com/opentypejs/opentype.js) | 2.0.2 | MIT | app | Converts text to outlines |
| [node-pty](https://github.com/microsoft/node-pty) | 1.1.0 | MIT | app | The Terminal tab's session for the AI assistant (decision 0050). On Windows it ships Microsoft's ConPTY (`conpty.dll`, `OpenConsole.exe`, from microsoft/terminal, MIT) and keeps winpty's sources (MIT) |
| [@xterm/xterm](https://github.com/xtermjs/xterm.js) | 6.0.0 | MIT | app | Draws the Terminal tab |
| [@xterm/addon-fit](https://github.com/xtermjs/xterm.js/tree/master/addons/addon-fit) | 0.11.0 | MIT | app | Fits the Terminal tab's columns and rows to the panel |
| [@mathjax/src](https://github.com/mathjax/MathJax-src) | 4.1.3 | Apache-2.0 | app | Renders TeX math |
| [@mathjax/mathjax-newcm-font](https://github.com/mathjax/MathJax-fonts) | 4.1.3 | Apache-2.0 (package) | app | MathJax's math font, made from New Computer Modern. The New Computer Modern fonts themselves are distributed by their author under the GUST Font License |
| [@modelcontextprotocol/sdk](https://modelcontextprotocol.io) | 1.32.3 | MIT | cli | The MCP server (`combodeck mcp`) |

Workspace packages pull in further transitive dependencies; `pnpm licenses list --prod` lists them all.
The app's build collects the full license text of every package it ships, these and theirs, into
`third-party-licenses.txt`, which the About popup shows (decision 0048).

## Fonts

| Font | Package | Version | License |
|---|---|---|---|
| [Source Sans 3](https://github.com/adobe-fonts/source-sans) | [@fontsource/source-sans-3](https://fontsource.org/fonts/source-sans-3) | 5.3.2 | SIL Open Font License 1.1 |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif) | [@fontsource/source-serif-4](https://fontsource.org/fonts/source-serif-4) | 5.3.2 | SIL Open Font License 1.1 |
| [Source Code Pro](https://github.com/adobe-fonts/source-code-pro) | [@fontsource/source-code-pro](https://fontsource.org/fonts/source-code-pro) | 5.3.2 | SIL Open Font License 1.1 |

The fonts are by Adobe: each font file carries Adobe's copyright notice "with Reserved Font Name
'Source'". Fontsource's license files name Google Inc. instead, so the build's
`third-party-licenses.txt` adds Adobe's notice as the fonts state it. The Open Font License lets the
fonts be bundled and redistributed, but not sold on their own, and modified versions may not use the
reserved font names.

## Citation styles

The styles and locales come from the Citation Style Language project.

| Work | Where | License |
|---|---|---|
| IEEE, MLA Handbook 9th edition, Chicago Manual of Style 18th edition (author-date), Association for Computing Machinery, and Nature styles, from [citation-style-language/styles](https://github.com/citation-style-language/styles) | `packages/core/src/csl-styles.json` (downloaded December 2026, unchanged) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| APA, Vancouver and Harvard styles, from [citation-style-language/styles](https://github.com/citation-style-language/styles), and the CSL locales (en-US, nl-NL, fr-FR, de-DE, es-ES), from [citation-style-language/locales](https://github.com/citation-style-language/locales) | inside `@citation-js/plugin-csl` | CC BY-SA 3.0 |

Each style keeps its authors, contributors and `<rights>` notice inside its XML. CC BY-SA asks that
the credit stays with the work and that changed versions are shared under the same license. The
styles are used as data and are not modified.

## Used to build and test

These are not shipped with ComboDeck.

| Package | Version | License |
|---|---|---|
| [electron](https://github.com/electron/electron) | 45.8.2 | MIT (the Electron binary also bundles Chromium and Node.js; their notices ship in its `LICENSES.chromium.html`) |
| [electron-vite](https://electron-vite.org) | 6.0.0 | MIT |
| [electron-builder](https://www.electron.build) | 26.18.0 | MIT (builds the installers; the Windows installer it makes runs NSIS code, which is under the zlib/libpng license) |
| [vite](https://vite.dev) | 8.4.5 | MIT |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | 6.4.0 | MIT |
| [vitest](https://vitest.dev) | 5.1.2 | MIT |
| [typescript](https://www.typescriptlang.org/) | 7.1.2 | Apache-2.0 |
| [playwright-core](https://playwright.dev) | 1.66.1 | Apache-2.0 |
| [pdfjs-dist](https://mozilla.github.io/pdf.js/) | 6.5.438 | Apache-2.0 |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | 8.0.0 | ISC |
| [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) (`@types/node`, `@types/react`, `@types/react-dom`) | 26.6.12, 19.3.4, 19.3.0 | MIT |

Electron is listed here because it is a dev dependency of the workspace. The installers ship the
Electron runtime with its `LICENSE` and `LICENSES.chromium.html` beside the program, together with
ComboDeck's `LICENSE` and `NOTICE` and `third-party-licenses.txt` (decision 0052).

## Programs ComboDeck runs when they are installed

ComboDeck does not bundle these. It calls them if the user has them: a TeX distribution (for
`latex` boxes and paper floats, for example TeX Live or MiKTeX) and poppler's `pdftocairo` (for
those boxes and for PDF figures). Their licenses apply to the user's own installation.

## citeproc-js and the CPAL

citeproc-js is offered under the Common Public Attribution License 1.0 or later, or the GNU Affero
General Public License 3.0 or later, at the user's choice. Its `package.json` says "AGPL-1.0", but
its LICENSE file, and the upstream repository's, says version 3. ComboDeck uses it under the CPAL,
unmodified (no patches).

What the CPAL asks of ComboDeck when the app is distributed (decision 0048):

- **The license text.** The package's LICENSE file only points to the CPAL, so the build adds the
  full CPAL text (`packages/app/scripts/licenses/CPAL-1.0.txt`, as SPDX publishes it) to
  `third-party-licenses.txt`.
- **A notice that the source is available, and where** (CPAL §3.6). `third-party-licenses.txt`
  says ComboDeck includes citeproc-js 2.5.0 unmodified and gives its npm tarball and repository.
- **No attribution display.** CPAL §14 asks for a credit at every launch only when the license's
  Exhibit B names one, and citeproc-js's license names none, in the package and upstream (checked
  December 2026). Its row in the About popup's Acknowledgements tab is a courtesy.
- **Changes would have to be published.** If ComboDeck ever patches citeproc-js, the changed
  source must be published under the CPAL with a dated description of the changes (§3.2, §3.3).
