# 0010 — The CLI and command scripts (M6)

**Status:** accepted · 2026-12-24

## Context

M6 opens the deck to scripts and LLM agents: a published schema, a format description, and a
`combodeck` command with `check`, `apply`, `refresh`, `export` and `render`. Two parts are not
obvious: how a command-line tool renders slides (math, fonts, pictures) exactly like the app, and
what an agent writes to change a deck.

## Rendering from the CLI

**Options.** (a) Server-side render with `renderToStaticMarkup` and a separate headless browser.
(b) Start the built Electron app without a window and reuse its export code.

**Choice: (b).** `combodeck export` / `render` spawn Electron with `COMBODECK_EXPORT=<job>`; main
loads the bundle, renders with the same print page as the app's own export (decisions 0004,
0009), writes the files, prints one `COMBODECK_EXPORT_OK {files}` line and exits. One renderer
means CLI output can never differ from the app. Cost: `pnpm build` must have run, and servers need
a display (`xvfb-run`), like the smoke test. Startup is about 1–2 s.

`export` and `render` first refresh live-picture snapshots from their sources (`--no-refresh` to
skip), then draw from the snapshots: the same "last good render" rule as the app.

## Command scripts

A script is a JSON list of `{ "command", "args" }` steps using the same named commands as the
ribbon (CLAUDE.md rule 2), applied all or nothing (`runScript` in core), then saved with the
normal per-file diff. Agents can also just edit the JSON files; scripts are for when validation,
fresh ids or geometry helpers matter.

Two conveniences, both kept small:

- `object.add` accepts a text object's `content` as a string: lines are paragraphs, `$…$` inline
  math, `$$…$$` display math (`docFromPlainText`, the inverse of `plainText`). This lives in the
  core command, so the MCP server and local API get it too. Full Markdown input is M12.
- `combodeck apply` fills in a picture's missing size (and position) from the image file, as
  Insert › Picture does. This is file I/O, so it is in the CLI, using core's `defaultPictureBox`.

## Schema

`schema/deck.schema.json` and `schema/slide.schema.json` are generated from the Zod schemas
(`z.toJSONSchema`, input side, so fields with defaults are optional) and checked in; a core test
fails if they drift (`pnpm combodeck schema --write schema` regenerates). The "exactly one of
`src` / `live`" rule for pictures cannot be expressed there; `combodeck check` enforces it.

## Consequences

- The CLI runs TypeScript sources directly (Node 26 type stripping), so it needs no build step of
  its own; it must stay on erasable TypeScript syntax (already required by `tsconfig.base.json`).
- Snapshot refresh and the image completeness check moved into core (`refreshSnapshots`,
  `isCompleteImage`) so the app and the CLI share them.
