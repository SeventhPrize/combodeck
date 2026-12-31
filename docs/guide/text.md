# Text

Text boxes, shapes and table cells all hold formatted text, with lists, equations and the fonts and
colors of the deck's theme. This page shows how to type, format and fit text. For equations, see
[Equations](equations.md).

To try each step on example slides, click **Help › Example Slides › Text**.

## Type in a text box or a shape

Double-click a text box to type in it, and press Escape to stop editing. A selected text box also
opens for typing when you press Enter or F2.

To make a new text box, click **Text Box** on the **Draw** tab and drag on the slide. You can also
click an empty part of the slide, so that nothing is selected, and press T before you drag.
To type a label in a rectangle, an oval or another closed shape, double-click the shape.

## Type Markdown as you write

Some Markdown turns into formatting as you type:

| Type this | To get |
|---|---|
| `**word**` | **Bold** text, when you type the last asterisk |
| `*word*` | *Italic* text |
| `- ` (a hyphen and a space) at the start of a line | A bulleted list |
| `1. ` at the start of a line | A numbered list |
| `# `, `## ` or `### ` at the start of a line | A heading |
| `$…$` | An equation (see [Equations](equations.md)) |

In a list, Tab indents an item and Shift+Tab undoes the indent.

Markdown that you paste is formatted too. Pasted on an empty part of the slide, Markdown becomes
objects stacked down the slide: text boxes for its text, tables for its tables, and code listings
for its code blocks.

## Format text

The **Font** and **Paragraph** groups on the **Home** tab format the selected text. When a text box
is selected but not being edited, they format all of its text.

- The **Font** group sets the font, the size, bold, italic, underline and the **Font color**.
  **Effects** ▾ holds Strikethrough, Subscript, Superscript and Alert. Alert colors the text
  in the theme's alert color.
- The **Paragraph** group sets lists, alignment and the text's vertical position in its box.
  **Paragraph spacing** ▾ changes the space between lines and the indent of lists. It is the first
  ▾ button after the list and indent buttons, and its tooltip starts with "Line spacing".

| Key | What it does |
|---|---|
| Ctrl+B, Ctrl+I, Ctrl+U | Bold, italic, underline |
| Ctrl+> and Ctrl+< | Makes the text larger or smaller |
| Ctrl+L, Ctrl+E, Ctrl+R, Ctrl+J | Aligns the paragraph left, center, right, or justified |
| Ctrl+Shift+8 and Ctrl+Shift+7 | Starts a bulleted or a numbered list |
| Ctrl+\\ | Clears the formatting of the selected text |

## Make text fit its box

**Fit text** ▾ in the **Paragraph** group sets what happens when the text and its box do not
match. It is the ▾ button just after **Paragraph spacing** ▾, and its tooltip starts with
"How the text fits its box".

| Choice | What happens |
|---|---|
| Resize the box to fit the text | The box grows and shrinks with the text. Only text boxes have this choice. |
| Shrink the text when it overflows | The text gets smaller to stay inside the box. |
| Size the text to fill the box | The text grows or shrinks to fill the box. |
| Keep the text size | The text keeps its size and may run past the box. |

A text box that you draw keeps its size, and its text keeps its size too, until you choose
otherwise.

## Use the theme's fonts and colors

The font list starts with the theme's three fonts, marked **(Body)**, **(Headings)** and
**(Code)**. The color picker starts with the theme's colors, under **Theme colors**. Text in these
fonts and colors follows the theme: when you change the theme with **Home › Theme**, the text
changes with it. A font or a color picked outside the theme stays as it is. For more on themes,
see [Layouts and Themes](layouts.md).

## Citations

Type `\cite{key}` in any text to cite an entry of the bibliography. The citation shows in the
deck's citation style. To choose the style, click **References** ▾ on the **Insert** tab, and pick
a style under **Citation style**. Clicking the **References** icon above it adds a list of the cited
entries.

The bibliography is the `.bib` file that the deck's `project.toml` names, in the same way as the
preamble in [Macros for the whole deck](equations.md#macros-for-the-whole-deck). The format of
`project.toml` is described in [The TeX environment](../format.md#the-tex-environment).

## Find and replace text

Ctrl+F finds text and Ctrl+H replaces it. Under **Look in**, choose **Every slide**, **This
section** or **This slide**. Enter goes to the next match and Shift+Enter to the previous one.
**Replace** changes the current match, and **Replace All** changes every match.

Find searches text boxes, shapes, table cells and speaker notes. It does not search equations,
LaTeX boxes or code listings.

## Quick reference

| To do this | Do this |
|---|---|
| Type in a text box | Double-click it, or select it and press Enter. |
| Draw a new text box | With nothing selected, press T, or click **Draw › Text Box**. Then drag on the slide. |
| Make a list | Start a line with `- ` or `1. `. |
| Indent a list item | Press Tab, or Shift+Tab to undo the indent. |
| Format all the text in a box | Select the box without editing it, then use the **Font** group. |
| Keep text inside its box | Choose a setting in **Fit text** ▾. |
| Use the theme's colors | Pick a color under **Theme colors**. |
| Cite a reference | Type `\cite{key}`. |
| Find or replace text | Press Ctrl+F or Ctrl+H. |
