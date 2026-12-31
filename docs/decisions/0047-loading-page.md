# 0047 — A loading page, not a split renderer script

## Context

Opening a deck took about 1 s from the click to the slide, with nothing on screen for most of it.
The window appeared only when the slide did. The renderer's script is one 6.5 MB file, and the user
asked first for that script to be split so opening is faster. Then, separately, for a page like
PowerPoint's that shows at once, so the app is seen to react.

## Measurements (the demo deck as a `.cdh`, built app, this machine)

Opening breaks down as: Electron starting, about 0.07 s; the main process ready and the window
created, about 0.3 s; the renderer reading and running its script, about 0.37 s; the deck drawn,
about 0.22 s.

The largest parts of the script that a deck may not need: MathJax with its base font (1.6 MB),
citeproc with its styles and locales (1.07 MB), and opentype.js (0.46 MB). As an upper bound, a
build that left all three out entirely took about 0.80 s to the slide against 0.98 s: at most 0.18 s
saved, before counting the cost of loading them later.

## Options

- **Split the script** (load MathJax, citeproc and opentype.js on demand). At most 0.18 s, for an
  asynchronous seam in core's citation code and in math rendering. The user had set the bar at
  0.5 s for that complexity and risk; this does not reach it. Not done.
- **A loading page (chosen).** The window shows at once with the ComboDeck mark, the name of the deck
  being opened and a moving bar, and fades to the app once the deck is on screen.

## Choice

- `index.html` holds the loading page as plain HTML and CSS, and `public/splash.js`, a tiny plain
  script, writes "Opening <file>" from the `?deck=` that main passes.
- The renderer's entry (`main.tsx`) is now tiny: it waits for one painted frame, then imports the app
  (`boot.tsx`). Chromium runs a local module script before painting anything, so with the 6.5 MB
  script as the entry the page would never paint before the app. The PDF export window and spike
  pages import at once: they are hidden or show no loading page, and a hidden window may never
  paint a frame.
- Main shows the window as soon as it is created instead of at the page's first paint. The window's
  background is the loading page's colour, so nothing flashes.
- The app fades the page out after `startup()` has opened the deck (or failed to) and two frames
  have painted, and then removes it.
- Smoke mode waits for the page to go (up to 30 s) instead of a fixed 1.5 s; the end-to-end helper
  waits for it too, so clicks never land on it.

Result: the window appears about 0.53 s after the click, against 0.83 to 1.12 s before. The deck shows
at about the same time as before (about 1.1 s).
