# 0041 · Clipboard formats and the object menu

*Decision 0046 replaces the HTML attribute below with a clipboard type of ComboDeck's own, and gives
other apps nothing for objects without text.*

**Context.** Copy put only JSON on the clipboard, so pasting a text box into a document or a mail
gave the JSON, not the words. Copying a picture was not possible at all. PowerPoint offers many
formats cheaply because Windows lets it promise a format and draw it only when another program asks
(delayed rendering). Electron writes every format at the moment of copying, and on Linux (Wayland)
only Chromium's own connection can own the clipboard, so a promise-later format cannot be added from
outside. Any format written on Ctrl+C is paid for on every copy.

## Options

1. **Write everything on every copy** (text, HTML, PNG, SVG). Rendering a PNG opens a hidden
   window and takes a fraction of a second to seconds; every Ctrl+C would pay it.
2. **Cheap formats on Ctrl+C, the costly ones as explicit commands (chosen).**
3. **A custom MIME type for the objects** next to text and HTML. Electron 45's clipboard writes text,
   HTML and images; custom types are not portable across the three platforms.

## Choice

Option 2. Ctrl+C writes plain text and HTML in one write (`clipboard.write` with one
`ClipboardItem`, atomically). The HTML's outer element carries the objects' JSON in a
`data-combodeck-objects` attribute, a trick Figma also uses: other programs ignore it, and
ComboDeck reads it back on paste. Core builds both (`objectsPlainText`, `clipboardHtml`,
`clipboardHtmlPayload` in `clipboard.ts`), without the DOM. JSON text still pastes as objects, so
objects can still go through an editor or an LLM; Copy as › JSON writes it.

Copy as › PNG renders a copy of the slide holding only the selection on the print page (as Export
Images does), cropped to the selection, with no slide background and a transparent default
background, at 192 dpi. Copy as › SVG takes the cut-file drawing (decision 0028) with fills, and
crops its view box to the selection. Both are on demand, so nothing slows plain copying.

**The right-click menu.** The canvas has its own menu (`ObjectMenu.tsx`), in three forms:

- **Objects:** Cut, Copy as Object(s), Copy as PNG, Copy as ▸ (SVG, Text, JSON), Duplicate, Delete; Copy Look, Paste Look;
  Order ▸, Align ▸ (Align to Slide for one object; Distribute with three or more), Flip ▸;
  Group, Ungroup and Release Mask when they apply; Combine Shapes ▸ for two or more shapes; items
  for the kind of object (crop and change a picture, table rows and cells, convert to path, outline
  stroke, text to outlines, detach a symbol), shown only when they apply; Rename, Lock, Hide.
- **An object inherited from the parent slide:** Hide on This Slide, Go to Parent Slide.
- **The empty slide:** Paste, Select All, grid and guides, Slide Size, Theme.

Paste is not in the object menu: it would add new objects to the slide rather than put anything
into the object clicked, which the menu would suggest. The empty slide's menu has it, and Ctrl+V
works as before. Rotation is not in the menu either: turning is a matter of degrees, done with the rotate handle or the
panel's angle field, and stepping by 15° through repeated right-clicks would be slow. What does not
apply is left out; what applies but cannot run now is greyed. Right-clicking an object
that is not selected selects it first. Shift+F10 and the Menu key open it beside the selection, with
the arrow keys moving through items and submenus. The plain item reads "Copy as Object" rather than
listing its formats, so nobody expects it to give a picture. Copy as PNG sits beside it, outside the
submenu, since a picture is what other apps most often want (a stopgap until Ctrl+C itself can add
one; measured at 0.5 to 0.75 s per picture on the development machine, too slow for every copy).

Right-clicking text being typed shows the window's own text menu (Cut, Copy, Paste, Paste as Plain
Text, Select All) with spelling suggestions, from the main process's `context-menu` event.

**Objects past the slide's edge.** The editor draws the slide with `overflow: visible`, so an object
that runs past the edge shows in full on the grey area around the slide, as in PowerPoint. The
slide show, thumbnails and every export still cut at the edge. The overflow is not faded.
