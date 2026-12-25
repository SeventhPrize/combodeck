/**
 * Named object styles (decision 0023), on the model of Illustrator's graphic styles: a theme names
 * sets of fill, outline and text settings; an object links to one by name (`namedStyle`) and takes
 * its settings. Editing the style in the theme restyles every linked object; changing a setting the
 * style controls on one object unlinks that object (it keeps its look). Run-level formatting inside
 * the text (a bold word) is not a box setting, so it does not unlink.
 */
import { current, isDraft, original, type Draft } from 'immer';
import type { CommandEnv } from './commands.ts';
import { StrokeSchema, walkObjects, type Deck, type SlideObject } from './schema.ts';
import { isShapeTextHost } from './textHost.ts';
import type { ObjectStyle } from './theme.ts';

const set = <T extends object>(o: T | undefined): Partial<T> =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as Partial<T>;

/** `o` with the settings of style `def` that it can take. Groups and their children are left alone. */
export function applyNamedStyle<T extends SlideObject>(o: T, def: ObjectStyle): T {
  if (o.type === 'group') return o;
  const out = { ...o } as Record<string, unknown>;
  if (def.opacity !== undefined) out['opacity'] = def.opacity;
  if (def.fill !== undefined && 'fill' in o) out['fill'] = def.fill;
  if (def.stroke !== undefined && 'stroke' in o) {
    const now = o.stroke as Record<string, unknown> | null;
    if (def.stroke === null) {
      // Lines and connectors always have a stroke.
      if (o.type !== 'line' && o.type !== 'connector') out['stroke'] = null;
    } else {
      out['stroke'] = StrokeSchema.parse({ ...(now ?? {}), ...set(def.stroke) });
    }
  }
  if (def.cornerRadius !== undefined && 'cornerRadius' in o) out['cornerRadius'] = def.cornerRadius;
  if (o.type === 'text') {
    if (def.padding) out['padding'] = { ...def.padding };
    if (def.text) out['style'] = { ...o.style, ...set(def.text) };
  } else if (isShapeTextHost(o) && o.text) {
    out['text'] = {
      ...o.text,
      ...(def.padding ? { padding: { ...def.padding } } : {}),
      ...(def.text ? { style: { ...o.text.style, ...set(def.text) } } : {}),
    };
  }
  return out as T;
}

/** A named style with the look of `o`: its fill, outline, corner radius, opacity (if not 1) and box text style. */
export function styleFromObject(o: SlideObject): ObjectStyle {
  const r = o as Record<string, unknown>;
  const s: ObjectStyle = {};
  if (o.opacity !== 1) s.opacity = o.opacity;
  if (typeof r['fill'] === 'string') s.fill = r['fill'];
  if ('stroke' in o) {
    const k = o.stroke as { color: string; width: number; dash: string | number[]; cap: string; join: string } | null;
    s.stroke = k ? ({ color: k.color, width: k.width, dash: k.dash, cap: k.cap, join: k.join } as NonNullable<ObjectStyle['stroke']>) : null;
  }
  if (typeof r['cornerRadius'] === 'number') s.cornerRadius = r['cornerRadius'];
  if (o.type === 'text') {
    s.padding = { ...o.padding };
    s.text = { ...o.style };
  } else if (isShapeTextHost(o) && o.text) {
    s.padding = { ...o.text.padding };
    s.text = { ...o.text.style };
  }
  return s;
}

/** The settings a named style can control, as one comparable string. */
export function styledLook(o: SlideObject): string {
  const r = o as Record<string, unknown>;
  const text = isShapeTextHost(o) && o.text ? { style: o.text.style, padding: o.text.padding } : undefined;
  return JSON.stringify([r['opacity'], r['fill'], r['stroke'], r['cornerRadius'], o.type === 'text' ? [o.style, o.padding] : text]);
}

/** Whether `o` looks other than style `def` makes it. */
export function deviatesFrom(o: SlideObject, def: ObjectStyle): boolean {
  return styledLook(applyNamedStyle(o, def)) !== styledLook(o);
}

/** Every object (also inside groups) linked to a style, with the slide it is on. */
export function* styledObjects(deck: Pick<Deck, 'slides'>): Generator<{ slide: string; object: SlideObject }> {
  for (const slide of deck.slides) {
    for (const object of walkObjects(slide.objects)) if (object.namedStyle !== undefined) yield { slide: slide.id, object };
  }
}

type Fix = { kind: 'apply' | 'unlink' };

/**
 * Command derivation: an object that gets a style link (new, or relinked by `object.update` or
 * `object.applyStyle`) takes the style's settings; an object whose styled settings this command
 * changed away from its style is unlinked. Needs the theme (`env.theme`); without it, nothing.
 */
export function keepNamedStyles(deck: Draft<Deck>, env: CommandEnv): void {
  const styles = env.theme?.styles;
  if (!styles || Object.keys(styles).length === 0) return;
  const before = original(deck) as Deck | undefined;
  const now = current(deck) as Deck;
  const prevSlides = new Map((before?.slides ?? []).map((s) => [s.id, s]));
  const fixes = new Map<string, Fix>();
  for (const slide of now.slides) {
    const prev = prevSlides.get(slide.id);
    if (prev === slide) continue; // untouched by this command
    let prevObjects: Map<string, SlideObject> | undefined;
    for (const o of walkObjects(slide.objects)) {
      if (o.namedStyle === undefined) continue;
      const def = styles[o.namedStyle];
      if (!def) continue;
      prevObjects ??= new Map(prev ? [...walkObjects(prev.objects)].map((p) => [p.id, p] as const) : []);
      const p = prevObjects.get(o.id);
      if (p === o) continue;
      if (!p || p.namedStyle !== o.namedStyle) {
        if (deviatesFrom(o, def)) fixes.set(o.id, { kind: 'apply' });
      } else if (styledLook(p) !== styledLook(o) && deviatesFrom(o, def)) {
        fixes.set(o.id, { kind: 'unlink' });
      }
    }
  }
  if (fixes.size === 0) return;
  const visit = (list: Draft<SlideObject>[]) => {
    list.forEach((o, i) => {
      if (o.type === 'group') visit(o.children);
      const fix = fixes.get(o.id);
      if (!fix) return;
      if (fix.kind === 'unlink') delete o.namedStyle;
      else list[i] = applyNamedStyle((isDraft(o) ? current(o) : o) as SlideObject, styles[o.namedStyle!]!);
    });
  };
  for (const slide of deck.slides) visit(slide.objects);
}

/**
 * The deck with every object linked to a named style restyled from `theme` (exports run on this,
 * so a theme edited outside the app shows even before the app has restyled the deck's files).
 * Returns `deck` itself when nothing changes.
 */
export function syncedDeck(deck: Deck, theme: { styles: Record<string, ObjectStyle> }): Deck {
  const styles = theme.styles;
  if (Object.keys(styles).length === 0) return deck;
  let changed = false;
  const fix = (o: SlideObject): SlideObject => {
    const kids = o.type === 'group' ? o.children.map(fix) : null;
    const base = kids && kids.some((k, i) => k !== (o as { children: SlideObject[] }).children[i]) ? ({ ...o, children: kids } as SlideObject) : o;
    const def = base.namedStyle === undefined ? undefined : styles[base.namedStyle];
    if (!def || !deviatesFrom(base, def)) return base;
    changed = true;
    return applyNamedStyle(base, def);
  };
  const slides = deck.slides.map((s) => {
    const objects = s.objects.map(fix);
    return objects.some((o, i) => o !== s.objects[i]) ? { ...s, objects } : s;
  });
  return changed ? { ...deck, slides } : deck;
}
