# 0031 — Presenting tools and presenter view (M26)

## Context

Phase 3 adds the tools a lecturer reaches for while presenting: a pen, a laser pointer, a
rectangle to highlight part of a slide, and a presenter view with notes (math included), a timer
and the next slide. The user asked for the show's controls to stay minimal: next, previous, erase
all ink and Escape, plus the four pointer modes (arrow, pen, laser, highlight).

## Choices

- **Ink is for the show only.** Pen strokes and highlight boxes are kept per slide while the show
  runs (going back to a slide shows its ink again) and are dropped when it ends. They are never
  written to the deck: annotating a deck is editing, and the drawing tools do that. Ink is stored
  in slide points, so the same strokes draw at any scale on any screen.
- **Keys.** Ctrl+P pen, Ctrl+L laser, Ctrl+A arrow (each toggles back to the arrow), H highlight,
  E erase all ink on the slide. These are PowerPoint's keys where PowerPoint has one; H is new.
  With the arrow a click goes to the next slide; with the other tools a click draws.
  Home/End, blackout (B/W) and go-to-number were left out at the user's request.
- **Presenter view (Alt+F5)** shows the current slide (ink can be drawn on it), the next slide,
  the notes and a timer, with buttons for every key. On a single screen it stands alone; with a
  second screen, an audience window shows the slide full screen there.
- **One React tree for both windows.** The audience window is a blank window of the renderer's
  origin (`window.open`, allowed by the main process only under the name `combodeck-audience`
  and placed full screen on the other display). The renderer copies its style sheets into it and
  draws the audience view there through a portal. The slide, the ink and the laser dot are the
  same state, so the two screens never drift and nothing is sent between processes. The other
  option, a second renderer that receives the show state by IPC, would need the deck and every
  stroke serialised on each change.
- **Testing on one screen.** `COMBODECK_AUDIENCE=window` opens the audience window as a 960×540
  window on the same screen, so the end-to-end test can check it.
