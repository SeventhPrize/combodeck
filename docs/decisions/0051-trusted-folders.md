# 0051 — Trusted Folders: what a deck may read outside itself

## Context

The v1 safety review (`docs/reviews/v1-safety-performance.md`) looked at what a slide deck from
someone else can do when it is opened. After shell escape (decision 0014) and live scripts (decision
0025) were removed, one way out was left: a deck names files, and ComboDeck reads them.

- A live picture, table or value names a path, which may be absolute or climb out with `../`.
- The deck's theme file and project file (`project.toml`, which names a preamble, a bibliography,
  a CSL style, a TeX root and its inputs) can be anywhere.

What is read is kept: a live picture's last good render is a snapshot in the deck, a live table's
rows and a value's text are in the slide files, and the cited bibliography entries are copied into
the deck. So a deck sent by someone else could name `~/.ssh/id_ed25519.pub`, a tax return as a CSV,
or a private `.bib`, and the content would be inside the deck when the user sends it back. Nothing
runs and nothing is sent by ComboDeck itself: the user has to return the deck. That is still a
plausible path for a slide deck, which is made to be passed around.

## Options

- **Read anything (as before).** Simple; leaks as above.
- **Only the deck's own folder.** Safe, but most real decks follow a figure in `../figures/`, a
  theme shared by a course, a `project.toml` above a paper: every one of them would break.
- **A permission per deck** ("this deck may read outside"). One click lets everything through, and
  is easy to give without reading. It also has to be stored somewhere a deck cannot write.
- **Trusted folders on this computer (chosen).** The user names folders (and ComboDeck adds single
  files the user picks), stored in the app's data folder. A deck reads its own folder and those.

## Choice

- A deck always reads the files in its own folder (a folder deck, or a `.cdh`'s working copy).
- Anything else is read only when it is inside a trusted folder, or is a file the user chose in
  ComboDeck: an Insert dialog (picture, video, table, data merge, value), a theme file, a file
  dropped on the window. The user's own choice is the permission, so it never needs a folder.
- The list is `trusted-folders.json` in the app's data folder, starts empty, and applies to every
  deck. It is never in a deck, so a deck cannot trust anything for itself.
- One gate in core (`setReadGate`, `mayRead`, `readSource`) covers the reads core makes for the
  app (live pictures, tables, values, merge, theme, project and what it names). The app's own
  readers (the live-file watcher, `table:read`, copy as picture, a theme with no deck folder) ask
  `mayRead` too. The CLI and the MCP files backend set no gate: they run as the user, on a deck the
  user pointed them at, and anything that drives them can read the files itself.
- A refused file is not read; the deck keeps showing its last copy (rule 6: never a blank box), and
  the live badge shows it as not read. The canvas shows a bar naming the files, with **Trust Folder
  *name*** when one folder holds them all and is not the home folder, a drive or a root, and
  **Choose Folder** otherwise. File › Trusted Folders lists, adds and removes entries and shows what
  this deck was refused. A change re-reads the live files, the theme and the project at once.
- Tests and the perf script trust their temporary folders with `COMBODECK_TRUSTED_FOLDERS` (a
  path list, never saved).

## Consequences

- A deck someone sends shows its snapshots until the user decides; their own files stay theirs.
- The user's own decks that reach outside their folder show the bar once per folder, then never
  again on this computer.
- Opening a deck with ComboDeck on a second computer asks again there: trust is per computer.
- A deck can still *display* a picture from its own assets or snapshots only; the `combodeck://`
  protocol serves nothing outside the open bundle.
