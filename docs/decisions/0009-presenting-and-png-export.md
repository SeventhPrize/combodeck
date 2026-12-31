# 0009 — Presenting and PNG export

**Context.** M5 needs a slide show (full screen, next/previous, counter) and PNG export per slide.
Both must draw exactly what the canvas and the PDF draw, including math and live pictures.

## Slide show

**Options.** (a) A second, full-screen `BrowserWindow` that receives the deck over IPC. (b) An
overlay inside the editor window, switched to full screen by main.

**Choice: (b).** The overlay reuses the editor's React tree, so math (MathJax cache, macros) and
live pictures (the picture store, double-buffered swaps) work with no extra plumbing, and a live
figure that changes during the talk updates on screen. Presenter view on a second display
(SCOPE P2) will need option (a); it can render the same `SlideContent` component.

- `F5` starts from the first slide, `Shift+F5` from the current one (as in PowerPoint); also the
  *Slide Show* ribbon tab.
- Next: →, ↓, Space, Enter, Page Down, N, click. Previous: ←, ↑, Backspace, Page Up, P,
  right-click. Home/End jump; Esc leaves. After the last slide comes an end screen.
- The overlay takes keys in the capture phase and stops them, so editing shortcuts cannot change
  the deck during a talk.
- The counter shows for 1.5 s after each move; the cursor hides after 2 s without movement.

## PNG export

**Options.** (a) `capturePage` on a hidden window sized to the slide × scale. (b) The DevTools
`Page.captureScreenshot` command with a clip rectangle and a scale, on the print page used for PDF.

**Choice: (b), in an offscreen-rendered window.** The clip-and-scale screenshot gives any
resolution without resizing a window (windows larger than the screen get clamped on some
platforms), and it reuses the PDF print page unchanged: one layout, two outputs. A plain hidden
window never paints, so the screenshot waits forever; offscreen rendering (`offscreen: true`)
paints without being shown.

Resolution is chosen in dpi (96, 150, 192, 300; default 192, i.e. 2× for a 960 × 540 pt slide →
2560 × 1440 px). Files are `<deck title>-NN.png` in a chosen folder.
