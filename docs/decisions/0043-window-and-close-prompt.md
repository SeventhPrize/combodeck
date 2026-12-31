# 0043 — Opening maximized, and asking to save on close

## Context

The window opened at a fixed 1400 × 900, smaller than most screens. Closing asked about unsaved
changes only with AutoSave off: a new deck that was never saved closed without a word, and so did a
deck whose last save had failed.

## Options

- Window: keep the fixed size, remember the last size and place, or open maximized. True full
  screen (no title bar or taskbar) suits the slide show, not editing.
- Closing: ask only with AutoSave off (as before), or ask whenever the document is not safely on
  disk, as PowerPoint does.

## Choice

- **Open maximized**, as PowerPoint does. `COMBODECK_WINDOW=normal` keeps the set size; the
  end-to-end tests use it so their layouts do not depend on the screen. Smoke runs are unchanged.
- **Ask on close whenever work would be lost**, in PowerPoint's words: "Do you want to save changes
  to "<deck title>"?". The renderer tells main why the deck is unsaved, and the question says so:
  - a new deck with changes (never saved): **Save** (which asks where), **Don't Save**, **Cancel**;
  - changes waiting with AutoSave off, or a failed save: **Save**, **Save As**, **Don't Save**,
    **Cancel**.

  A new deck whose changes were all undone closes without asking. Save and Save As close the window
  only once the save succeeds; cancelling the Save As dialog keeps the window open.
- **Close Window and Quit close the window as its title bar does** (`window:requestClose` in main).
  They used to call `window.close()` in the page, which closes without the main process's `close`
  event, so they skipped the question even with AutoSave off.
