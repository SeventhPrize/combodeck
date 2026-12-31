# Layouts and Themes

Layouts give new slides a starting set of text boxes. Child slides build on a slide, step by step,
and a theme sets the colors and fonts of the whole deck. This page shows how to use them, and how
to add a footer, sections and an agenda.

To try each step on example slides, click **Help › Example Slides › Layouts and Themes**.

## Start a slide from a layout

**New Slide** ▾ on the **Home** tab lists the layouts. Click **New Slide** ▾ and choose one. A
layout puts empty text boxes on the new slide, each with a gray prompt that goes away when you
type. The boxes are the slide's own text boxes, so you can move, resize or delete them.

| Layout | What the slide gets |
|---|---|
| Blank | Nothing |
| Title Only | A title |
| Title and Body | A title and a text box under it |
| Title and Two Columns | A title and two text boxes side by side |
| Title and Three Columns | A title and three text boxes side by side |
| Title, Text and Sidebar | A title and a text box on the left, and a shaded sidebar on the right |

Ctrl+T adds a blank slide after the current one. **Duplicate** on the **Home** tab copies the
current slide.

## Save a slide as a layout

Click **New Slide** ▾ and choose **Save Slide as Layout**, then give the layout a name.
With **Turn this slide's text into prompts for empty text boxes** ticked, new slides get the text
boxes empty, with their text as gray prompts. Otherwise, new slides get copies of the text.

The deck's layouts are listed under **This deck's layouts** in **New Slide** ▾. They are kept in the
deck, so they travel with it. A slide made from a layout is a copy: changing the slide does not
change the layout, and changing the layout does not change the slide. To change a layout, save a
slide under the same name. The **Save slide as layout** dialog also lists the deck's layouts, to rename or delete them.

## Build a slide in steps

A child slide shows everything on its parent slide, and adds its own objects. Shown one after the
other, a slide and its children build up step by step, as an animation would. In the slide list,
a child slide is indented under its parent. A build step shares the slide number of its parent.

| To do this | Do this |
|---|---|
| Add a child of the current slide | Press Ctrl+Shift+T, or click **Inherit** on the **Home** tab. |
| Make a slide a child of the slide above it | Select it in the slide list and press Tab, or choose **Demote Slide** in **Inherit** ▾. |
| Make a child slide a sibling of its parent | Press Shift+Tab in the slide list, or choose **Promote Slide** in **Inherit** ▾. |
| Stop a slide from building on its parent | Choose **Detach from Parent** in **Inherit** ▾. The slide keeps copies of what it showed. |

The objects that a child inherits are locked on the child. To change one, change it on the parent,
and every child shows the change. Clicking a gray prompt that the child inherits copies the text
box onto the child, so that you can type in it.

### Change what a step shows

Select a child slide and open the **Layers** tab of the pane on the right. The objects inherited
from the parent are listed in a block of their own.

- The eye beside an inherited object hides it on this slide and on the slide's children.
- The menu beside an inherited object changes its look on this slide: **Same look**, **Dimmed**,
  **Alerted** or **Bolded**. **Dimmed** fades an old point, so that the new one stands out.
- Drag one of the slide's own objects onto the parent's block to put it behind the parent's
  objects.

## Share a master slide

A master is a hidden slide that other slides build on. A logo, a background or a footer on the
master shows on every slide that has the master as its parent.

1. Make a slide, and put on it what every slide should show.
2. Click an empty part of the slide. In the **Format** pane, tick **Hidden**. The slide show and
   the exports skip a hidden slide.
3. On each slide that should build on the master, click an empty part of the slide and choose the
   master under **Parent** in the **Format** pane.

A slide that you add after the master, or after a slide that builds on the master, builds on the
master too, so step 3 is needed only for slides that already exist. This holds for the **New Slide**
icon, Ctrl+T and the built-in layouts, but not for a layout saved from a slide, which brings its own
master.

**Hide** on the **Home** tab hides or shows the current slide in the same way. A hidden slide that
is not a master is a slide you skip for now.

## Change the theme

The theme sets the colors and fonts of the deck, and the look of new shapes, lines and text.
**Theme** on the **Home** tab opens it.

| Part | What it sets |
|---|---|
| **Included themes** | Switches the deck to the built-in **ComboDeck** theme or to **Chalkboard**, at once. |
| **Colors** | The colors named in the color picker under **Theme colors**, such as accent1 and text. |
| **Fonts** | The fonts for headings, body text and code. |
| **New objects** | The fill and outline of new shapes, the look of new lines, and the font and size of new text. |
| **Code and blocks** | The colors of code listings and of blocks such as Theorem. |
| **Named styles** | The deck's named styles (see [Shapes and Drawing](drawing.md#named-styles)). |

Text, shapes and lines that use the theme's colors and fonts change when the theme changes.

A deck keeps its theme inside itself, or follows a theme file that several decks share:

- **Save in this deck** keeps the theme inside the deck.
- **Save as a theme file** writes the theme to a `.json` file, and the deck then follows the file.
  Other decks can follow the same file with **Use a theme file**. A change to the file changes
  every deck that follows it.
- **Keep the theme in this deck** stops following the file, and keeps a copy of the theme in the
  deck.
- **Export matplotlib style** writes the theme's colors and fonts as a matplotlib style, so that
  figures made in Python match the slides.

## Change the slide size

**Slide Size** on the **Home** tab sets the size of every slide. Choose a size, such as 16:9, 4:3, A4,
letter, a playing card or a poster, or choose **Custom** and type the width and height.

## Add a header and a footer

**Header & Footer** on the **Home** tab puts the same small text on every slide:

- **Slide number** shows the number of the slide at the bottom right, alone (3) or with the number
  of slides (3 / 12).
- **Footer text** shows at the bottom left, and **Header text** at the top right. Both may include
  `{title}`, `{section}`, `{slideNumber}` and `{slideCount}`.
- **Show the section name** shows the name of the current section at the bottom center.
- **Count hidden slides in slide number** keeps the numbers of the other slides when you hide a
  slide.
- **Leave footer/header off first slide** leaves the title slide clean. **Show footer/header on
  this slide** is ticked at first. Untick it to turn them off for the current slide.

## Split the deck into sections

A section starts at a slide and runs to the next section. To start one, click an empty part of the
slide and type the section's name under **Starts section** in the **Format** pane. The slide list
shows the name of each section above its first slide.

- **Agenda** on the **Home** tab adds a text box that lists the sections, with the current one
  stressed and the others dimmed. Put one on each section's first slide, or on a master.
- **Section Name** puts the name of the current section in the text you are typing, or in a new
  text box.
- Find and replace can search one section, under **Look in**.

## Quick reference

| To do this | Do this |
|---|---|
| Add a slide with a layout | Click **New Slide** ▾ and choose a layout. |
| Add a blank slide | Press Ctrl+T. |
| Add a child slide (a build step) | Press Ctrl+Shift+T. |
| Make a slide a child of the one above | Press Tab in the slide list, or Shift+Tab to undo it. |
| Save a slide as a layout | Click **New Slide** ▾ and choose **Save Slide as Layout**. |
| Hide a slide from the show | Click **Hide** on the **Home** tab. |
| Change colors and fonts | Click **Theme** on the **Home** tab. |
| Add slide numbers | Click **Header & Footer** on the **Home** tab. |
| Start a section | Type its name under **Starts section** in the **Format** pane. |
