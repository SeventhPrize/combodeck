/** Colours a deck uses: for the colour picker's "used in this deck" row and for `check`. */
import { mapNodes } from './richtext.ts';
import { walkObjects, type Deck, type RichNode, type SlideObject } from './schema.ts';
import { objectDocs, textFields } from './textHost.ts';

/** Every colour value an object uses (fill, outline, text, run colours), as written. */
export function objectColors(o: SlideObject): string[] {
  const out: string[] = [];
  if ('fill' in o && o.fill !== 'none') out.push(o.fill);
  if ('stroke' in o && o.stroke) out.push(o.stroke.color);
  const text = textFields(o);
  if (text) out.push(text.style.color);
  if (o.type === 'table') {
    out.push(o.style.color, o.style.borderColor);
    if (o.style.headerFill !== 'none') out.push(o.style.headerFill);
    out.push(o.style.bandFill);
    for (const r of o.rows) for (const c of r.cells) if (c?.fill && c.fill !== 'none') out.push(c.fill);
  }
  for (const doc of objectDocs(o)) {
    mapNodes(doc, (n: RichNode) => {
      for (const m of n.marks ?? []) if (m.type === 'textStyle' && typeof m.attrs?.['color'] === 'string') out.push(m.attrs['color']);
      return n;
    });
  }
  return out;
}

/** Colours used in the deck, most used first, each with where it is used. */
export function deckColors(deck: Deck): { color: string; count: number; slides: string[] }[] {
  const seen = new Map<string, { color: string; count: number; slides: string[] }>();
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) {
      for (const color of objectColors(o)) {
        const key = color.toLowerCase();
        const entry = seen.get(key) ?? { color, count: 0, slides: [] };
        entry.count++;
        if (!entry.slides.includes(slide.id)) entry.slides.push(slide.id);
        seen.set(key, entry);
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count);
}
