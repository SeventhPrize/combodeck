# Presenting

ComboDeck shows the deck full screen, with a pen, a laser pointer and speaker notes. It also exports
the deck as a PDF, as handouts with notes, as images, and as print sheets. This page shows how.

To try each step on example slides, click **Help › Example Slides › Presenting**.

## Start the slide show

| To do this | Do this |
|---|---|
| Present from the current slide | Press Shift+F5, or click **Present** in the top-right corner of the window. |
| Present from the first slide | Press F5, or choose **From Beginning** in **Present** ▾. |
| Present with notes and a timer | Press Alt+F5, or choose **Presenter View** in **Present** ▾. |
| Go to the next slide | Press the right arrow, the down arrow, Space, Enter, Page Down or N, or click. |
| Go to the previous slide | Press the left arrow, the up arrow, Backspace, Page Up or P. |
| End the show | Press Escape. |

The show skips hidden slides. A slide and its child slides show one after the other, as build
steps (see [Layouts and Themes](layouts.md#build-a-slide-in-steps)). Videos play in the show,
when the slide appears or when you click them.

## Draw and point during the show

During the show, keys switch the mouse to a presenting tool. The ink stays on its slide until the
show ends, and is not saved in the deck.

| Key | Tool |
|---|---|
| Ctrl+P | Pen: drag to draw on the slide. |
| Ctrl+L | Laser pointer: a red dot follows the mouse. |
| H | Highlight: drag a colored rectangle over part of the slide. |
| E | Erase all the ink on the slide. |
| Ctrl+A | The normal arrow, which goes to the next slide on a click. |

## Speak from notes

Each slide has speaker notes, which the audience does not see. Press Ctrl+Shift+N to show the notes
under the slide, and type in them. Notes hold formatted text and equations, as text boxes do. Find
and replace searches them too.

Presenter view (Alt+F5) shows you the current slide, the next slide, the notes and a timer, with
buttons for the previous and next slides, the presenting tools and the end of the show. With a
second screen, the audience sees the slide on it, and you see presenter view on yours.

## Export the deck

The **File** menu exports the deck. The exports show what the slide show shows, without hidden
slides, and a PDF opens on any computer without ComboDeck.

| Export | What it makes |
|---|---|
| **Export PDF** (Ctrl+P) | A PDF of every visible slide, this slide, or this section. **Export speaker notes** puts each slide on a page with its notes. Clearing **Export child slides as separate pages** keeps only the last build step of each slide, for a handout. |
| **Export Images** | A PNG or JPG picture of this slide, of every visible slide, or of the selected objects, at the resolution you choose. For selected objects, **Just the objects** crops the picture to the objects. |
| **Export Print Sheet** | Slides side by side on a sheet of paper, with bleed and crop marks, for cards and badges made with a data merge. |
| **Export Vector File** | An SVG or DXF file at the slide's exact size, for a laser cutter or a CAD program. |

To paste objects into another program as a picture, select them and press Ctrl+Shift+C
(**Copy as PNG**). This copies them as a PNG picture, cropped to the objects. To use a whole slide
in another program, save it as a picture with **File › Export Images**.

The `combodeck` command exports in the same way from a terminal, for example in a script that
rebuilds the PDF after the figures change. See [The combodeck command](../format.md#the-combodeck-command).

## Quick reference

| To do this | Do this |
|---|---|
| Present from the first slide | Press F5. |
| Present from the current slide | Press Shift+F5, or click **Present**. |
| Present with notes and a timer | Press Alt+F5 (presenter view). |
| Go to the next or previous slide | Press the right or left arrow, or click. |
| Draw, point or highlight | Press Ctrl+P, Ctrl+L or H during the show. |
| Erase the ink | Press E during the show. |
| End the show | Press Escape. |
| Show or hide the notes | Press Ctrl+Shift+N. |
| Export a PDF | Press Ctrl+P, or choose **File › Export PDF**. |
