/**
 * Which canvas right-click menu is open (decision 0041), apart from the menu itself so that app
 * commands (Shift+F10, the Menu key) can open it without importing the UI.
 */
import { create } from 'zustand';

export interface ObjectMenuAt {
  x: number;
  y: number;
  /** `objects`: the selection. `inherited`: one of the parent slide's objects. `slide`: the empty slide. */
  kind: 'objects' | 'inherited' | 'slide';
  /** The inherited object clicked. */
  inheritedId?: string;
  /** Opened from the keyboard: the first item takes the focus. */
  keyboard?: boolean;
}

export const useObjectMenu = create<{ at: ObjectMenuAt | null }>(() => ({ at: null }));

export const openObjectMenu = (at: ObjectMenuAt): void => useObjectMenu.setState({ at });
export const closeObjectMenu = (): void => useObjectMenu.setState({ at: null });

/** Open the menu from the keyboard: beside the selection, or in the middle of the slide without one. */
export function openObjectMenuFromKeys(selection: readonly string[]): void {
  const page = document.querySelector<HTMLElement>('[data-testid="slide-canvas"]');
  if (!page) return;
  const rects = selection
    .map((id) => page.querySelector<HTMLElement>(`.cd-slide [data-object-id="${CSS.escape(id)}"]`)?.getBoundingClientRect())
    .filter((r): r is DOMRect => r !== undefined);
  if (rects.length) {
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    openObjectMenu({ x: Math.min(right, window.innerWidth - 8), y: Math.max(top, 8), kind: 'objects', keyboard: true });
    return;
  }
  const r = page.getBoundingClientRect();
  openObjectMenu({ x: r.left + r.width / 2, y: r.top + r.height / 2, kind: 'slide', keyboard: true });
}
