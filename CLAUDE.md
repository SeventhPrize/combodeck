# ComboDeck — notes for Claude Code

Single-user, Linux-first slide editor: PowerPoint-familiar UI, introductory-Illustrator precision,
native TeX math, live file-bound objects, and script/LLM hooks.

- **What and why:** `notes/SCOPE.md` (requirements carry priorities P0–P3).
- **How and in what order:** `notes/PLAN.md` (milestones M0–M12, spikes S1–S4).
- **Set aside for later:** `notes/FUTURE.md` (ideas discussed and measured, with when to revisit).
- Read the relevant section before starting a milestone. Don't build P2/P3 features early.

## Architecture rules (do not break)

1. **One source of truth for logic.** Document model, Zod schema, commands, undo, geometry, units
   and Markdown↔rich-text conversion live in `packages/core` (TypeScript, **no DOM imports**).
   The app, CLI and MCP server use it. The Python SDK is a thin client and never re-implements logic.
2. **Everything is a named command** (`shape.setFill`, `slide.add`, `live.refresh`, …) registered in
   `core`. Ribbon buttons, panels, the local API, CLI and MCP all dispatch commands. Never mutate the
   document directly from UI code.
3. **Undo via Immer patches.** Commands produce patches; undo applies inverses.
4. **Canonical units are points** (1/72 in), float64. Convert to the document unit only in the UI.
   The 9-point reference picker is a view concern.
5. **The file is the API.** Deck bundles (`*.combodeck/`) are pretty-printed JSON, one file per slide,
   validated against the Zod schema. Keep the format human- and LLM-editable; stable object ids.
   The app saves a deck as one `.cdh` file, which is the bundle zipped (decision 0044): the bundle
   stays the format. Paths that leave a deck resolve from its *home* (`deckHome`), never from a
   working folder: use `resolveLiveSource`/`deckRelativePath`, not `resolve(dir, …)`.
6. **Live objects never show a blank box.** Keep the last good render; badge stale/missing sources.

## Layout

```
packages/core     model, schema, commands, geometry (no DOM)
packages/render   slide → HTML/SVG React components (app, export, CLI via renderToStaticMarkup)
packages/app      Electron main + React renderer
packages/cli      `combodeck` command (export, refresh, render, apply, check, mcp)
python/combodeck  thin Python SDK
docs/decisions    short decision records (one per spike or major choice)
examples/         demo deck used by tests
notes/            SCOPE.md, PLAN.md
```

## Conventions

- TypeScript `strict`; no `any` without a comment saying why.
- Tests: Vitest for `core`/`render` (pure logic needs unit tests); Playwright for Electron smoke tests;
  golden-image tests for rendering changes (update goldens deliberately, never blindly).
- Naming: display name **ComboDeck**; every identifier `combodeck` (no hyphen); env vars `COMBODECK_`.
- Line endings are LF (`.gitattributes`); the target platform is Linux.
- Open a deck in dev: `COMBODECK_DECK=examples/demo.combodeck pnpm dev` (or pass a `*.combodeck`
  or `*.cdh` path as an argument). Decks autosave; see `docs/decisions/0005`.
- Colours are `#rrggbb` or theme names; themes are shared JSON files a deck names (`docs/decisions/0011`).
- The deck format is documented in `docs/format.md`; the JSON Schemas in `schema/` are generated
  (`pnpm combodeck schema --write schema`) and a core test checks they are current.
- Record any non-obvious design decision in `docs/decisions/NNNN-title.md` (context, options, choice).
- Every package, font, style or other outside work the project uses is listed with its license in
  `THIRD_PARTY_NOTICES.md`. Update it in the same change that adds, removes or upgrades one, reading
  the license from the installed package.

## Development environment

- Developed on Windows, targets Linux; CI runs on Ubuntu.
- The repo lives inside OneDrive: **shut OneDrive down before installing, building or testing**
  (`& "C:\Program Files\Microsoft OneDrive\OneDrive.exe" /shutdown`).
- The machine is slow: run installs, builds and test suites one at a time, never in parallel.
- Toolchain: Node 26 LTS unpacked at `C:\Users\georg\.local\node` (on the user PATH; in a shell that
  predates it, prepend it: `export PATH="/c/Users/georg/.local/node:$PATH"`), pnpm 12, TypeScript 7
  (native compiler), Vitest 5, Vite 8, electron-vite 6, Electron 45, React 19, Zod 4.
- Electron 45 has no install script: it downloads its binary on first launch.
- pnpm 11+ ignores `onlyBuiltDependencies`; approve install scripts under `allowBuilds:` in
  `pnpm-workspace.yaml` if a dependency ever needs one.

## Commands (run from the repo root)

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app with hot reload (first rebuilds any guide slides whose sources changed) |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm test` | Unit tests in every package |
| `pnpm build` | Build every package (app → `packages/app/out/`, with the guides Help ▾ opens in `out/guides/`, decision 0054) |
| `pnpm start` | Run the built app (add a deck's full path to open it) |
| `pnpm dist` | Build this platform's installers into `packages/app/dist/` (decision 0052; releases are built by `.github/workflows/release.yml` on a `v*` tag). `node packages/app/scripts/checkPackage.mjs` and `smokePackage.mjs` check the packaged app |
| `pnpm smoke` | Build the app, launch it in smoke mode, exit 0 if the window and slide render |
| `pnpm smoke:dev` | The same against the dev server (`electron-vite dev`) on a copy of the demo deck; fails if any equation does not render (catches dev-only bundling bugs) |
| `pnpm e2e` | Build the app and run the end-to-end tests in `packages/app/e2e/` (Playwright drives Electron; `node --test`) |
| `pnpm --filter @combodeck/app exec node scripts/smoke.mjs shot.png` | Smoke run that also saves a screenshot (build first) |
| `pnpm sandbox <phase> [--reset]` | Build that phase's hands-on test deck (`testing/phase-<n>/`) in `~/combodeck-sandbox/phase-<n>/` and open it with `pnpm dev`. Every phase ends with one: a slide per feature area, each with numbered checks for the user. `pnpm sandbox guide-<name>` builds a user-guide deck from `guides/<name>/` instead |
| User guides | Each guide is `docs/guide/<id>.md` plus example slides in `guides/<id>/deck.mjs`, listed in `packages/app/src/shared/guides.ts` (the Help ▾ order). Help › Example Slides opens a practice copy in a temporary folder; Help › User Guides opens the page in the guide window (decision 0054) |
| Guides for AI agents | `docs/ai/*.md`: `instructions.md` is the MCP server's instructions, the rest are served by `read_guide` and `combodeck guide <topic>` (decision 0055). After editing one, run `node scripts/aiGuides.mjs` (a CLI test fails until you do); each `json` block in `recipes.md` is applied to a new deck by a test |
| `pnpm perf [--slides N] [--keep]` | Build a 100-slide deck (or N) and time the built app on it: opening, changing slides, editing, the slide show (decision 0033) |
| `node packages/app/scripts/guideShots.mjs` | Retake the screenshots in `docs/guide/images/` from the built app |
| `pnpm combodeck <cmd> …` | The CLI: `check`, `apply`, `refresh`, `export`, `render --png`, `pack`, `unpack`, `theme`, `commands`, `schema`, `guide` (see `docs/format.md`) |
| `scripts\windows\install-launcher.ps1` | Desktop and Start-menu shortcuts that start the built app (`launch.cjs`, run by Electron, rebuilds it when stale), and `.cdh` files opening on a double-click (decision 0036). For running from source; the installer replaces it (decision 0052) |

Smoke mode is driven by env vars `COMBODECK_SMOKE=1` and `COMBODECK_SMOKE_SCREENSHOT=<png>`; it also
works with `pnpm dev`. Use a screenshot to check UI changes visually.
