# Future work

Ideas that were discussed, measured and deliberately set aside. Each entry says what was decided,
why, and what would make it worth revisiting. Nothing here is planned; `PLAN.md` holds the plan.

## Pictures on Ctrl+C for other apps (discussed 2026-12-28)

**What we do.** Ctrl+C writes ComboDeck's own clipboard type plus plain text and HTML when the
selection has text, plus the picture's own bytes when the selection is one picture (decision 0046).
Shapes without text give other apps a one-sentence signpost to Copy as PNG (decision 0049). Ctrl+C
never draws a picture. **Copy as PNG** (right-click menu, Ctrl+Shift+C) is the explicit way to put a
drawing of the selection on the clipboard for other apps.

**Why.** Copying and pasting complex groups of shapes inside ComboDeck is routine, while pasting them
into another app as a picture is rare (perhaps 1% of copies). Drawing a PNG on every Ctrl+C would pay
the cost on every copy for the sake of that rare paste. Electron writes every clipboard format at the
moment of copying, so there is no way to promise a picture and draw it only when another app pastes.

### Options measured (one machine, two shapes selected)

| Route | Time per copy | Notes |
|---|---|---|
| Copy as PNG today (hidden print window created per copy, `Page.captureScreenshot` at 192 dpi) | 450–510 ms | No memory held between copies |
| Screenshot of the editor (`capturePage` of the selection's bounding box) | about 15 ms as-is; about 33 ms with the handles hidden for the shot | Screen resolution only (about 60 dpi at zoom 0.555 on a 1.5× display); white slide behind, overlapping objects included, off-screen parts lost, edge strokes clipped without padding; the handles blink for two frames. Of the 33 ms, PNG encoding is about 4 ms and the clipboard write about 3 ms; the rest is waiting for two screen refreshes, so another file type saves almost nothing. Set aside in favour of the signpost (decision 0049) |
| Warm hidden print window, kept open between copies | first 460 ms, then 105–140 ms | Holds about 140 MB while warm (renderer tab 137 MB; editor tab 145 MB, browser 156 MB, GPU 167 MB for comparison) |

Complex groups would take longer than these two-shape figures.

### Ideas

- **Warm window for Copy as PNG only.** Keep the hidden print window open after the first Copy as
  PNG and close it after a few idle minutes. Saves about 0.35 s on an explicit, rare action, at the
  cost of memory while warm and a second page to keep in step with the editor.
- **Slim drawing page.** Instead of the full app page, the print window loads a page with only slide
  rendering and what it needs. Prototyped and measured 2026-12-28, then dropped:
  - A cold Copy as PNG (two shapes, built app) spends about 15 ms creating the window, about 80 ms
    loading the HTML, about 270 ms loading and running the script, about 60 ms drawing the slide,
    and about 95 ms on the screenshot.
  - A second entry page (`print.html`) cut the print page's script from 6.5 MB to 4.4 MB. That took
    decoupling `latex/fullMath.tsx` from the editor store (it imports it only for the preamble in
    its cache key) and loading the laser-cut code (opentype.js) on demand.
  - Side by side, a copy went from about 470 ms to about 440 ms. What remains in the 4.4 MB is
    what a print page runs anyway: MathJax and its font (1.6 MB), the citation styles (1.07 MB),
    React, Zod, highlight.js. Parsing the editor code it skipped was cheap.
  - About 30 ms was not worth a second entry page, shared chunks in the editor's build, and the
    dev-server path. A real gain would need MathJax and citations loaded only for decks that use
    them, for perhaps another 50–100 ms; only a warm window (about 0.1 s per copy) changes the
    picture.
- **Editor screenshot as a quick picture.** Grab the selection's rectangle from the editor with
  handles hidden. Very fast, but only screen resolution and only what is visible.
- **Delayed rendering ourselves.** A native addon that promises a PNG on Ctrl+C and draws it only when
  another app pastes. Far too much work and risk for the rare case:
  - Windows (OLE `IDataObject`), about one to two weeks. Windows wants the data synchronously when a
    paste asks for it, so the main process would block for 0.1–0.5 s while another window draws;
    Windows also asks for every promised format when the app quits.
  - X11, about a week. Any client may own the clipboard, so this is the easiest.
  - Wayland is blocked on GNOME. Setting the clipboard needs an input serial from a focused surface,
    which belongs to Chromium's connection, not the addon's. The clipboard-manager protocol
    (`ext-data-control`) avoids that, but Mutter doesn't support it (KDE and wlroots do); the only
    GNOME workaround is flashing an invisible window to grab focus.
  - The addon brings a native build pipeline: prebuilt binaries per Electron version, OS and CPU,
    and CI for them. ComboDeck ships no native code today.
  - Clipboard managers and Windows clipboard history (Win+V) often fetch an image right after a copy
    to keep it, which would force the draw on every copy anyway (not measured).
- **Forking Chromium.** Its clipboard code already serves data on request but fills its store at
  copy time. Changing that means an Electron fork with hours-long builds and a rebase every release.
  Out of proportion.

### Chromium's delayed clipboard rendering (checked 2026-12-28)

A Microsoft-led proposal adds an opt-in callback to `ClipboardItem` so a page draws a format only
when another app pastes it (Chrome Platform Status feature 5124936324087808, W3C TAG review 925).

- Proposed March 2023 and still at "Prototype a solution": no flag, no developer or origin trial, no
  target milestone, no estimated shipping year, no intent to ship. No substantive update since 2024.
- Planned for **Windows only**; Chromium says the other platforms lack the API, so Linux, ComboDeck's
  target, would not get it at first.
- The TAG review is closed with the feature limited to built-in formats (`image/png` included);
  Firefox and WebKit are positive.
- Estimate (a judgement, not a published plan): not on Windows before 2028 if ever, Linux later or
  never. Electron picks up a recent Chromium every release, so it would arrive in Electron within a
  few months of Chrome.

Don't wait for it: objects and text on Ctrl+C plus the explicit Copy as PNG is the long-term design,
not a stopgap.

### When to revisit

- Chromium ships delayed clipboard rendering on Linux (check the Chrome Platform Status entry above).
  Electron would inherit it, and ComboDeck could then promise a PNG on Ctrl+C and draw it only when
  another app pastes.
- Copy as PNG becomes a frequent action and its half-second delay starts to grate: build the warm
  window with the slim drawing page, close it when idle, and measure before committing.

## Faster edits and startup on long decks (measured 2026-12-28, v1 review)

**What we do.** On a 100-slide deck an edit takes about two frames (drag 30 ms, typing 19 ms per
character, next slide 50 ms); on a 6-slide deck about one. Opening takes about 1.5 s, of which
about 0.75 s is Electron's start and the loading page's fade. See
`docs/reviews/v1-safety-performance.md`.

**What is left.** A profile of 60 drag steps on 100 slides found, per step: the thumbnails'
comparison of their slide's numbering and equations (about 1.5 ms), slide numbers, sections and
block numbers rebuilt for each deck state (about 1.3 ms), and the inherited objects of the shown
slide. Caching numbers and sections by the deck's structure (slide order, parents, hidden flags)
rather than by the slide list, and comparing thumbnails by a key computed once per deck state,
would take a few milliseconds off each edit. citeproc (about 1 MB of the 6.2 MB startup script)
could load on demand if core's citation functions became asynchronous.

**Revisit when** decks of 200+ slides are common, or an edit on a long deck takes three frames.
