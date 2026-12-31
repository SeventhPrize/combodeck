# Equations

ComboDeck draws TeX math in text boxes and table cells as you type. This page shows how to write
equations, change them, number them, and define macros for a whole deck.

## Type math as you write

Type TeX between dollar signs, as in LaTeX. The equation appears when you type the closing dollar
sign.

1. Double-click a text box to edit its text.
2. Type `The loss $L(\theta)$ falls.`
3. Press Escape to stop editing the text box.

A dollar sign stays as plain text when a space is just inside it. For example, `It costs $5 and $10.`
stays as text, because the second dollar sign follows a space.

## Insert an equation from the ribbon

On the **Insert** tab, **Equation** makes a new equation and opens the equation editor. The
equation editor is a box under the equation, in which you type the TeX source and see a preview.
The shortcut for **Equation** is Ctrl+Shift+4, the key with the dollar sign.

![The Math & Code group of the Insert tab, with the Equation button first](images/equations-ribbon.png)

1. Click an empty part of the slide, so that nothing is selected.
2. On the **Insert** tab, click **Equation**. A new text box appears in the middle of the slide,
   with the equation editor under it.
3. Type the TeX source, such as `e^{i\pi} + 1 = 0`.
4. Press Enter to apply the source.

If you are editing a text box when you click **Equation**, the new equation goes in at the cursor
instead of in a new text box.

![The equation editor, with the TeX source, a preview, and two options](images/equations-editor.png)

| Key in the equation editor | What it does |
|---|---|
| Enter | Applies the source and closes the equation editor. |
| Shift+Enter | Starts a new line in the source. |
| Escape | Closes the equation editor and keeps the old source. |
| Left at the start of the source, or Right at its end | Applies the source and moves the cursor out of the equation. |

## Change an equation

Each equation keeps its TeX source, so you can change it at any time.

1. Double-click the text box that holds the equation.
2. Click the equation. The equation editor opens with the TeX source.
3. Change the source, and press Enter. Clicking outside the equation editor also applies the
   change.

The equation editor also opens when you move the cursor onto an equation with the arrow keys.

## Display equations

An equation alone in its paragraph is a display equation. ComboDeck centers a display equation on
its own line and draws it in display style, as `$$…$$` does in LaTeX. To start a display equation
as you type, type a line that starts and ends with two dollar signs, such as
`$$\int_0^1 x\,dx$$`.

To draw an equation that is alone in its paragraph like math inside a sentence, click the
equation and tick **Keep this equation in the line of text** in the equation editor.

## Number equations and refer to them

A display equation with `\label{…}` gets a number. To show that number in text, type `\eqref{…}`
for the number in parentheses, or `\ref{…}` for the number alone. The reference changes to the
number when you type its closing brace. To edit a reference as text again, double-click it.

![A display equation numbered (1), and a sentence that refers to it](images/equations-numbered.png)

ComboDeck numbers equations in slide order, so an equation added to an earlier slide renumbers
the equations after it, and the references change to match. To set a number by hand, add
`\tag{…}` to the equation's source. A reference to a label that no equation has shows ??, and
`combodeck check` reports it.

## Macros for the whole deck

A macro in the **Math macros** dialog works in every equation of the deck.

1. On the **Insert** tab, click **Macros**. The **Math macros** dialog lists the deck's macros,
   one per line.
2. Add a line such as `\E = \mathbb{E}`, and click **OK**.
3. Type `$\E[X]$` in any text box.

For a macro with arguments, put the number of arguments in brackets after its name:
`\norm[1] = \left\lVert #1 \right\rVert`.

To use a paper's macros in a deck, put a `project.toml` beside the deck that names the paper's
preamble. ComboDeck then reads the macro definitions in the preamble, such as `\newcommand` and
`\DeclareMathOperator`. The **Math macros** dialog lists the macros that ComboDeck read, and a
macro in the dialog wins over a preamble macro with the same name. A deck reads files outside
itself only from trusted folders, so trust the folder that holds `project.toml`, as described in
[Trusted Folders](../user-guide.md#trusted-folders). The format of `project.toml` is described in
[The TeX environment](../format.md#the-tex-environment).

## When MathJax cannot draw an equation

ComboDeck draws equations with MathJax, a TeX renderer that covers LaTeX math and the AMS
packages.

When an equation uses a command that MathJax lacks, such as `\emph` (the LaTeX command for
emphasized text), the equation editor says that MathJax cannot render it. In that case, tick
**Render with full LaTeX** in the equation editor. ComboDeck then compiles the equation with the
LaTeX installed on your computer, and shows the MathJax version until LaTeX finishes. For example,
`|x_n| \le 1 \quad \emph{for every}\ n` compiles with no extra package.

ComboDeck compiles the equation with amsmath, amssymb, and the paper's preamble. If the equation
uses another package, load that package in the preamble. If no LaTeX is installed, install TeX
Live or MiKTeX first.

For a TikZ picture or a LaTeX table, click **LaTeX** on the **Insert** tab instead. It makes a
LaTeX box, which compiles a whole LaTeX snippet with the paper's preamble.

## Quick reference

| To do this | Do this |
|---|---|
| Write an equation in text | Type `$…$`. |
| Write a display equation | Type `$$…$$` on a line of its own. |
| Insert a new equation | Click **Insert › Equation**, or press Ctrl+Shift+4. |
| Change an equation | Double-click its text box, then click the equation. |
| Number an equation | Add `\label{key}` to a display equation. |
| Refer to an equation | Type `\eqref{key}`, or `\ref{key}` for the number alone. |
| Define macros for the deck | Click **Insert › Macros**. |
| Use a command that MathJax lacks | Tick **Render with full LaTeX** in the equation editor. |
