# Figures, Tables and Code

The **Insert** tab adds pictures, videos, tables, code listings, theorem blocks and LaTeX. A live
picture, a live table or a live value follows a file on your computer, so a figure or a number that
your own script writes again stays up to date on the slide. This page shows how to add each of
them.

To try each step on example slides, click **Help › Example Slides › Figures, Tables and Code**.

## Add a picture

**Picture** on the **Insert** tab adds a PNG, JPEG, SVG, GIF or PDF file. You can also drag a file
onto the slide. A picture dragged from a web page is downloaded into the deck, and the **Format**
pane shows the address it came from, so that you can cite it.

- A picture added this way is copied into the deck, so the deck keeps it even if the file goes.
- A PDF shows one page, as a vector drawing. **PDF page** in the **Format** pane picks the page.
  Showing a PDF needs `pdftocairo`, from the poppler-utils package on Linux.
- Drag a corner handle to resize a picture. It keeps its proportions.
- **Fit** in the **Format** pane sets how the picture fills its box: **Show the whole picture**,
  **Fill the box and trim the edges**, or **Stretch the picture to the box**.
- To crop a picture, double-click it and drag the crop handles. Press Enter or Escape, or
  double-click again, to finish. **Crop** is also in the right-click menu.
- **Change Picture** in the right-click menu replaces the picture with another file, in the same
  box.

## Follow a figure file

A live picture follows a file outside the deck. When the file changes, for example when your
plotting script saves it again, the slide shows the new version. ComboDeck never runs scripts
itself: you run your script, and the slide follows the file it writes.

1. Click **Live Picture** on the **Insert** tab and choose the figure.
2. Save a new version of the file. The picture on the slide changes too.

The deck keeps a copy of the last version it read, so the slide shows the figure even where the
file is missing, such as on another computer. A picture whose file is missing or cannot be read
keeps its last version and is marked on the slide. The **Format** pane shows where the file is,
whether the picture is up to date, and what went wrong.

| To do this | Do this |
|---|---|
| Read the file again now | Right-click the picture and choose **Refresh Picture**. |
| Keep the current version and stop following the file for now | Right-click the picture and choose **Freeze Picture**. **Follow file** in the **Format** pane, or in the command palette, starts following it again. |
| Copy the picture into the deck for good | Click **Convert to Static** in the **Format** pane. |
| Follow a different file | Right-click the picture and choose **Change Picture**. |

A deck reads a file outside its own folder only from a folder you trust, or a file you picked
yourself. See [Trusted Folders](files.md#trusted-folders).

## Add a video

**Video** on the **Insert** tab adds an MP4, MOV, WebM or OGV video, or an animated GIF. The video
plays in the slide show. The editor and the exports show one frame of it. In the **Format** pane,
**Frame shown when not playing** picks that frame, and **Start at** and **Stop at** play part of the
video. Check boxes there set whether the video plays as soon as the slide appears, loops, is muted,
and shows its controls.

## Make a table

**Table** on the **Insert** tab adds a table of the size you pick. Double-click a cell to type in it,
and press Tab to go to the next cell. When a table is selected, the **Table** tab appears:

| Group | What it does |
|---|---|
| **Rows & Columns** | Adds rows above or below and columns to the left or right, deletes them, and merges or splits cells. |
| **Alignment** | Aligns the text in the selected cells left, center or right, justified, or on the decimal point, and at the top, middle or bottom. |
| **Table Style** | Turns on a **Header Row**, a bold **First Column**, and **Banded Rows**. **Lines** ▾ sets the borders. |
| **Live** | Refreshes, freezes or converts a live table (see below). |

A Markdown table pasted on an empty part of the slide becomes a table.

### Follow a data file

**Live Table** on the **Insert** tab builds a table from a CSV, TSV or JSON file and follows the
file, as a live picture does. Your formatting of the table stays when the numbers change. The
**Live** group on the **Table** tab reads the file again (**Refresh**), stops following it for now
(**Freeze**), or keeps the table as it is for good (**Convert to Static**).

## Show a number from a data file

**Value** on the **Insert** tab puts one number from a JSON, CSV, TSV or text file into the text you
are typing, such as the test accuracy from your results. The number follows the file, and the
**Format** of the value sets how it shows, such as a percent with two decimals. In text, a value is
written as `{{../results.json#/test/acc | .2%}}`: the file, the place of the number in it, and the
format. The format is described in [Live values](../format.md#live-values).

## Show code

**Code** on the **Insert** tab adds a code listing, colored for its language. Double-click a listing
to edit its code, and click outside it to finish. In the **Format** pane, **Language** sets the
language and **Line numbers** numbers the lines. The lines of a listing never wrap.

A Markdown code block pasted on an empty part of the slide becomes a listing in its language.

## Add a theorem or a proof

**Block** ▾ on the **Insert** tab adds a Theorem, Lemma, Proposition, Corollary, Definition,
Example, Remark, Proof or Algorithm. A block is a text box with a heading, so you type its statement
as in any text box, equations included.

- Theorems, lemmas and the other statements share one count, numbered in the order of the slides.
  Algorithms have a count of their own. A proof ends with a square.
- The **Block** section of the **Format** pane gives a block a title, such as a theorem's name, and
  sets or removes its number.
- The colors of the blocks are set under **Code and blocks** in **Home › Theme**.

## Compile LaTeX

**LaTeX** on the **Insert** tab adds a box that compiles a LaTeX snippet, such as a TikZ drawing or
an `algorithm` environment, with the LaTeX installed on your computer. The **Format** pane holds the
box's source and its preamble. The deck keeps the last good result, so the slide shows it on a computer without
LaTeX, and a snippet that fails to compile keeps the result before it.

**Paper Float** shows a figure, table or algorithm from your LaTeX paper, by its `\label`, with the
paper's own number and caption. It compiles with the paper's class and preamble, and follows the
paper as it changes. To use it, put a `project.toml` beside the deck that names the paper, as
described in [The TeX environment](../format.md#the-tex-environment).

## Reuse a drawing as a symbol

A symbol is a drawing that the deck keeps once and shows in many places. Change the symbol, and
every copy changes with it.

| To do this | Do this |
|---|---|
| Make a symbol | Select the objects and click **Make** under **Symbols** on the **Insert** tab. |
| Add a copy of a symbol | Click **Insert** ▾ in the **Symbols** group and choose the symbol. |
| Give one copy its own text | Select the copy, and type the text under **Text of** followed by the object's name in the **Format** pane. |
| Change every copy | Draw the new look, select it, and choose the symbol in **Redefine** ▾ in the **Symbols** group. |
| Turn a copy back into ordinary shapes | Select it and click **Detach**. |

## Quick reference

| To do this | Do this |
|---|---|
| Add a picture | Click **Insert › Picture**, or drag a file onto the slide. |
| Crop a picture | Double-click it and drag the crop handles. |
| Follow a figure file | Click **Insert › Live Picture**. |
| Keep a live picture as it is | Right-click it and choose **Freeze Picture**. |
| Add a table | Click **Insert › Table** and pick its size. |
| Go to the next cell | Press Tab. |
| Add a code listing | Click **Insert › Code**. |
| Add a theorem or a proof | Click **Insert › Block** ▾. |
| Reuse a drawing | Select it and click **Insert › Make** under **Symbols**. |
