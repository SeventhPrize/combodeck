# 0044 — `.cdh` is the deck file

## Context

Decision 0036 added `.cdh` (a zipped bundle folder) as a way to send a deck, and called that code
throwaway. The user wants `.cdh` to be the standard deck file, as `.pptx` is for PowerPoint: Save,
Save As, New and Open work with one file, and the folder form is for people who want it.

Before this change, a `.cdh` was edited in a working folder under the app's data folder. Any path
that left the deck (`../theme.json`, a `project.toml` beside the deck, a live figure in `../figures/`)
was resolved from that working folder, so it pointed into the app's data folder and broke. Nobody
noticed while `.cdh` was only for sending.

Architecture rule 5 (CLAUDE.md) says "the file is the API": pretty-printed JSON, one file per slide,
editable by people and LLMs. A zip is not editable in place.

## Options

- **Keep folders as the standard.** Best for Git and scripts. Worst for everyone else: a folder
  cannot be emailed, attached or double-clicked, and the user's other tools all save one file.
- **A new container** (SQLite, or a custom binary). Fast partial writes, but it is a second format
  with nothing for a person to open.
- **A zip of the bundle folder** (as in 0036, cleaned up). Unzipped, it is the folder format exactly,
  so rule 5 still holds one step away: `combodeck unpack`, or any unzip tool.

## Choice

A zip of the bundle folder, with a layout chosen for this job. Old `.cdh` files are not read (the
user approved breaking them: only test builds wrote them).

**Layout.**

- The first entry is `mimetype`, stored (not compressed), holding `application/vnd.combodeck+zip`,
  as ODF and EPUB do. A program reading the first bytes of the file finds the type at byte 38.
- Then the bundle's files at the zip's root: `deck.json`, `slides/` in name order, then the rest
  (`assets/`, `snapshots/`) in name order. Unzipped, a `.cdh` is a bundle folder.
- JSON is compressed (deflate level 6). Pictures, videos, audio, PDFs and fonts are stored as they are:
  they are already compressed, and storing them makes packing a deck with a video fast.
- Every entry has the same date (1980-01-01), so packing the same deck twice gives the same bytes.
  The app uses this to tell its own writes from another program's, and sync services and Git do not
  see a change when nothing changed.
- Half-written `.tmp` files and operating-system litter (`.DS_Store`, `Thumbs.db`, `desktop.ini`) are
  left out. An entry that would land outside the folder (`../x`, `/x`, `C:x`) makes the file invalid.
- A file without the `mimetype` entry is refused. A zip that holds a `deck.json` but no `mimetype` gets
  a message saying it is from an early test build and can be unzipped.

**Home.** The app still edits a working copy under `<user data>/portable/<hash of path>/`. Core keeps
a map from that working folder to the deck's *home*: the `.cdh` as a folder beside itself
(`courses/talk.cdh` → `courses/talk.combodeck`). `setDeckHome`, `deckHome`, `resolveLiveSource` and
`deckRelativePath` use it: a path inside the deck is read from the working copy, and a path that
leaves the deck is resolved from the home. So `../theme.json` beside `talk.cdh` is found exactly as it
is beside `talk.combodeck/`, and `project.toml` is looked for from the `.cdh`'s folder up. Theme
dialogs suggest new theme files beside the `.cdh`. Live scripts are trusted per home, so trust stays
with the file, not with the working copy.

**Saving.** The app packs the working copy 1.2 s after the last write, one pack at a time, and on
closing the deck and quitting. An `unsaved` marker beside the working copy exists from a write until
the next successful pack.

**Lock.** Opening a `.cdh` writes `.~lock.<name>.cdh#` beside it (LibreOffice's form; hidden on
Windows). It records the app, the computer and the process. A second window, or a second computer
through a synced folder, asks: Cancel or Open Anyway. Open Anyway gives that window a working copy of
its own and does not take the lock. A lock whose process is gone on the same computer is ignored. Save
As refuses to overwrite a `.cdh` that is open elsewhere.

**Recovery.** If the `unsaved` marker is there when a `.cdh` opens, the last session ended before
packing. The app offers Recover (keep the working copy and pack it into the file) or Discard (open the
file as it is).

**Outside changes.** The open `.cdh` is watched. When its bytes differ from the app's last pack,
`syncFromPack` rewrites only the files that differ in the working copy and removes the ones the zip
lacks. The bundle watcher then passes those on as it does for a hand edit of a folder deck
(decision 0005).

**App.** Save As writes a `.cdh` by default. File ▾ › Save as Folder writes a bundle folder (for Git
and scripts). Save a Copy writes a `.cdh` and keeps working in the deck that is open. Open lists `.cdh`
files first and still takes a folder's `deck.json`. The File menu shows the `.cdh` path, not the
working folder. Show Deck Folder shows the `.cdh` selected.

**CLI.** Every command that takes a deck takes a `.cdh` too. It unpacks into a scratch folder with
the home set, runs, and packs back only if the command changed a file (so `check`, `outline` and
`export --no-refresh` leave the file's bytes alone). `combodeck new x.cdh` makes a file deck. `mcp x.cdh`
serves the deck through the app that has it open (the app advertises the `.cdh` in its instance file),
and says to open it there otherwise.
`render` and `export` pass the home to the export window.

**Rule 5.** Unchanged in spirit: the format is still the bundle folder, and `.cdh` is that folder
zipped. CLAUDE.md notes that tools wanting to edit files in place should unpack a `.cdh` or work on a
folder deck.

## Not done

- Opening a `.cdh` still unpacks every file, and packing rewrites the whole zip. That is fast enough
  for decks of a few hundred MB; streaming or an append-only zip can come later if a deck with long
  videos is slow.
- Working folders of decks that were closed cleanly are removed. Those left by a crash wait for
  recovery. The housekeeping in PLAN.md Phase 3.5 should delete ones unused for a week.
- The Python SDK opens a `.cdh` too: through the app when it has the file open, else through the CLI
  (which unpacks and repacks it on every call, so a long Python batch is faster on a folder deck).
