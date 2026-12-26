/**
 * Starter slide layouts (M28, decision 0032): a new slide with empty text boxes whose prompts ("Click
 * to add title", "Click to add text") show in the editor until they are filled. The boxes are the
 * slide's own objects, sized for the deck's slide size, with the theme's heading and body fonts.
 */
import type { SlideSize } from './schema.ts';

export const SLIDE_LAYOUTS = ['blank', 'title', 'titleBody', 'twoColumns', 'threeColumns'] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const SLIDE_LAYOUT_NAMES: Record<SlideLayout, string> = {
  blank: 'Blank',
  title: 'Title Only',
  titleBody: 'Title and Body',
  twoColumns: 'Title and Two Columns',
  threeColumns: 'Title and Three Columns',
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
  const columns = layout === 'titleBody' ? 1 : layout === 'twoColumns' ? 2 : 3;
  const top = titleTop + titleHeight + Math.round(18 * k);
  const bottom = H - margin;
  const gap = Math.round(W * 0.03);
  const width = (W - 2 * margin - gap * (columns - 1)) / columns;
  const bodies = Array.from({ length: columns }, (_, i) => ({
    type: 'text',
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
