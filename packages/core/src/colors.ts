/** Colours a deck uses: for the colour picker's "used in this deck" row and for `check`. */
import { mapDoc, mapNodes } from './richtext.ts';
import { walkObjects, type Deck, type RichDoc, type RichNode, type SlideObject } from './schema.ts';
import { objectDocs, textFields } from './textHost.ts';

/** Every colour value an object uses (fill, outline, text, run colours), as written. */
export function objectColors(o: SlideObject): string[] {
  const out: string[] = [];
  if ('fill' in o && o.fill !== 'none') out.push(o.fill);
  if ('gradient' in o && o.gradient) for (const stop of o.gradient.stops) out.push(stop.color);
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

/**
 * Recolor an object (decision 0027): every colour it uses (fill, gradient stops, outline, text and
 * run colours, a table's colours), and its children's, replaced by `map` (keys compared without
 * case). Colours not in the map stay.
 */
export function recolorObject(o: SlideObject, map: Readonly<Record<string, string>>): SlideObject {
  const lower = new Map(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]));
  const c = <T extends string>(v: T): T | string => lower.get(v.toLowerCase()) ?? v;
  const doc = (d: RichDoc): RichDoc =>
    mapDoc(d, (n: RichNode) =>
      n.marks?.some((m) => m.type === 'textStyle' && typeof m.attrs?.['color'] === 'string')
        ? { ...n, marks: n.marks.map((m) => (m.type === 'textStyle' && typeof m.attrs?.['color'] === 'string' ? { ...m, attrs: { ...m.attrs, color: c(m.attrs['color']) } } : m)) }
        : n,
    );
  const next: Record<string, unknown> = { ...o };
  if ('fill' in o && o.fill !== 'none') next['fill'] = c(o.fill);
  if ('gradient' in o && o.gradient) next['gradient'] = { ...o.gradient, stops: o.gradient.stops.map((s) => ({ ...s, color: c(s.color) })) };
  if ('stroke' in o && o.stroke) next['stroke'] = { ...o.stroke, color: c(o.stroke.color) };
  if (o.type === 'text') next['style'] = { ...o.style, color: c(o.style.color) };
  if (o.type === 'text') next['content'] = doc(o.content);
  if ((o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path') && o.text) next['text'] = { ...o.text, style: { ...o.text.style, color: c(o.text.style.color) }, content: doc(o.text.content) };
  if (o.type === 'table') {
    next['style'] = { ...o.style, color: c(o.style.color), borderColor: c(o.style.borderColor), bandFill: c(o.style.bandFill), ...(o.style.headerFill !== 'none' ? { headerFill: c(o.style.headerFill) } : {}) };
    next['rows'] = o.rows.map((r) => ({ ...r, cells: r.cells.map((cell) => (cell ? { ...cell, content: doc(cell.content), ...(cell.fill && cell.fill !== 'none' ? { fill: c(cell.fill) } : {}) } : cell)) }));
  }
  if (o.type === 'group') next['children'] = o.children.map((ch) => recolorObject(ch, map));
  return next as SlideObject;
}
