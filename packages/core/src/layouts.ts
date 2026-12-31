/**
 * Starter slide layouts (M28, decision 0032): a new slide with empty text boxes whose prompts ("Click
 * to add title", "Click to add text") show in the editor until they are filled. The boxes are the
 * slide's own objects, sized for the deck's slide size, with the theme's heading and body fonts.
 * Each box has a `name` (Title, Text, Text 2, Sidebar), from which `slide.add` makes its id, so a
 * script can fill a new slide's boxes by id (decision 0053).
 */
import type { SlideSize } from './schema.ts';

export const SLIDE_LAYOUTS = ['blank', 'title', 'titleBody', 'twoColumns', 'threeColumns', 'titleSidebar'] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const SLIDE_LAYOUT_NAMES: Record<SlideLayout, string> = {
  blank: 'Blank',
  title: 'Title Only',
  titleBody: 'Title and Body',
  twoColumns: 'Title and Two Columns',
  threeColumns: 'Title and Three Columns',
  titleSidebar: 'Title, Text and Sidebar',
};

const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };

/** The objects (without ids) a layout puts on a slide of `size`. */
export function layoutObjects(layout: SlideLayout, size: SlideSize): Record<string, unknown>[] {
  if (layout === 'blank') return [];
  const { width: W, height: H } = size;
  // Proportions of a 16:9 slide 960 × 540 pt: 48 pt margins, a 36 pt title, 20 pt body text.
  const k = H / 540;
  const margin = Math.round(Math.min(W, H * (16 / 9)) * 0.05);
  const titleTop = Math.round(margin * 0.6);
  const titleHeight = Math.round(80 * k);
  const title = {
    type: 'text',
    name: 'Title',
    x: margin,
    y: titleTop,
    width: W - 2 * margin,
    height: titleHeight,
    autoHeight: false,
    autofit: 'shrink',
    verticalAlign: 'bottom',
    placeholder: 'Click to add title',
    style: { fontFamily: 'heading', fontSize: Math.round(36 * k), bold: true },
    content: EMPTY,
  };
  if (layout === 'title') return [title];
  const top = titleTop + titleHeight + Math.round(18 * k);
  const bottom = H - margin;
  const gap = Math.round(W * 0.03);
  if (layout === 'titleSidebar') {
    // A shaded column on the right, about a third of the width, from 20 pt below the top edge down
    // to the bottom margin of the other layouts, so a footer below it stays clear (decision 0055);
    // the title and the text share the rest. The title's first line is level with the sidebar's
    // (the sidebar's padding less a text box's default 3.6 pt), and the text ends where the sidebar
    // does. The title is smaller than on the other layouts (28 pt, not 36 pt) and one line high, so
    // that a title of about 35 characters fits in two thirds of the width; a longer one shrinks.
    const sideWidth = Math.round((W - 2 * margin) * 0.38);
    const sideX = W - margin - sideWidth;
    const mainWidth = sideX - gap - margin;
    const pad = Math.round(14 * k);
    const sideTop = Math.round(20 * k);
    const sideBottom = bottom;
    const titleY = Math.round(sideTop + pad - 3.6);
    const titleH = Math.round(44 * k);
    const textTop = titleY + titleH + Math.round(14 * k);
    return [
      { ...title, y: titleY, height: titleH, width: mainWidth, verticalAlign: 'top', style: { ...title.style, fontSize: Math.round(28 * k) } },
      {
        type: 'text',
        name: 'Text',
        x: margin,
        y: textTop,
        width: mainWidth,
        height: sideBottom - textTop,
        autoHeight: false,
        autofit: 'shrink',
        placeholder: 'Click to add text',
        style: { fontFamily: 'body', fontSize: Math.round(20 * k) },
        content: EMPTY,
      },
      {
        type: 'text',
        name: 'Sidebar',
        x: sideX,
        y: sideTop,
        width: sideWidth,
        height: sideBottom - sideTop,
        autoHeight: false,
        autofit: 'shrink',
        fill: 'light',
        padding: { top: pad, right: pad, bottom: pad, left: pad },
        placeholder: 'Click to add sidebar text',
        style: { fontFamily: 'body', fontSize: Math.round(16 * k), lineHeight: 1.3, spaceAfter: Math.round(7 * k) },
        content: EMPTY,
      },
    ];
  }
  const columns = layout === 'titleBody' ? 1 : layout === 'twoColumns' ? 2 : 3;
  const width = (W - 2 * margin - gap * (columns - 1)) / columns;
  const bodies = Array.from({ length: columns }, (_, i) => ({
    type: 'text',
    name: i === 0 ? 'Text' : `Text ${i + 1}`,
    x: margin + i * (width + gap),
    y: top,
    width,
    height: bottom - top,
    autoHeight: false,
    autofit: 'shrink',
    placeholder: 'Click to add text',
    style: { fontFamily: 'body', fontSize: Math.round(20 * k) },
    content: EMPTY,
  }));
  return [title, ...bodies];
}
