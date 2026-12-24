/** Built-in document commands. Each one is also documented for scripts in `docs/commands.md`. */
import { current, type Draft } from 'immer';
import { z } from 'zod';
import { CommandError, CommandRegistry, defineCommand } from './commands.ts';
import {
  IdSchema,
  SlideObjectSchema,
  SlideSizeSchema,
  newId,
  type Deck,
  type Slide,
  type SlideObject,
} from './schema.ts';
import { UNITS } from './units.ts';

type DeckDraft = Draft<Deck>;

function findSlide(deck: DeckDraft, id: string): Draft<Slide> {
  const slide = deck.slides.find((s) => s.id === id);
  if (!slide) throw new CommandError(`no slide "${id}"`);
  return slide;
}

function allIds(deck: DeckDraft): Set<string> {
  const ids = new Set<string>();
  for (const s of deck.slides) {
    ids.add(s.id);
    for (const o of s.objects) ids.add(o.id);
  }
  return ids;
}

/** A fresh id with this prefix, unused anywhere in the deck. */
function freshId(deck: DeckDraft, prefix: string, taken = allIds(deck)): string {
  for (;;) {
    const id = newId(prefix);
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

function requireUnused(deck: DeckDraft, id: string): void {
  if (allIds(deck).has(id)) throw new CommandError(`id "${id}" is already used in this deck`);
}

// --- deck --------------------------------------------------------------------------------------

export const deckSetTitle = defineCommand({
  id: 'deck.setTitle',
  title: 'Rename deck',
  description: 'Set the deck title.',
  args: z.object({ title: z.string() }),
  run(deck, { title }) {
    deck.title = title;
  },
});

export const deckSetUnits = defineCommand({
  id: 'deck.setUnits',
  title: 'Change units',
  description: 'Set the unit the UI shows lengths in. Stored geometry is always points.',
  args: z.object({ units: z.enum(UNITS) }),
  run(deck, { units }) {
    deck.units = units;
  },
});

export const deckSetSlideSize = defineCommand({
  id: 'deck.setSlideSize',
  title: 'Change slide size',
  description: 'Set the slide size in points. Objects keep their positions.',
  args: SlideSizeSchema,
  run(deck, { width, height }) {
    deck.slideSize = { width, height };
  },
});

// --- slides ------------------------------------------------------------------------------------

export const slideAdd = defineCommand({
  id: 'slide.add',
  title: 'New slide',
  description:
    'Add an empty slide after slide `after` (default: at the end). Returns `{ id }`. Pass `id` to choose the new slide id.',
  args: z.object({ after: IdSchema.optional(), id: IdSchema.optional() }),
  run(deck, { after, id }) {
    if (id !== undefined) requireUnused(deck, id);
    const slideId = id ?? freshId(deck, 'slide');
    const index = after === undefined ? deck.slides.length : deck.slides.indexOf(findSlide(deck, after)) + 1;
    deck.slides.splice(index, 0, { id: slideId, objects: [] });
    return { id: slideId };
  },
});

export const slideDuplicate = defineCommand({
  id: 'slide.duplicate',
  title: 'Duplicate slide',
  description: 'Copy a slide (objects get new ids) and insert it right after. Returns `{ id }`.',
  args: z.object({ id: IdSchema, newId: IdSchema.optional() }),
  run(deck, { id, newId: wanted }) {
    const source = findSlide(deck, id);
    if (wanted !== undefined) requireUnused(deck, wanted);
    const taken = allIds(deck);
    const slideId = wanted ?? freshId(deck, 'slide', taken);
    const objects = source.objects.map((o) => ({ ...structuredClone(current(o)), id: freshId(deck, o.type, taken) }));
    const copy: Draft<Slide> = { id: slideId, objects };
    if (source.parent !== undefined) copy.parent = source.parent;
    deck.slides.splice(deck.slides.indexOf(source) + 1, 0, copy);
    return { id: slideId };
  },
});

export const slideDelete = defineCommand({
  id: 'slide.delete',
  title: 'Delete slide',
  description: 'Delete slides. Children of a deleted slide lose their parent link.',
  args: z.object({ ids: z.array(IdSchema).min(1) }),
  run(deck, { ids }) {
    for (const id of ids) findSlide(deck, id);
    const gone = new Set(ids);
    deck.slides = deck.slides.filter((s) => !gone.has(s.id));
    for (const s of deck.slides) if (s.parent !== undefined && gone.has(s.parent)) delete s.parent;
  },
});

export const slideMove = defineCommand({
  id: 'slide.move',
  title: 'Move slide',
  description:
    'Move slides (kept in their current relative order) so the first lands at position `index` (0-based) of the resulting order.',
  args: z.object({ ids: z.array(IdSchema).min(1), index: z.number().int().nonnegative() }),
  run(deck, { ids, index }) {
    const moving = new Set(ids);
    for (const id of ids) findSlide(deck, id);
    const picked = deck.slides.filter((s) => moving.has(s.id));
    const rest = deck.slides.filter((s) => !moving.has(s.id));
    const at = Math.min(index, rest.length);
    const order = [...rest.slice(0, at), ...picked, ...rest.slice(at)];
    if (order.every((s, i) => s.id === deck.slides[i]?.id)) return;
    deck.slides = order;
  },
});

// --- objects -----------------------------------------------------------------------------------

export const objectAdd = defineCommand({
  id: 'object.add',
  title: 'Insert object',
  description:
    'Add an object to a slide, on top unless `index` is given (0 = back). `object.id` may be omitted. Returns `{ id }`.',
  args: z.object({
    slide: IdSchema,
    object: z.record(z.string(), z.unknown()),
    index: z.number().int().nonnegative().optional(),
  }),
  run(deck, { slide: slideId, object, index }) {
    const slide = findSlide(deck, slideId);
    const id = typeof object['id'] === 'string' ? object['id'] : freshId(deck, String(object['type'] ?? 'object'));
    if (typeof object['id'] === 'string') requireUnused(deck, id);
    const parsed = SlideObjectSchema.safeParse({ ...object, id });
    if (!parsed.success) throw new CommandError(`object.add: invalid object\n${z.prettifyError(parsed.error)}`);
    slide.objects.splice(index ?? slide.objects.length, 0, parsed.data);
    return { id };
  },
});

export const objectDelete = defineCommand({
  id: 'object.delete',
  title: 'Delete',
  description: 'Delete objects from a slide.',
  args: z.object({ slide: IdSchema, ids: z.array(IdSchema).min(1) }),
  run(deck, { slide: slideId, ids }) {
    const slide = findSlide(deck, slideId);
    const gone = new Set(ids);
    for (const id of ids) {
      if (!slide.objects.some((o) => o.id === id)) throw new CommandError(`no object "${id}" on slide "${slideId}"`);
    }
    slide.objects = slide.objects.filter((o) => !gone.has(o.id));
  },
});

export const objectUpdate = defineCommand({
  id: 'object.update',
  title: 'Edit object',
  description:
    'Set properties of one object (any field except `id` and `type`). The result is validated; `null`-able fields accept null.',
  args: z.object({ slide: IdSchema, id: IdSchema, props: z.record(z.string(), z.unknown()) }),
  run(deck, { slide: slideId, id, props }) {
    const slide = findSlide(deck, slideId);
    const index = slide.objects.findIndex((o) => o.id === id);
    const current = slide.objects[index];
    if (!current) throw new CommandError(`no object "${id}" on slide "${slideId}"`);
    if ('id' in props || 'type' in props) throw new CommandError('object.update cannot change `id` or `type`');
    const parsed = SlideObjectSchema.safeParse({ ...current, ...props });
    if (!parsed.success) throw new CommandError(`object.update: invalid result\n${z.prettifyError(parsed.error)}`);
    const next: SlideObject = parsed.data;
    for (const [key, value] of Object.entries(next)) {
      const k = key as keyof typeof current;
      if (JSON.stringify(current[k]) !== JSON.stringify(value)) (current as Record<string, unknown>)[key] = value;
    }
  },
});

export const BUILTIN_COMMANDS = [
  deckSetTitle,
  deckSetUnits,
  deckSetSlideSize,
  slideAdd,
  slideDuplicate,
  slideDelete,
  slideMove,
  objectAdd,
  objectDelete,
  objectUpdate,
] as const;

/** A registry holding every built-in command. */
export function createRegistry(): CommandRegistry {
  const registry = new CommandRegistry();
  for (const command of BUILTIN_COMMANDS) registry.register<unknown, unknown>(command);
  return registry;
}
