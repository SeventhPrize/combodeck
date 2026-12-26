# Third-party notices

ComboDeck is built on other people's work. This file lists every package and outside work the
project uses, with its license, so the credits and the obligations are in one place. Licenses were
read from the installed packages (`package.json` and license files), not from memory.

Keep this file current: add a row whenever a dependency, font, style or other outside file is added,
and remove the row when it goes. A `pnpm install` that changes a version may change a license.

## Shipped with the app, the CLI or the core library

These are runtime dependencies, so their code (or data) is part of what ComboDeck distributes.

| Package | Version | License | Used by | What for |
|---|---|---|---|---|
| [citeproc](https://github.com/juris-m/citeproc-js) (citeproc-js) | 2.5.0 | CPAL-1.0 OR AGPL-1.0 | core | Formats citations and reference lists in CSL styles |
| [@citation-js/plugin-csl](https://citation.js.org/) | 0.9.0 | MIT (code); see the CSL row below for its styles and locales | core | Built-in APA, Vancouver and Harvard styles and the CSL locales |
| [immer](https://github.com/immerjs/immer) | 11.2.26 | MIT | core | Undo through patches |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.4 | MIT | core | Packs and unpacks single-file decks (`.cdk`) |
| [polygon-clipping](https://github.com/mfogel/polygon-clipping) | 0.15.7 | MIT | core | Pathfinder (unite, intersect, subtract, exclude) and outline stroke |
| [smol-toml](https://github.com/squirrelchat/smol-toml) | 1.9.1 | BSD-3-Clause | core | Reads `project.toml` |
| [zod](https://zod.dev) | 4.6.7 | MIT | core, cli | Deck schema and command arguments |
| [highlight.js](https://highlightjs.org/) | 11.13.0 | BSD-3-Clause | render | Code listing colors |
| [react](https://react.dev/), [react-dom](https://react.dev/) | 19.3.1 | MIT | render, app | User interface and slide rendering |
| [@tiptap/core](https://tiptap.dev), `@tiptap/pm`, `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-subscript`, `@tiptap/extension-superscript`, `@tiptap/extension-text-align`, `@tiptap/extension-text-style` | 3.35.3 | MIT | app | The rich-text editor (built on ProseMirror, MIT) |
| [zustand](https://github.com/pmndrs/zustand) | 5.1.1 | MIT | app | Editor state |
| [chokidar](https://github.com/paulmillr/chokidar) | 6.0.1 | MIT | app | Watches files for live objects |
| [pdf-lib](https://pdf-lib.js.org) | 1.17.1 | MIT | app | PDF export (outline, metadata, merging) |
| [opentype.js](https://github.com/opentypejs/opentype.js) | 2.0.2 | MIT | app | Converts text to outlines |
| [@mathjax/src](https://github.com/mathjax/MathJax-src) | 4.1.3 | Apache-2.0 | app | Renders TeX math |
| [@mathjax/mathjax-newcm-font](https://github.com/mathjax/MathJax-fonts) | 4.1.3 | Apache-2.0 (package) | app | MathJax's math font, made from New Computer Modern. The New Computer Modern fonts themselves are distributed by their author under the GUST Font License |
| [@modelcontextprotocol/sdk](https://modelcontextprotocol.io) | 1.32.3 | MIT | cli | The MCP server (`combodeck mcp`) |

Workspace packages pull in further transitive dependencies; `pnpm licenses list --prod` lists them all.

## Fonts

| Font | Package | Version | License |
|---|---|---|---|
| Source Sans 3 | [@fontsource/source-sans-3](https://fontsource.org/fonts/source-sans-3) | 5.3.2 | SIL Open Font License 1.1 |
| Source Serif 4 | [@fontsource/source-serif-4](https://fontsource.org/fonts/source-serif-4) | 5.3.2 | SIL Open Font License 1.1 |
| Source Code Pro | [@fontsource/source-code-pro](https://fontsource.org/fonts/source-code-pro) | 5.3.2 | SIL Open Font License 1.1 |

The fonts are by Adobe. The Open Font License lets them be bundled and redistributed, but not sold
on their own, and modified versions may not use the reserved font names.

## Citation styles and locales (Citation Style Language project)

| Work | Where | License |
|---|---|---|
| IEEE, MLA Handbook 9th edition, Chicago Manual of Style 18th edition (author-date), Association for Computing Machinery, and Nature styles, from [citation-style-language/styles](https://github.com/citation-style-language/styles) | `packages/core/src/csl-styles.json` (downloaded December 2026, unchanged) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| APA, Vancouver and Harvard styles, and the CSL locales (en-US, nl-NL, fr-FR, de-DE, es-ES) | inside `@citation-js/plugin-csl` | CC BY-SA 3.0 |

Each style keeps its authors, contributors and `<rights>` notice inside its XML. CC BY-SA asks that
the credit stays with the work and that changed versions are shared under the same license. The
styles are used as data and are not modified.

## Used to build and test (not shipped)

| Package | Version | License |
|---|---|---|
| [electron](https://github.com/electron/electron) | 45.8.2 | MIT (the Electron binary also bundles Chromium and Node.js; their notices ship in its `LICENSES.chromium.html`) |
| [electron-vite](https://electron-vite.org) | 6.0.0 | MIT |
| [vite](https://vite.dev) | 8.4.5 | MIT |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | 6.4.0 | MIT |
| [vitest](https://vitest.dev) | 5.1.2 | MIT |
| [typescript](https://www.typescriptlang.org/) | 7.1.2 | Apache-2.0 |
| [playwright-core](https://playwright.dev) | 1.66.1 | Apache-2.0 |
| [pdfjs-dist](https://mozilla.github.io/pdf.js/) | 6.5.438 | Apache-2.0 |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | 8.0.0 | ISC |
| `@types/node`, `@types/react`, `@types/react-dom` (DefinitelyTyped) | 26.6.12, 19.3.4, 19.3.0 | MIT |

Electron is listed here because it is a dev dependency of the workspace. An installer built from the
app (Phase 3.5) ships the Electron runtime, and its notices must go with it.

## Programs ComboDeck runs when they are installed

ComboDeck does not bundle these. It calls them if the user has them: a TeX distribution (for
`latex` boxes and paper floats, for example TeX Live or MiKTeX), and Python (for scripts behind live
objects). Their licenses apply to the user's own installation.

## Open question: citeproc-js

citeproc-js is offered under the Common Public Attribution License 1.0 or the Affero GPL 1.0, at the
user's choice. CPAL is a weak copyleft license with an attribution requirement: changes to
citeproc-js itself must be shared, and a program built on it must show the attribution its Exhibit B
names. This suits a personal tool. Before ComboDeck is distributed more widely, decide whether to
keep it (and show the attribution in an About box) or move to another CSL engine.
