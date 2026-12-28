# 0049 — A signpost on the clipboard for shapes, and Ctrl+Shift+C for Copy as PNG

## Context

Decision 0046 gave other apps nothing when the copied objects show no text and are not a lone
picture: a rectangle, a line, a drawing made of shapes. Pasting such a copy into Word, a mail or a
chat did nothing, and the Paste button there stayed off. A silent failure tells the user something
is wrong but not what, and can read as a bug in ComboDeck rather than "this is the wrong way to copy
a picture".

Putting a picture on the clipboard at every Ctrl+C was measured and set aside (`notes/FUTURE.md`):

- Drawing it properly in a hidden window costs about 0.45 s per copy, or about 0.1 s with a window
  kept warm (about 140 MB while warm).
- A screenshot of the selection's rectangle in the editor costs about 33 ms with the handles hidden
  for the shot, close to the floor of two screen refreshes. The file type hardly matters: encoding
  is about 4 ms of that, and PNG is the picture type other apps read from the clipboard on every
  platform. The picture is only as sharp as the screen (about 60 dpi at the default zoom on a
  1.5× display, against 192 dpi for Copy as PNG), has the white slide behind it, takes in any
  object that overlaps the rectangle, loses what is off-screen, and the handles blink on every copy.

## Options

- **No paste (0046).** Honest, but silent.
- **A rough picture (the editor screenshot).** Something always pastes. But people take the first
  result that looks roughly right and stop looking: a soft, white-backed picture says "this is the
  best ComboDeck can do", hides Copy as PNG, and makes the app look worse.
- **No picture, with a signpost (chosen).** The plain text says what was copied and where a picture
  comes from. Pasted elsewhere it is a visibly wrong result that explains itself at the moment and
  place the user needs it, and costs nothing.

## Choice

When the copied objects give other apps nothing else (no visible text, not a lone picture), Copy
writes this plain text beside the objects, and no HTML:

> Copied ComboDeck objects. To paste as a picture, right-click the objects in ComboDeck and choose
> Copy as PNG, or press Ctrl+Shift+C.

- Objects with text still give their text (and HTML); a lone picture still gives its image. The
  signpost is only for copies that would otherwise give nothing.
- ComboDeck never inserts it. Paste on the slide reads the objects first, and also skips the
  signpost as text. A window-wide paste listener (capture phase) drops it in every field of the
  app: text boxes, table cells, code and LaTeX editors, panel fields. Pasting copied shapes into a
  text box therefore still does nothing, as before.
- Core keeps the rule and the sentence (`clipboardPlainText`, `CLIPBOARD_SIGNPOST`,
  `isClipboardSignpost`).

**Copy as PNG gets Ctrl+Shift+C**, shown next to it in the right-click menu and on the shortcut
card. Figma uses the same keys for the same command. Ctrl+Shift+V was considered: it is a paste
key everywhere (paste as plain text, which ComboDeck uses while editing text), and a picture for
another app has to be made when copying, since the other app does the pasting. In PowerPoint and
Word Ctrl+Shift+C copies formatting; ComboDeck's Copy Look is Ctrl+Alt+C, and pressing
Ctrl+Shift+C out of that habit only replaces the clipboard.
