# ComboDeck — notes for Claude Code

Single-user, Linux-first slide editor: PowerPoint-familiar UI, introductory-Illustrator precision,
native TeX math, live file-bound objects, and script/LLM hooks.

- **What and why:** `notes/SCOPE.md` (requirements carry priorities P0–P3).
- **How and in what order:** `notes/PLAN.md` (milestones M0–M12, spikes S1–S4).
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
6. **Live objects never show a blank box.** Keep the last good render; badge stale/missing sources.

## Layout

```
packages/core     model, schema, commands, geometry (no DOM)
packages/render   slide → SVG/HTML renderer (app, export, CLI)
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
- Record any non-obvious design decision in `docs/decisions/NNNN-title.md` (context, options, choice).

## Development environment

- Developed on Windows, targets Linux; CI runs on Ubuntu.
- The repo lives inside OneDrive: **shut OneDrive down before installing, building or testing**
  (`& "C:\Program Files\Microsoft OneDrive\OneDrive.exe" /shutdown`).
- The machine is slow: run installs, builds and test suites one at a time, never in parallel.
- Package manager: pnpm workspaces. Commands will be listed here once the workspace is scaffolded.
