# 0036 — Single-file decks (`.cdh`) and a Windows launcher

> The `.cdh` part is superseded by decision 0044: `.cdh` is now the deck file the app saves, with a
> new layout (old files are not read). The launcher part stands.

## Context

A deck is a folder (`*.combodeck/`, decision 0003), which is good for diffs, agents and live files but
awkward to email or carry. The user also wanted to start the app without a terminal or asking Claude.
Both are wanted now; both may be replaced by the Phase 3.5 installers, so they are kept small.

## Options

- Extension: `.combodeckz` (like `.svgz`; the scope's first idea) or a short `.cd?`. The user chose
  `.cdh` (cEDH, said "CDH", is a Magic: The Gathering format, in keeping with the
  name). Every `.cd?` is taken by something (`.cdr` CorelDRAW, `.cdf` NetCDF, `.cdz` PlayStation disc
  images, `.cdk` Calamus SL and CADKEY); no program is known to use `.cdh`. Its near twin `.chd` is
  MAME's disc image. `.cdk` was used for a day before the switch.
- Format: a zip of the folder as it is, or a new container. A plain zip keeps the folder the one
  format: unzipped, a `.cdh` is an ordinary bundle.
- Editing: in memory, or unpacked into a working folder. A working folder lets every part of the app
  (watchers, snapshots, the local API, the CLI) work unchanged.

## Choice

- `.cdh` is a zip of the bundle folder (fflate, MIT). `@combodeck/core/node` has `packBundle` and
  `unpackBundle` (which refuses entries that would land outside the folder).
- The app unpacks a `.cdh` into `<user data>/portable/<hash of its path>/<name>.combodeck`, edits that,
  and packs it back 0.8 s after each write, on closing the deck and on quitting. Open takes a `.cdh`
  or a folder's `deck.json` (one dialog cannot choose both files and folders on Windows and Linux).
  File ▾ › Save a Portable Copy… writes one. The CLI has `pack` and `unpack`.
- Not done yet: changes made to the `.cdh` by another program while it is open are not noticed, and
  the status bar shows the working folder, not the file.
- `scripts/windows/launch.cjs` starts the built app (rebuilding first when a source file is newer
  than the build); the shortcuts and the `.cdh` type run it with `electron.exe` itself. It replaced
  `launch.ps1` (2026-12-28), which went through PowerShell, `cmd`, Node and Electron's `cli.js`:
  about 0.45 s before Electron started, and a hidden `cmd` and Node process left running beside each
  open deck. Opening the demo `.cdh` by double-click went from about 1.55 s to 1.0 s, most of which is
  now the app itself (Electron's start about 0.4 s, the 6.5 MB renderer script about 0.4 s, showing
  the deck about 0.2 s). `install-launcher.ps1` puts ComboDeck shortcuts on the desktop and in the Start menu
  and opens `.cdh` files with ComboDeck on a double-click (per user, `HKCU\Software\Classes`);
  `uninstall-launcher.ps1` removes them.
- App identity (added after the brand, decision 0042): the app sets the Windows app id
  `ComboDeck.App`, and the installer stamps the same id on both shortcuts (`set-app-id.cjs`, run with
  Electron, since WScript.Shell cannot write it) and on the `.cdh` file type. Without it, Windows
  files the running window, Start's recent list and opened decks under `electron.exe` and shows
  Electron's icon, even though the shortcut has the ComboDeck icon.
