/**
 * Symbols (decision 0023): objects kept once in `deck.json` › `symbols` and drawn by every
 * `symbol` object (an instance) on the slides, scaled from the symbol's frame into the instance's
 * box and rotated with it. An instance may replace the text of the symbol's text boxes and shapes
 * (`text`, by their id in the symbol); everything else comes from the symbol, so redefining the
 * symbol updates every instance.
 */
import type { Box } from './geometry.ts';
import type { Deck, RichDoc, SlideObject, SymbolDef, SymbolInstance } from './schema.ts';
import { isShapeTextHost } from './textHost.ts';
import { boundsToBox, mapObject, objectBounds, rotateObject, unionBounds } from './transform.ts';

/** The symbol's frame: the bounds of its objects. */
export function symbolFrame(def: Pick<SymbolDef, 'objects'>): Box {
  return boundsToBox(unionBounds(def.objects.map(objectBounds)));
}

/** The symbol called `id`, if the deck has it. */
export function findSymbol(deck: Pick<Deck, 'symbols'>, id: string): SymbolDef | undefined {
  return deck.symbols?.find((s) => s.id === id);
}

/** Replace the text of `o` (a text box or a shape holding text) by `content`. */
function withText(o: SlideObject, content: RichDoc): SlideObject {
  if (o.type === 'text') return { ...o, content };
  if (isShapeTextHost(o) && o.text) return { ...o, text: { ...o.text, content } };
  return o;
}

/** The symbol's objects with the instance's text replacements, in the symbol's coordinates. */
export function instanceContent(inst: Pick<SymbolInstance, 'text'>, def: SymbolDef): SlideObject[] {
  const text = inst.text;
  if (!text || Object.keys(text).length === 0) return def.objects;
  const swap = (o: SlideObject): SlideObject => {
    if (o.type === 'group') return { ...o, children: o.children.map(swap) };
    const t = text[o.id];
    return t ? withText(o, t) : o;
  };
  return def.objects.map(swap);
}

/** The scale from the symbol's frame to the instance's box (1 for an empty dimension). */
export function instanceScale(inst: Pick<SymbolInstance, 'width' | 'height'>, frame: Box): { sx: number; sy: number } {
  return { sx: frame.width > 0 ? inst.width / frame.width : 1, sy: frame.height > 0 ? inst.height / frame.height : 1 };
}

/** Sizes that scale with a symbol drawn larger or smaller: font sizes and stroke widths. */
function scaleLook(o: SlideObject, k: number): SlideObject {
  if (k === 1) return o;
  const r = { ...o } as Record<string, unknown>;
  const stroke = r['stroke'] as { width: number } | null | undefined;
  if (stroke) r['stroke'] = { ...stroke, width: stroke.width * k };
  if (o.type === 'text') r['style'] = { ...o.style, fontSize: o.style.fontSize * k };
  if (o.type === 'code') r['fontSize'] = o.fontSize * k;
  if (isShapeTextHost(o) && o.text) r['text'] = { ...o.text, style: { ...o.text.style, fontSize: o.text.style.fontSize * k } };
  if (o.type === 'group') r['children'] = o.children.map((c) => scaleLook(c, k));
  return r as SlideObject;
}

/**
 * The instance as plain objects on the slide (detaching it): the symbol's objects mapped into the
 * instance's box and rotated with it. Font sizes and stroke widths scale by the geometric mean of
 * the two scale factors, so a uniformly scaled instance keeps its look exactly.
 */
export function detachedObjects(inst: SymbolInstance, def: SymbolDef): SlideObject[] {
  const frame = symbolFrame(def);
  const to: Box = { x: inst.x, y: inst.y, width: inst.width, height: inst.height, rotation: 0 };
  const { sx, sy } = instanceScale(inst, frame);
  const k = Math.sqrt(sx * sy);
  const center = { x: inst.x + inst.width / 2, y: inst.y + inst.height / 2 };
  return instanceContent(inst, def).map((o) => rotateObject(scaleLook(mapObject(o, frame, to), k), center, inst.rotation));
}

/** The ids of the symbol's objects whose text an instance may replace (text boxes and shapes with text). */
export function symbolTextIds(def: SymbolDef): string[] {
  const ids: string[] = [];
  const walk = (list: readonly SlideObject[]) => {
    for (const o of list) {
      if (o.type === 'group') walk(o.children);
      else if (o.type === 'text' || (isShapeTextHost(o) && o.text)) ids.push(o.id);
    }
  };
  walk(def.objects);
  return ids;
}

/** How many instances of each symbol the deck's slides hold. */
export function symbolUse(deck: Pick<Deck, 'slides'>): Map<string, number> {
  const use = new Map<string, number>();
  const walk = (list: readonly SlideObject[]) => {
    for (const o of list) {
      if (o.type === 'group') walk(o.children);
      else if (o.type === 'symbol') use.set(o.symbol, (use.get(o.symbol) ?? 0) + 1);
    }
  };
  for (const s of deck.slides) walk(s.objects);
  return use;
}
