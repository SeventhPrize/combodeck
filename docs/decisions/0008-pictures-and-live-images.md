# 0008 — Pictures: one `image` object, snapshots by convention, a `combodeck://` protocol (M4)

**Status:** accepted · 2026-12-24

## Context

M4 adds live pictures (SCOPE §6.9, P0): a rectangle bound to a PNG, JPEG or SVG file that refreshes
when the file changes, badges a stale or missing source, keeps a snapshot so the deck opens on
another machine, and can be frozen or converted to a static picture. The watcher mechanics come
from spike S3 (decision 0003). Done-check: S3's matplotlib loop drives a live figure in the app
with no glitches.

## Decision

- **One object type, `image`.** A static picture has `src` (a file inside the bundle,
  `assets/…`); a live one has `live: { path, frozen }`, with `path` relative to the deck folder
  (absolute only if the deck was never saved). Exactly one of the two is set. `fit` is `contain`
  (as large as fits, aspect kept, centered); other fits are P1. Named commands: `image.freeze`,
  `image.setSource`, `image.makeStatic` (plus the usual `object.*`).
- **Snapshots live at `snapshots/<object id>.<ext>`** by convention and are not referenced from the
  JSON. They are derived data like a cache, but kept (and committed) because they are what another
  machine shows. Main writes one whenever a complete new version arrives, and only when its bytes
  changed, so opening a deck does not dirty it. Orphaned snapshots (deleted pictures) are left for
  a future `combodeck check --fix`.
- **Live refreshes are not document changes.** A new version of the source changes what is shown
  and the snapshot file, never the slide JSON, so it creates no undo step and no autosave write.
  Provenance (path, modified time, SHA-256) is held in memory and shown on hover and in the panel.
- **Serving images: a privileged `combodeck://` scheme** handled in main.
  `combodeck://bundle/<path>` serves files of the open deck (paths cannot escape the folder);
  `combodeck://live/<id>/<hash>` serves the last *complete* bytes main has read (S3's completeness
  check), never the file on disk, so a renderer can never load a half-written file. The page's CSP
  allows `img-src combodeck:`.
- **Double buffering in the renderer** (decision 0003): a new URL is decoded off screen and swapped
  in only when `decode()` succeeds and no newer version has started. Missing / unreadable sources
  keep the last good image and show a badge (canvas only; never in exports).
- **Exports** use the same components; the PDF window receives each live picture's current URL (or
  its snapshot) and waits for every image to decode before printing.
- **Save As** copies `assets/` and `snapshots/` and re-expresses relative live paths against the new
  folder (one undo step).

## Results

- e2e `m4-live.test.mjs`: insert, follow slow half-written rewrites (0 broken images), missing
  badge, freeze/unfreeze, PDF (1 embedded image), reopen from snapshot with the source deleted,
  convert to static, static insert.
- matplotlib loop (30 frames, 8×5 in at 150 dpi, one every 0.5 s): all 30 frames shown, 0 broken.
