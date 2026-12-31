# 0005 — Autosave, and merging external edits per file (M1)

**Status:** accepted · 2026-12-24

## Context

"The file is the API" (CLAUDE.md rule 5): scripts and LLMs read and edit the deck bundle while the
app has it open, and the app hot-reloads (SCOPE §6.11). Two questions follow:

1. When does the app write the bundle? PowerPoint saves only when asked. But if the app holds
   unsaved changes, a script or LLM reading the files sees a stale deck, and the app and the files
   can diverge in ways that need a merge dialog.
2. What happens when the files change while the app also has changes?

## Options

- **Explicit save** (PowerPoint): familiar, but the files lag the screen and every external edit
  risks a conflict with unsaved work.
- **Autosave after every change** (Google Slides, VS Code's `afterDelay`): the files always match
  the screen; undo/redo stays in the app.
- External edits: reload everything (loses unsaved in-app work), ask the user (interrupts), or
  **merge per file** (each slide is its own file, so most edits touch different files).

## Decision

- **Autosave.** Once a deck has a folder (Open, or Save As for a new deck), every change writes the
  files that changed, 200 ms after the last change. Only changed files are written, slide files
  before `deck.json`, each via a temporary file and rename. The status bar shows Saved / Saving… /
  Not saved. A never-saved deck lives in memory until Save As. There is no Save command, only
  "Save now" (Ctrl+S) to flush the 200 ms delay.
- **Canonical form, written only when needed.** The app writes pretty-printed JSON. A hand-written
  file in another style is left alone until the app itself changes that slide.
- **The app deletes only what it deleted.** A slide file is removed only when the user deletes that
  slide in the app. Files that `deck.json` does not list are ignored, so a script can write
  `slides/new.json` before adding it to `deck.json`.
- **Watching.** Main watches `deck.json` and `slides/*.json` (chokidar, 150 ms debounce) and
  remembers the exact text it last read or wrote for each file. Its own writes are therefore never
  reported back; any other difference is an external change.
- **Merging.** For an external change the renderer parses the whole bundle. If it is invalid, the
  last good document stays on screen and the status bar shows a red badge with every error (file
  and field), until the files are fixed. If it is valid, the changed files win and every other slide
  keeps its in-app state (`mergeExternal` in core). The result is applied as **one undoable step**
  ("External edit") made of small patches (`DocumentSession.applyExternal` → `reconcile`).
  External edits do not move the view to another slide.

## Consequences

- An LLM can edit the bundle with plain file tools at any time and see the app's latest state in
  the files.
- Undo can revert an external edit; the revert is then written back to disk like any other change.
- Two writers editing the *same* slide within ~200 ms still race (last write wins). That is rare
  for a single user and is acceptable until the local API (M12) gives agents a command channel.
