# 0030 — Keyboard scheme (M25)

## Context

Until Phase 3 the app had a handful of conventional keys in a hard-coded map. Phase 3 asks for a
designed scheme on the command registry, a reference card and shortcuts in tooltips. The user
reviewed a full proposed list and changed a few keys before anything was built.

## Choices

- **One table.** `editor/shortcuts.ts` lists every shortcut with its keys, the app command it runs,
  where it works (`app`, `canvas`, `text`, `slides`, `tools`, `show`, `mouse`) and its card group.
  The window key handler, the text editor's bindings (a TipTap extension that runs the same
  commands), the slide list, the ribbon tooltips, the command palette and the reference card all
  read it. A key exists only if the table lists it.
- **PowerPoint first, Illustrator for the gaps, browser where the user asked.** New slide is
  Ctrl+T and a child slide (build step) Ctrl+Shift+T, like a browser tab. Alt+← and Alt+→ go to the
  previous and next slide, like browser back and forward; Page Up and Page Down do too. Rotation by
  15° is therefore on Alt+< and Alt+> rather than PowerPoint's Alt+arrows.
- **Linux desktops come first.** Keys the desktop usually takes are avoided: Ctrl+Alt+arrows
  (workspaces), Ctrl+Space (input method), Super. Alt+drag moves windows on many desktops, so a
  copy is dragged with Ctrl (as in PowerPoint) and Ctrl+drag on a handle resizes about the centre;
  Alt still works for both where the desktop leaves it alone, and Alt during a drag turns snapping
  off.
- **Tool letters only with nothing selected.** Typing with a shape selected starts editing its
  text, as in PowerPoint. So V, T, R, O, L, C, P, F and U pick tools only when nothing is
  selected. Illustrator's A (direct selection) and I (eyedropper) are left out: both need a
  selection, where letters are typed.
- **Digits and brackets keep their own names** with Shift and Ctrl (Ctrl+Shift+4, not Ctrl+$), so
  the scheme does not depend on the keyboard layout for them. Ctrl+Shift+4 starts an inline
  equation (Shift+4 is the dollar key) and Ctrl+Shift+2 a citation (Shift+2 is @, as in Pandoc).
- **Slide show keys are few on purpose.** The user wants the presenter's attention on the talk:
  next, previous and Escape (and, with the presenting tools, pen, laser, arrow, highlight and
  erase). Home and End went; there is no blackout and no go-to-slide-number key.
- **Command palette and copy/paste look** were optional in the proposal; the user wanted both. The
  palette searches every app command by name and shows its key. Copy Look takes a named-style
  snapshot of one object (fill, outline, corner radius, opacity, text style, padding) plus its
  gradient; Paste Look applies it to the selection as one undo step.
- **Tab** steps through the slide's objects only when the keyboard is on the slide; on buttons and
  panels it moves the focus as usual.

## Not done

Ribbon key tips (Alt, then a letter per tab and button, as in Office) were not proposed and are
not built.
