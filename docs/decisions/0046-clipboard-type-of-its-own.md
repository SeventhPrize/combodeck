# 0046 — Copied objects in a clipboard type of ComboDeck's own

## Context

Decision 0041 put copied objects inside the HTML on the clipboard, in a `data-combodeck-objects`
attribute. Every copy therefore had HTML, even a rectangle with no text. Pasting that rectangle into
Word or a mail gave an empty line or nothing visible, and the user could not tell whether the copy
had failed. The user asked that objects other apps cannot show give them nothing at all.

## Options

- **Keep the HTML attribute** and accept the empty pastes.
- **Keep the objects in the app's memory** and put an empty text on the clipboard. Other apps paste
  nothing, but copying between two ComboDeck processes stops working, and an empty text still
  replaces what the user had copied before.
- **A clipboard type of ComboDeck's own (chosen).** Chromium's web custom formats
  (`web application/x-combodeck`) work on Windows, macOS and Linux. On Windows they show up only as
  "Web Custom Format0" and "Web Custom Format Map", which no other app pastes. Decision 0041 ruled
  custom types out because Electron's own calls did not carry them across platforms; this Chromium
  mechanism does. A probe on Electron 45 confirmed the round trip and what Windows sees.

## Choice

Copy writes, in one clipboard write:

- the objects' JSON (the `combodeck-objects` payload) in `web application/x-combodeck`, always;
- plain text and HTML only when the objects show text. Equations give their TeX (`$…$`, or `$$…$$`
  for a display equation), LaTeX boxes and code their source;
- a PNG only when the copy is a single PNG or JPEG picture: its own file, with its crop, read and
  converted in the main process (no rendering, so it is cheap). For a live picture this is what it
  shows now. SVG and PDF pictures, rotation, flips and opacity are left out; Copy as PNG draws the
  selection as shown.

A mixed selection gives other apps its text alone. Paste reads the private type first, then JSON
text, then text, then a picture. The HTML attribute is no longer written or read; copies made by
earlier builds do not paste back as objects.

Core keeps the rules (`clipboardPicture`, `clipboardHtml` returning '' without text,
`CLIPBOARD_MIME`); the main process does the clipboard I/O and the picture conversion.

Later: decision 0049 replaces "nothing" for shapes without text with a one-sentence signpost to
Copy as PNG, which ComboDeck itself never pastes.
