# 0036 — Single-file decks (`.cdk`) and a Windows launcher

## Context

A deck is a folder (`*.combodeck/`, decision 0003), which is good for diffs, agents and live files but
awkward to email or carry. The user also wanted to start the app without a terminal or asking Claude.
Both are wanted now; both may be replaced by the Phase 3.5 installers, so they are kept small.

## Options

- Extension: `.combodeckz` (like `.svgz`; the scope's first idea) or a short `.cd?`. The user chose
  `.cdk`. Every `.cd?` is taken by something (`.cdr` CorelDRAW, `.cdf` NetCDF, `.cdz` PlayStation disc
  images); `.cdk` belongs only to two old niche programs (Calamus SL, CADKEY).
- Format: a zip of the folder as it is, or a new container. A plain zip keeps the folder the one
  format: unzipped, a `.cdk` is an ordinary bundle.
- Editing: in memory, or unpacked into a working folder. A working folder lets every part of the app
  (watchers, snapshots, the local API, the CLI) work unchanged.

## Choice

- `.cdk` is a zip of the bundle folder (fflate, MIT). `@combodeck/core/node` has `packBundle` and
  `unpackBundle` (which refuses entries that would land outside the folder).
- The app unpacks a `.cdk` into `<user data>/portable/<hash of its path>/<name>.combodeck`, edits that,
  and packs it back 0.8 s after each write, on closing the deck and on quitting. Open takes a `.cdk`
  or a folder's `deck.json` (one dialog cannot choose both files and folders on Windows and Linux).
  Save/Export ▾ › Save a Portable Copy… writes one. The CLI has `pack` and `unpack`.
- Not done yet: changes made to the `.cdk` by another program while it is open are not noticed, and
  the status bar shows the working folder, not the file.
- `scripts/windows/launch.ps1` starts the built app (rebuilding first when a source file is newer
  than the build). `install-launcher.ps1` puts ComboDeck shortcuts on the desktop and in the Start menu
  and opens `.cdk` files with ComboDeck on a double-click (per user, `HKCU\Software\Classes`);
  `uninstall-launcher.ps1` removes them.
