/**
 * The keyboard scheme (M25, decision 0030): one table of every shortcut. The window's key handler,
 * the text editor's key bindings, the slide list, the ribbon's tooltips, the command palette and
 * the reference card (F1) all read it, so none of them can drift from the others.
 *
 * Keys are written the way `keyName` names a key event: `Ctrl+Shift+T`, `Alt+<`, `F5`, `ArrowLeft`.
 * A letter with Shift is written with Shift (`Ctrl+Shift+X`); other characters typed with Shift
 * are written as the character (`Ctrl+>`), except digits and brackets with Ctrl or Alt, which keep
 * their own name (`Ctrl+Shift+4`, `Ctrl+Shift+]`).
 */

/**
 * Where a shortcut works.
 * - `app`: everywhere, also while typing in text or in a panel field.
 * - `canvas`: on the slide, when no text or field has the keyboard.
 * - `text`: while editing the text of a box (bound in the text editor).
 * - `slides`: when the slide list has the keyboard.
 * - `tools`: a single letter that picks a drawing tool, when nothing is selected.
 * - `show`: during a slide show.
 * - `mouse`: a key held while clicking or dragging (listed on the card only).
 */
export type KeyScope = 'app' | 'canvas' | 'text' | 'slides' | 'tools' | 'show' | 'mouse';

export interface Shortcut {
  keys: readonly string[];
  scope: readonly KeyScope[];
  /** The app command the keys run; absent when something else handles them (the card still lists them). */
  command?: string;
  /** What the card says, when the command's own title does not fit or there is no command. */
  label?: string;
  group: ShortcutGroup;
}

export const SHORTCUT_GROUPS = ['File and app', 'Editing', 'Objects', 'Mouse', 'Text', 'Slides', 'View', 'Tools', 'Slide show'] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

const s = (group: ShortcutGroup, scope: KeyScope | readonly KeyScope[], keys: string | readonly string[], command?: string, label?: string): Shortcut => ({
  keys: typeof keys === 'string' ? [keys] : keys,
  scope: typeof scope === 'string' ? [scope] : scope,
  ...(command ? { command } : {}),
  ...(label ? { label } : {}),
  group,
});

export const SHORTCUTS: readonly Shortcut[] = [
  // File and app
  s('File and app', 'app', 'Ctrl+N', 'file.new'),
  s('File and app', 'app', 'Ctrl+O', 'file.open'),
  s('File and app', 'app', 'Ctrl+S', 'file.save', 'Save now (decks also save themselves)'),
  s('File and app', 'app', 'Ctrl+Shift+S', 'file.saveAs'),
  s('File and app', 'app', 'Ctrl+P', 'file.exportPdf'),
  s('File and app', 'app', 'Ctrl+W', 'file.close'),
  s('File and app', 'app', 'Ctrl+Q', 'file.quit'),
  s('File and app', 'app', ['F1', 'Ctrl+/'], 'help.shortcuts'),
  s('File and app', 'app', 'Ctrl+Shift+P', 'app.palette'),
  s('File and app', 'app', 'Ctrl+F', 'edit.find'),
  s('File and app', 'app', 'Ctrl+H', 'edit.replace'),

  // Editing
  s('Editing', 'canvas', 'Ctrl+Z', 'edit.undo'),
  s('Editing', 'canvas', ['Shift+F10', 'ContextMenu'], 'edit.contextMenu'),
  s('Editing', 'canvas', ['Ctrl+Y', 'Ctrl+Shift+Z'], 'edit.redo'),
  s('Editing', 'canvas', 'Ctrl+X', 'edit.cut'),
  s('Editing', 'canvas', 'Ctrl+C', 'edit.copy'),
  s('Editing', 'canvas', 'Ctrl+V', 'edit.paste'),
  s('Editing', 'canvas', 'Ctrl+Shift+C', 'edit.copyAsPng'),
  s('Editing', 'text', 'Ctrl+Shift+V', undefined, 'Paste as plain text'),
  s('Editing', 'canvas', 'Ctrl+Alt+C', 'edit.copyLook'),
  s('Editing', 'canvas', 'Ctrl+Alt+V', 'edit.pasteLook'),
  s('Editing', 'canvas', 'Ctrl+D', 'edit.duplicate'),
  s('Editing', 'canvas', 'F4', 'arrange.repeatTransform', 'Repeat the last move'),
  s('Editing', 'canvas', ['Delete', 'Backspace'], 'edit.delete'),
  s('Editing', 'canvas', 'Ctrl+A', 'edit.selectAll'),
  s('Editing', 'canvas', 'Escape', 'edit.deselect', 'Close Find, end a tool, deselect or leave a group; with nothing left, go to the slide list'),

  // Objects
  s('Objects', 'canvas', 'Tab', 'edit.selectNext'),
  s('Objects', 'canvas', 'Shift+Tab', 'edit.selectPrevious'),
  s('Objects', 'canvas', ['Enter', 'F2'], 'edit.editText'),
  s('Objects', 'canvas', 'ArrowLeft', 'edit.nudgeLeft'),
  s('Objects', 'canvas', 'ArrowRight', 'edit.nudgeRight'),
  s('Objects', 'canvas', 'ArrowUp', 'edit.nudgeUp'),
  s('Objects', 'canvas', 'ArrowDown', 'edit.nudgeDown'),
  s('Objects', 'canvas', 'Shift+ArrowLeft', 'edit.nudgeLeftMore'),
  s('Objects', 'canvas', 'Shift+ArrowRight', 'edit.nudgeRightMore'),
  s('Objects', 'canvas', 'Shift+ArrowUp', 'edit.nudgeUpMore'),
  s('Objects', 'canvas', 'Shift+ArrowDown', 'edit.nudgeDownMore'),
  s('Objects', 'canvas', 'Ctrl+ArrowLeft', 'edit.nudgeLeftLess'),
  s('Objects', 'canvas', 'Ctrl+ArrowRight', 'edit.nudgeRightLess'),
  s('Objects', 'canvas', 'Ctrl+ArrowUp', 'edit.nudgeUpLess'),
  s('Objects', 'canvas', 'Ctrl+ArrowDown', 'edit.nudgeDownLess'),
  s('Objects', 'canvas', 'Alt+<', 'arrange.rotateLeft'),
  s('Objects', 'canvas', 'Alt+>', 'arrange.rotateRight'),
  s('Objects', 'canvas', 'Ctrl+G', 'arrange.group'),
  s('Objects', 'canvas', 'Ctrl+Shift+G', 'arrange.ungroup'),
  s('Objects', 'canvas', 'Ctrl+Shift+]', 'arrange.front'),
  s('Objects', 'canvas', 'Ctrl+Shift+[', 'arrange.back'),
  s('Objects', 'canvas', 'Ctrl+]', 'arrange.forward'),
  s('Objects', 'canvas', 'Ctrl+[', 'arrange.backward'),

  // Mouse
  s('Mouse', 'mouse', 'Shift+drag', undefined, 'Keep the proportions, or move straight across or down; lines snap to 45°'),
  s('Mouse', 'mouse', 'Ctrl+drag', undefined, 'Drag a copy of the selection'),
  s('Mouse', 'mouse', 'Ctrl+drag a handle', undefined, 'Resize about the center'),
  s('Mouse', 'mouse', 'Alt while dragging', undefined, 'Turn snapping off'),
  s('Mouse', 'mouse', 'Shift+click', undefined, 'Add an object to the selection'),
  s('Mouse', 'mouse', 'Ctrl+click', undefined, 'Add or remove an object from the selection'),
  s('Mouse', 'mouse', 'Space+drag', undefined, 'Pan the view'),
  s('Mouse', 'mouse', 'Ctrl+wheel', undefined, 'Zoom'),
  s('Mouse', 'mouse', 'Double-click a group', undefined, 'Edit the objects inside the group'),

  // Text
  s('Text', ['text', 'canvas'], 'Ctrl+B', 'format.bold'),
  s('Text', ['text', 'canvas'], 'Ctrl+I', 'format.italic'),
  s('Text', ['text', 'canvas'], 'Ctrl+U', 'format.underline'),
  s('Text', ['text', 'canvas'], 'Ctrl+Shift+X', 'format.strike'),
  s('Text', 'text', 'Ctrl+=', 'format.subscript'),
  s('Text', 'text', 'Ctrl+Shift+=', 'format.superscript'),
  s('Text', ['text', 'canvas'], 'Ctrl+>', 'format.growFont'),
  s('Text', ['text', 'canvas'], 'Ctrl+<', 'format.shrinkFont'),
  s('Text', ['text', 'canvas'], 'Ctrl+L', 'format.alignLeft'),
  s('Text', ['text', 'canvas'], 'Ctrl+E', 'format.alignCenter'),
  s('Text', ['text', 'canvas'], 'Ctrl+R', 'format.alignRight'),
  s('Text', ['text', 'canvas'], 'Ctrl+J', 'format.justify'),
  s('Text', ['text', 'canvas'], 'Ctrl+Shift+8', 'format.bullets'),
  s('Text', ['text', 'canvas'], 'Ctrl+Shift+7', 'format.numbering'),
  s('Text', 'text', 'Tab', undefined, 'Indent a list item (Shift+Tab: outdent)'),
  s('Text', ['text', 'canvas'], 'Ctrl+Shift+4', 'insert.equation', 'Insert an inline equation'),
  s('Text', 'text', 'Ctrl+Shift+2', 'insert.citation'),
  s('Text', 'text', 'Ctrl+\\', 'format.clear'),
  s('Text', 'text', 'Tab in a table', undefined, 'Go to the next cell'),

  // Slides
  s('Slides', 'app', 'Ctrl+T', 'slide.new'),
  s('Slides', 'app', 'Ctrl+Shift+T', 'slide.newChild'),
  s('Slides', 'canvas', ['Alt+ArrowRight', 'PageDown'], 'slide.next'),
  s('Slides', 'canvas', ['Alt+ArrowLeft', 'PageUp'], 'slide.previous'),
  s('Slides', 'slides', 'Tab', 'slide.demote'),
  s('Slides', 'slides', 'Shift+Tab', 'slide.promote'),
  s('Slides', 'slides', 'Ctrl+ArrowUp', 'slide.moveUp'),
  s('Slides', 'slides', 'Ctrl+ArrowDown', 'slide.moveDown'),
  s('Slides', 'slides', 'Delete', 'slide.delete'),
  s('Slides', 'slides', ['ArrowDown', 'ArrowRight'], 'slide.next'),
  s('Slides', 'slides', ['ArrowUp', 'ArrowLeft'], 'slide.previous'),

  // View
  s('View', 'canvas', 'Ctrl+=', 'view.zoomIn'),
  s('View', 'canvas', 'Ctrl+-', 'view.zoomOut'),
  s('View', 'canvas', 'Ctrl+0', 'view.zoomFit'),
  s('View', 'app', 'Ctrl+1', 'view.zoom100'),
  s('View', 'app', "Ctrl+'", 'view.grid'),
  s('View', 'app', 'Ctrl+;', 'view.guides'),
  s('View', 'app', 'Ctrl+Shift+N', 'view.notes'),
  s('View', 'app', 'Ctrl+Tab', 'view.nextTab'),
  s('View', 'app', 'Ctrl+Shift+Tab', 'view.previousTab'),

  // Tools
  s('Tools', 'tools', 'V', 'tool.select'),
  s('Tools', 'tools', 'T', 'insert.text'),
  s('Tools', 'tools', 'R', 'insert.rect'),
  s('Tools', 'tools', 'O', 'insert.ellipse'),
  s('Tools', 'tools', 'L', 'insert.line'),
  s('Tools', 'tools', 'A', 'insert.arrow'),
  s('Tools', 'tools', 'C', 'insert.connector'),
  s('Tools', 'tools', 'P', 'insert.pen'),
  s('Tools', 'tools', 'F', 'insert.freeform'),
  s('Tools', 'tools', 'U', 'view.measure'),

  // Slide show
  s('Slide show', 'app', 'F5', 'show.fromStart'),
  s('Slide show', 'app', 'Shift+F5', 'show.fromCurrent'),
  s('Slide show', 'app', 'Alt+F5', 'show.presenterView', 'Presenter view from the current slide'),
  s('Slide show', 'show', ['ArrowRight', 'ArrowDown', 'Space', 'Enter', 'PageDown', 'N', 'click'], undefined, 'Next'),
  s('Slide show', 'show', ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp', 'P'], undefined, 'Previous'),
  s('Slide show', 'show', 'Ctrl+P', undefined, 'Pen: draw on the slide'),
  s('Slide show', 'show', 'Ctrl+L', undefined, 'Laser pointer'),
  s('Slide show', 'show', 'H', undefined, 'Highlight: drag a rectangle'),
  s('Slide show', 'show', 'Ctrl+A', undefined, 'Back to the normal arrow (a click goes to the next slide)'),
  s('Slide show', 'show', 'E', undefined, 'Erase all ink on the slide'),
  s('Slide show', 'show', 'Escape', undefined, 'End the show'),
];

/** The name of a key event in the table's notation. */
export function keyName(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  // Digits and brackets keep their own name under Shift (Ctrl+Shift+4, Ctrl+Shift+]), whatever the layout.
  const digit = /^Digit(\d)$/.exec(e.code)?.[1] ?? (e.code === 'BracketLeft' ? '[' : e.code === 'BracketRight' ? ']' : undefined);
  let key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (e.shiftKey && digit !== undefined && (e.ctrlKey || e.metaKey || e.altKey)) key = digit;
  if (e.shiftKey && (e.key.length > 1 || /^[a-z]$/i.test(e.key) || key === digit)) parts.push('Shift');
  parts.push(key === '+' ? '=' : key);
  return parts.join('+');
}

/** The keymap for one scope: key name → command. */
export function keymap(scope: KeyScope): ReadonlyMap<string, string> {
  const m = new Map<string, string>();
  for (const sc of SHORTCUTS) {
    if (!sc.command || !sc.scope.includes(scope)) continue;
    for (const k of sc.keys) if (!m.has(k)) m.set(k, sc.command);
  }
  return m;
}

/** The keys shown for a command (in tooltips and the palette): its first key, or none. */
export function shortcutLabel(command: string): string | undefined {
  const sc = SHORTCUTS.find((x) => x.command === command && x.scope.some((p) => p !== 'show'));
  return sc ? displayKey(sc.keys[0]!) : undefined;
}

const KEY_NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  Escape: 'Esc',
};

/** A key as people read it: `Alt+→`, `Page Down`, `Esc`. */
export function displayKey(key: string): string {
  return key
    .split('+')
    .map((p) => KEY_NAMES[p] ?? p)
    .join('+');
}

/** A table key as a ProseMirror key binding (`Ctrl+Shift+X` → `Mod-Shift-x`). */
export function proseMirrorKey(key: string): string {
  const parts = key.split('+');
  const last = parts.pop()!;
  const mods = parts.map((p) => (p === 'Ctrl' ? 'Mod' : p));
  return [...mods, last.length === 1 ? last.toLowerCase() : last].join('-');
}
