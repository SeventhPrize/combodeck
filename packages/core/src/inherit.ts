/**
 * Slide inheritance (SCOPE §6.1, decision 0012). A slide may name a `parent`: the parent's objects
 * (its own and what it inherits) show underneath as a locked base layer, minus the ids the child
 * lists in `hide`. A `hidden` slide is not presented or exported: a master for others to inherit
 * (footer, slide number, logo, placeholders).
 *
 * Presenting steps through slides in deck order, so a child placed right after its parent is the
 * next build step (beamer's `\pause`). Slide numbers count *frames*: a visible slide whose parent
 * is also visible is a step of that frame and shares its number.
 */
import { SlideObjectSchema, walkObjects, type Deck, type Slide, type SlideObject } from './schema.ts';
import { mergeObjects, mergeRowOf } from './merge.ts';

/** The chain of parents of `slide`, nearest first. Stops at a missing parent or a cycle. */
export function ancestors(deck: Pick<Deck, 'slides'>, slide: Slide): Slide[] {
  if (slide.parent === undefined) return [];
  const byId = slidesById(deck);
  const out: Slide[] = [];
  const seen = new Set([slide.id]);
  let next: string | undefined = slide.parent;
  while (next !== undefined && !seen.has(next)) {
    const parent = byId.get(next);
    if (!parent) break;
    out.push(parent);
    seen.add(next);
    next = parent.parent;
  }
  return out;
}

const byIdCache = new WeakMap<readonly Slide[], ReadonlyMap<string, Slide>>();

/**
 * The deck's slides by id. Cached per slide list once the list is frozen (every deck state the
 * session holds is: Immer freezes what it produces), so the many per-slide lookups of a render cost
 * one pass over the deck rather than one each (M27, decision 0033). A command's draft is not
 * frozen and can change, so it gets a fresh map.
 */
export function slidesById(deck: Pick<Deck, 'slides'>): ReadonlyMap<string, Slide> {
  const frozen = Object.isFrozen(deck.slides);
  let m = frozen ? byIdCache.get(deck.slides) : undefined;
  if (!m) {
    m = new Map(deck.slides.map((s) => [s.id, s]));
    if (frozen) byIdCache.set(deck.slides, m);
  }
  return m;
}

/** Why `parent` cannot be the parent of slide `id` (missing, itself, a descendant), or null. */
export function parentProblem(deck: Pick<Deck, 'slides'>, id: string, parent: string): string | null {
  if (parent === id) return 'a slide cannot be its own parent';
  const target = deck.slides.find((s) => s.id === parent);
  if (!target) return `no slide "${parent}"`;
  if (ancestors(deck, target).some((s) => s.id === id)) return `slide "${parent}" inherits from "${id}" (a cycle)`;
  return null;
}

/** Slides whose parent chain loops back on itself (file edits can make one). */
export function slidesInCycles(deck: Pick<Deck, 'slides'>): string[] {
  const byId = new Map(deck.slides.map((s) => [s.id, s]));
  const out: string[] = [];
  for (const s of deck.slides) {
    const seen = new Set<string>();
    let at: Slide | undefined = s;
    while (at?.parent !== undefined && !seen.has(at.id)) {
      seen.add(at.id);
      if (at.parent === s.id) {
        out.push(s.id);
        break;
      }
      at = byId.get(at.parent);
    }
  }
  return out;
}

/**
 * The objects `slide` inherits, back to front: the root ancestor's first. Each ancestor contributes
 * what it shows itself (its own objects, minus what it hides of its own inheritance); then this
 * slide's `hide` list removes objects by id. Each slide's `restyle` changes how what it inherits
 * looks, for itself and the slides after it in the chain (decision 0021).
 */
export function inheritedObjects(deck: Pick<Deck, 'slides'>, slide: Slide): SlideObject[] {
  const chain = ancestors(deck, slide).reverse(); // root first
  let shown: SlideObject[] = [];
  for (const s of chain) {
    const hide = new Set(s.hide ?? []);
    shown = [...behindInherited(s), ...restyled(shown.filter((o) => !hide.has(o.id)), s.restyle), ...aboveInherited(s)];
  }
  const hide = new Set(slide.hide ?? []);
  const own = restyled(shown.filter((o) => !hide.has(o.id)), slide.restyle);
  // A merged slide fills the placeholders of what it inherits from its row (decision 0024).
  const row = mergeRowOf(deck, slide);
  return row ? mergeObjects(own, row) : own;
}

/**
 * `props` merged over `base`. Nested settings merge too, so `{ "style": { "bold": true } }` makes
 * a text box bold and keeps the rest of its text style. Arrays and other values replace.
 */
export function mergeRestyle(base: object, props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(props)) {
    const b = out[k];
    out[k] = isPlainRecord(v) && isPlainRecord(b) ? mergeRestyle(b, v) : v;
  }
  return out;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** One object with restyled properties merged in; the object as it was when they do not fit its type. */
export function restyleObject(o: SlideObject, props: Record<string, unknown>): SlideObject {
  const parsed = SlideObjectSchema.safeParse({ ...mergeRestyle(o, props), id: o.id, type: o.type });
  return parsed.success ? parsed.data : o;
}

/** `objects` with a slide's `restyle` applied (to group members too). */
function restyled(objects: SlideObject[], restyle: Slide['restyle']): SlideObject[] {
  if (!restyle || !Object.keys(restyle).length) return objects;
  return objects.map((o) => {
    const r = restyle[o.id];
    const self = r ? restyleObject(o, r) : o;
    return self.type === 'group' ? { ...self, children: restyled(self.children, restyle) } : self;
  });
}

/** Everything the slide shows: inherited objects underneath, then its own. */
export function slideObjects(deck: Pick<Deck, 'slides'>, slide: Slide): SlideObject[] {
  return [...behindInherited(slide), ...inheritedObjects(deck, slide), ...aboveInherited(slide)];
}

/** A slide's own objects drawn behind what it inherits (decision 0039), back to front. */
export function behindInherited(slide: Pick<Slide, 'objects'>): SlideObject[] {
  return slide.objects.filter((o) => o.behindParent);
}

/** A slide's own objects drawn in front of what it inherits: all but those behind. */
export function aboveInherited(slide: Pick<Slide, 'objects'>): SlideObject[] {
  return slide.objects.filter((o) => !o.behindParent);
}

/** The ids a slide could hide: every object its parent chain shows, hidden or not. */
export function inheritableIds(deck: Pick<Deck, 'slides'>, slide: Slide): string[] {
  if (slide.parent === undefined) return [];
  const parent = deck.slides.find((s) => s.id === slide.parent);
  return parent ? slideObjects(deck, parent).map((o) => o.id) : [];
}

/** Slides that are presented and exported, in order (hidden masters left out). */
export function visibleSlides<T extends Pick<Slide, 'hidden'>>(deck: { slides: readonly T[] }): T[] {
  return deck.slides.filter((s) => !s.hidden);
}

/** Slide numbers as shown by slide-number fields: `number` of `count` frames. */
export interface SlideNumber {
  number: number;
  count: number;
  /** The build step within the frame: 1 for its first slide, 2 for the next, … (decision 0021). */
  step: number;
}

/**
 * Number every slide by frame: a visible slide whose parent is visible is a build step of the
 * same frame and shares its number; other visible slides start a new frame. A hidden slide gets
 * the number of the frame shown before it (so a master previewed alone shows a plausible number).
 * With the footer's `countHidden` (decision 0035), hidden slides other than masters (hidden slides
 * that others inherit from) are numbered as if shown, so hiding a slide leaves the numbers alone.
 */
export function slideNumbers(deck: Pick<Deck, 'slides'> & { footer?: Deck['footer'] }): Map<string, SlideNumber> {
  const parents = new Set(deck.slides.map((s) => s.parent).filter((p): p is string => p !== undefined));
  const counted = (s: Slide) => !s.hidden || (deck.footer?.countHidden === true && !parents.has(s.id));
  const visible = new Set(deck.slides.filter(counted).map((s) => s.id));
  const numbers = new Map<string, number>();
  const steps = new Map<string, number>();
  let frame = 0;
  for (const s of deck.slides) {
    if (!visible.has(s.id)) continue;
    const step = s.parent !== undefined && visible.has(s.parent) && numbers.has(s.parent);
    numbers.set(s.id, step ? numbers.get(s.parent!)! : ++frame);
    steps.set(s.id, step ? steps.get(s.parent!)! + 1 : 1);
  }
  const out = new Map<string, SlideNumber>();
  let last = 1;
  for (const s of deck.slides) {
    const n = numbers.get(s.id);
    if (n !== undefined) last = n;
    out.set(s.id, { number: n ?? last, count: Math.max(frame, 1), step: steps.get(s.id) ?? 1 });
  }
  return out;
}

/**
 * Handout export: only the last build step of each frame (a visible slide is left out when a later
 * visible slide continues from it, i.e. names it as parent).
 */
export function lastSteps<T extends Pick<Slide, 'id' | 'parent' | 'hidden'>>(deck: { slides: readonly T[] }): T[] {
  const visible = deck.slides.filter((s) => !s.hidden);
  const continued = new Set(visible.map((s) => s.parent).filter((p): p is string => p !== undefined));
  return visible.filter((s) => !continued.has(s.id));
}

/** Depth in the parent chain (0 for a slide without a parent). */
export function slideDepth(deck: Pick<Deck, 'slides'>, slide: Slide): number {
  return ancestors(deck, slide).length;
}

/**
 * How deep `slide` sits among build steps, as the slide list indents it (M24): ancestors that are
 * masters (hidden slides) do not count, so a master's slides sit at the left edge.
 */
export function buildDepth(deck: Pick<Deck, 'slides'>, slide: Slide): number {
  return ancestors(deck, slide).filter((a) => !a.hidden).length;
}

/** `id` and the run of its descendants that follows it in the deck (a slide's family). */
export function slideFamily(deck: Pick<Deck, 'slides'>, id: string): string[] {
  const at = deck.slides.findIndex((s) => s.id === id);
  if (at < 0) return [];
  const out = [id];
  for (const s of deck.slides.slice(at + 1)) {
    if (!ancestors(deck, s).some((a) => a.id === id)) break;
    out.push(s.id);
  }
  return out;
}

/** Child slides of `id`, in deck order. */
export function childSlides(deck: Pick<Deck, 'slides'>, id: string): Slide[] {
  return deck.slides.filter((s) => s.parent === id);
}

/**
 * Where a new child of `id` goes: after the run of its descendants that follows it in the deck, so
 * children keep the order they were added in. The id of the slide to insert after (`id` itself when
 * no descendant follows it).
 */
export function childInsertPoint(deck: Pick<Deck, 'slides'>, id: string): string {
  const at = deck.slides.findIndex((s) => s.id === id);
  let last = id;
  for (const s of deck.slides.slice(at + 1)) {
    if (!ancestors(deck, s).some((a) => a.id === id)) break;
    last = s.id;
  }
  return last;
}

/** Every object id on any slide (for hide lists, which may name only inheritable ids). */
export function objectIdsOf(slide: Slide): string[] {
  return [...walkObjects(slide.objects)].map((o) => o.id);
}

/** The deck's sections (decision 0021): their titles in order, and the section each slide is in. */
export interface Sections {
  titles: string[];
  /** Slide id → index into `titles`; a slide before the first section is not listed. */
  of: Map<string, number>;
}

/**
 * Sections in deck order. A shown slide with `section` starts one; a hidden slide (a master) starts
 * none but is counted in the section it sits in.
 */
export function slideSections(deck: Pick<Deck, 'slides'>): Sections {
  const titles: string[] = [];
  const of = new Map<string, number>();
  for (const s of deck.slides) {
    if (s.section !== undefined && !s.hidden) titles.push(s.section);
    if (titles.length) of.set(s.id, titles.length - 1);
  }
  return { titles, of };
}
