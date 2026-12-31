// Spike measurement helpers shared by S1 and S2. The main-process runner calls the functions
// registered on window.__spike via executeJavaScript, and sends real mouse/keyboard input.

declare global {
  interface Window {
    __spike?: Record<string, (...args: never[]) => unknown>;
  }
}

export interface CharTarget {
  id: number;
  x: number;
  y: number;
  char: string;
}

interface StoredTarget {
  node: Text;
  offset: number;
}

let stored: StoredTarget[] = [];

function rangeRect(node: Text, offset: number): DOMRect {
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  return range.getBoundingClientRect();
}

function center(r: DOMRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Pick up to `max` characters in `root`, evenly spaced, that are visible inside `clip`.
 * For each, return a click point slightly left of the glyph's center (15% of the way back
 * toward the previous glyph boundary), so a correct hit test puts the caret just before it.
 */
export function charTargets(root: Element, clip: DOMRect, max: number): CharTarget[] {
  const all: StoredTarget[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    for (let i = 0; i + 1 < text.length; i++) {
      if (!/\s/.test(text.data[i] ?? ' ')) all.push({ node: text, offset: i });
    }
  }
  const step = Math.max(1, Math.floor(all.length / max));
  stored = [];
  const targets: CharTarget[] = [];
  for (let k = 0; k < all.length && targets.length < max; k += step) {
    const t = all[k];
    if (!t) continue;
    const c1 = center(rangeRect(t.node, t.offset));
    const c2 = center(rangeRect(t.node, t.offset + 1));
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const dist = Math.hypot(dx, dy);
    const glyphHeight = rangeRect(t.node, t.offset).height;
    if (dist === 0 || dist > glyphHeight * 1.5) continue; // next glyph wrapped to another line
    const x = c1.x - 0.15 * dx;
    const y = c1.y - 0.15 * dy;
    if (x < clip.left + 4 || x > clip.right - 4 || y < clip.top + 4 || y > clip.bottom - 4) continue;
    stored.push(t);
    targets.push({ id: stored.length - 1, x, y, char: t.node.data[t.offset] ?? '' });
  }
  return targets;
}

/** Recompute target `id`'s click point now (clicks can scroll the view). */
export function targetPoint(id: number): { x: number; y: number } | null {
  const t = stored[id];
  if (!t) return null;
  const c1 = center(rangeRect(t.node, t.offset));
  const c2 = center(rangeRect(t.node, t.offset + 1));
  return { x: c1.x - 0.15 * (c2.x - c1.x), y: c1.y - 0.15 * (c2.y - c1.y) };
}

/** Did the last click put the DOM caret exactly before target `id`? */
export function checkCaret(id: number): { ok: boolean; expected: number; got: number | null; sameNode: boolean } {
  const t = stored[id];
  const sel = window.getSelection();
  if (!t || !sel) return { ok: false, expected: -1, got: null, sameNode: false };
  const sameNode = sel.anchorNode === t.node;
  return { ok: sameNode && sel.anchorOffset === t.offset, expected: t.offset, got: sel.anchorOffset, sameNode };
}

/** Browser hit test only (no input events): does caretPositionFromPoint land on each target? */
export function hitTest(targets: CharTarget[]): number {
  let ok = 0;
  for (const t of targets) {
    const s = stored[t.id];
    const pos = document.caretPositionFromPoint(t.x, t.y);
    if (s && pos && pos.offsetNode === s.node && pos.offset === s.offset) ok++;
  }
  return ok;
}

export function nextFrames(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
