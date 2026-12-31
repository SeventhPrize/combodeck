/**
 * Fitted text (decision 0020) measured in the DOM. The editor stores each box's scale
 * (`fontScale`) but can measure only the slide on its canvas, so a slide it has not shown (one an
 * agent, a script or another program wrote) can carry a stale scale. The slide show and the export
 * page (PDF, pictures, `get_slide`) therefore fit the text themselves, in the page only, without
 * changing the deck.
 */
import { slideObjects, textFields, textScale, walkObjects, type Deck, type Slide, type TextFields } from '@combodeck/core';

const PX_PER_PT = 96 / 72;

/** Draw the text area `el` at scale `s`, as the renderer would (`textAreaStyle`). */
function setScale(el: HTMLElement, f: TextFields, s: number): void {
  const p = f.padding;
  el.style.zoom = s === 1 ? '' : String(s);
  el.style.padding = `${p.top / s}pt ${p.right / s}pt ${p.bottom / s}pt ${p.left / s}pt`;
}

/**
 * The text scale at which the text area `el` fits its box: the largest scale that fits, at most 1
 * for `shrink`. Tried by setting the area's zoom and insets for a moment; sizes are read in the
 * area's own (zoomed) coordinates, so rotation and any outer zoom or transform do not matter.
 */
export function fitScale(el: HTMLElement, f: TextFields): number {
  const saved = { zoom: el.style.zoom, padding: el.style.padding };
  const p = f.padding;
  const fits = (s: number): boolean => {
    setScale(el, f, s);
    const kids = [...el.children] as HTMLElement[];
    if (!kids.length) return true;
    const top = Math.min(...kids.map((c) => c.offsetTop));
    const bottom = Math.max(...kids.map((c) => c.offsetTop + c.offsetHeight));
    const inset = ((p.top + p.bottom) / s) * PX_PER_PT;
    return bottom - top <= el.clientHeight - inset + 0.5 && el.scrollWidth <= el.clientWidth + 1;
  };
  try {
    const max = f.autofit === 'shrink' ? 1 : 10;
    const current = textScale(f);
    // Still right: the current scale fits and a slightly larger one does not.
    if (fits(current) && (current >= max || !fits(Math.min(max, current * 1.02)))) return current;
    if (fits(max)) return max;
    let lo = 0.05;
    let hi = max;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo * 100) / 100;
  } finally {
    el.style.zoom = saved.zoom;
    el.style.padding = saved.padding;
  }
}

/** The text area of object `o` inside `root`, or null. */
function textArea(root: ParentNode, id: string, shape: boolean): HTMLElement | null {
  const key = CSS.escape(id);
  return root.querySelector<HTMLElement>(shape ? `.cd-shape-text[data-text-of="${key}"] > .cd-text` : `.cd-textbox[data-object-id="${key}"] > .cd-text`);
}

/**
 * Fit every fitted text area of `slide` drawn inside `root` (one slide's content) to its box, in
 * the page only. Returns how many areas were drawn at a scale other than the stored one.
 */
export function fitSlideText(root: ParentNode, deck: Deck, slide: Slide): number {
  let changed = 0;
  for (const o of walkObjects(slideObjects(deck, slide))) {
    const f = textFields(o);
    if (!f?.autofit || f.autoHeight) continue;
    const el = textArea(root, o.id, o.type !== 'text');
    if (!el) continue;
    const s = fitScale(el, f);
    setScale(el, f, s);
    if (s !== textScale(f)) changed++;
  }
  return changed;
}
