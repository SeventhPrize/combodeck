/** Built-in document commands. Each one is also documented for scripts in `docs/commands.md`. */
import { current, type Draft } from 'immer';
import { z } from 'zod';
import { CommandError, CommandRegistry, defineCommand } from './commands.ts';
import { boxCenter, type Box } from './geometry.ts';
import { clearParagraphAlign, setList, stripMarks } from './richtext.ts';
import {
  IdSchema,
  MacrosSchema,
  SlideObjectSchema,
  TEXT_ALIGNS,
  type ImageObject,
  SlideSizeSchema,
  newId,
  walkObjects,
  type Deck,
  type Slide,
  type SlideObject,
} from './schema.ts';
import {
  boundsToBox,
  mapObject,
  objectBounds,
  objectFrame,
  rotateObject,
  setObjectFrame,
  translateObject,
  unionBounds,
} from './transform.ts';
import { canHoldText, emptyShapeText, expandShorthand, textFields, type TextHost } from './textHost.ts';
import { inheritableIds, inheritedObjects, parentProblem } from './inherit.ts';
import { ColorSchema } from './theme.ts';
import { UNITS } from './units.ts';

type DeckDraft = Draft<Deck>;

const IdsSchema = z.array(IdSchema).min(1);

function findSlide(deck: DeckDraft, id: string): Draft<Slide> {
  const slide = deck.slides.find((s) => s.id === id);
  if (!slide) throw new CommandError(`no slide "${id}"`);
  return slide;
}

function allIds(deck: DeckDraft): Set<string> {
  const ids = new Set<string>();
  for (const s of deck.slides) {
    ids.add(s.id);
    for (const o of walkObjects(s.objects as SlideObject[])) ids.add(o.id);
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

/** A copy of `o` (and its group children) with new ids. */
function withFreshIds(deck: DeckDraft, o: SlideObject, taken: Set<string>): SlideObject {
  const id = freshId(deck, o.type, taken);
  if (o.type === 'group') return { ...o, id, children: o.children.map((c) => withFreshIds(deck, c, taken)) };
  return { ...o, id };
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

export const deckSetMacros = defineCommand({
  id: 'deck.setMacros',
  title: 'Edit macros',
  description: 'Replace the deck\'s TeX macros (used by every equation), e.g. `{ "R": "\\\\mathbb{R}" }`.',
  args: z.object({ macros: MacrosSchema }),
  run(deck, { macros }) {
    deck.macros = macros;
  },
});

export const deckSetTheme = defineCommand({
  id: 'deck.setTheme',
  title: 'Change theme',
  description:
    'Use a theme file (`path`: relative to the deck folder with forward slashes, or absolute; usually shared by a project, e.g. `../theme.json`), or `null` for the built-in theme. See decision 0011.',
  args: z.object({ path: z.string().min(1).nullable() }),
  run(deck, { path }) {
    if (path === null) delete deck.theme;
    else deck.theme = path;
  },
});

// --- slides ------------------------------------------------------------------------------------

export const slideAdd = defineCommand({
  id: 'slide.add',
  title: 'New slide',
  description:
    'Add an empty slide after slide `after` (default: right after `parent` if given, else at the end). Returns `{ id }`. Pass `id` to choose the new slide id, `parent` to make it inherit that slide\'s objects (a build step, or a slide on a master), `hidden: true` for a master that is not presented.',
  args: z.object({ after: IdSchema.optional(), id: IdSchema.optional(), parent: IdSchema.optional(), hidden: z.boolean().optional() }),
  run(deck, { after, id, parent, hidden }) {
    if (id !== undefined) requireUnused(deck, id);
    if (parent !== undefined) findSlide(deck, parent);
    const slideId = id ?? freshId(deck, 'slide');
    const anchor = after ?? parent;
    const index = anchor === undefined ? deck.slides.length : deck.slides.indexOf(findSlide(deck, anchor)) + 1;
    const slide: Draft<Slide> = { id: slideId, objects: [] };
    if (parent !== undefined) slide.parent = parent;
    if (hidden) slide.hidden = true;
    deck.slides.splice(index, 0, slide);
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
    const objects = source.objects.map((o) => withFreshIds(deck, structuredClone(current(o)) as SlideObject, taken));
    const copy: Draft<Slide> = { id: slideId, objects };
    if (source.parent !== undefined) copy.parent = source.parent;
    if (source.hidden) copy.hidden = true;
    if (source.hide?.length) copy.hide = [...source.hide];
    deck.slides.splice(deck.slides.indexOf(source) + 1, 0, copy);
    return { id: slideId };
  },
});

export const slideDelete = defineCommand({
  id: 'slide.delete',
  title: 'Delete slide',
  description:
    'Delete slides. A child of a deleted slide keeps its look: it gets copies (new ids) of the objects it showed from the deleted slide, and inherits from the deleted slide\'s parent instead.',
  args: z.object({ ids: z.array(IdSchema).min(1) }),
  run(deck, { ids }) {
    for (const id of ids) findSlide(deck, id);
    const taken = allIds(deck);
    for (const id of ids) {
      const gone = findSlide(deck, id);
      for (const child of deck.slides.filter((s) => s.parent === id)) {
        const hidden = new Set(child.hide ?? []);
        const kept = (current(gone).objects as SlideObject[]).filter((o) => !hidden.has(o.id));
        child.objects.unshift(...kept.map((o) => withFreshIds(deck, structuredClone(o), taken)));
        const hide = [...new Set([...(child.hide ?? []), ...(gone.hide ?? [])])];
        if (hide.length) child.hide = hide;
        if (gone.parent !== undefined) child.parent = gone.parent;
        else {
          delete child.parent;
          delete child.hide;
        }
      }
      deck.slides.splice(deck.slides.indexOf(gone), 1);
    }
  },
});

export const slideSetParent = defineCommand({
  id: 'slide.setParent',
  title: 'Change parent slide',
  description:
    'Make slide `id` inherit from slide `parent` (its objects show underneath, locked), or `null` to stop inheriting. With `flatten: true` (only with `null`), the slide keeps its look: the objects it showed are copied in (new ids).',
  args: z.object({ id: IdSchema, parent: IdSchema.nullable(), flatten: z.boolean().default(false) }),
  run(deck, { id, parent, flatten }) {
    const slide = findSlide(deck, id);
    if (parent === null) {
      if (slide.parent === undefined) return;
      if (flatten) {
        const taken = allIds(deck);
        const shown = inheritedObjects(current(deck) as Deck, current(slide) as Slide);
        slide.objects.unshift(...shown.map((o) => withFreshIds(deck, structuredClone(o), taken)));
      }
      delete slide.parent;
      delete slide.hide;
      return;
    }
    const problem = parentProblem(current(deck) as Deck, id, parent);
    if (problem) throw new CommandError(problem);
    if (slide.parent === parent) return;
    slide.parent = parent;
    delete slide.hide;
  },
});

export const slideSetHidden = defineCommand({
  id: 'slide.setHidden',
  title: 'Hide slide',
  description: 'Hidden slides are not presented or exported (masters that other slides inherit from).',
  args: z.object({ ids: IdsSchema, hidden: z.boolean() }),
  run(deck, { ids, hidden }) {
    for (const id of ids) {
      const slide = findSlide(deck, id);
      if (hidden) slide.hidden = true;
      else delete slide.hidden;
    }
  },
});

export const slideHideInherited = defineCommand({
  id: 'slide.hideInherited',
  title: 'Hide inherited object',
  description:
    'Hide (`hidden: true`) or show again inherited objects on slide `slide` (and so on its children). `ids` are objects the slide inherits from its parent chain.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, hidden: z.boolean() }),
  run(deck, { slide: slideId, ids, hidden }) {
    const slide = findSlide(deck, slideId);
    const allowed = new Set(inheritableIds(current(deck) as Deck, current(slide) as Slide));
    for (const id of ids) if (!allowed.has(id)) throw new CommandError(`slide "${slideId}" does not inherit an object "${id}"`);
    const set = new Set(slide.hide ?? []);
    for (const id of ids) {
      if (hidden) set.add(id);
      else set.delete(id);
    }
    if (set.size) slide.hide = [...set];
    else delete slide.hide;
  },
});

export const slideFillPlaceholder = defineCommand({
  id: 'slide.fillPlaceholder',
  title: 'Fill placeholder',
  description:
    'Give slide `slide` its own copy of the inherited placeholder text box `id` (same place and style, empty, new id) and hide the inherited one. Pass `content` (a string or rich text) to fill it. Returns `{ id }`.',
  args: z.object({ slide: IdSchema, id: IdSchema, content: z.unknown().optional() }),
  run(deck, { slide: slideId, id, content }) {
    const slide = findSlide(deck, slideId);
    const source = inheritedObjects(current(deck) as Deck, current(slide) as Slide).find((o) => o.id === id);
    if (!source || source.type !== 'text' || source.placeholder === undefined) {
      throw new CommandError(`slide "${slideId}" shows no placeholder "${id}"`);
    }
    const { placeholder: _prompt, ...rest } = structuredClone(source);
    const raw = expandShorthand({ ...rest, id: freshId(deck, 'text'), content: content ?? { type: 'doc', content: [{ type: 'paragraph' }] } });
    const parsed = SlideObjectSchema.safeParse(raw);
    if (!parsed.success) throw new CommandError(`content: ${z.prettifyError(parsed.error)}`);
    slide.objects.push(parsed.data);
    slide.hide = [...new Set([...(slide.hide ?? []), id])];
    return { id: parsed.data.id };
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

/** Top-level objects of a slide by id, in the order given; throws for unknown ids. */
function topLevel(slide: Draft<Slide>, ids: readonly string[]): number[] {
  return ids.map((id) => {
    const i = slide.objects.findIndex((o) => o.id === id);
    if (i < 0) throw new CommandError(`no top-level object "${id}" on slide "${slide.id}"`);
    return i;
  });
}

/** Find an object anywhere on the slide (inside groups too) and a setter to replace it. */
function locate(slide: Draft<Slide>, id: string): { object: SlideObject; replace(next: SlideObject): void } {
  const search = (list: Draft<SlideObject>[]): { object: SlideObject; replace(next: SlideObject): void } | undefined => {
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      if (o.id === id) return { object: current(o) as SlideObject, replace: (next) => void (list[i] = next) };
      if (o.type === 'group') {
        const found = search(o.children);
        if (found) return found;
      }
    }
    return undefined;
  };
  const found = search(slide.objects);
  if (!found) throw new CommandError(`no object "${id}" on slide "${slide.id}"`);
  return found;
}

/** Replace top-level object `i` by `f(object)`. */
function updateAt(slide: Draft<Slide>, i: number, f: (o: SlideObject) => SlideObject): void {
  slide.objects[i] = f(current(slide.objects[i]!) as SlideObject);
}

const PointSchema = z.object({ x: z.number(), y: z.number() });
const BoxArgSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
});

export const objectAdd = defineCommand({
  id: 'object.add',
  title: 'Insert object',
  description:
    'Add an object to a slide, on top unless `index` is given (0 = back). `object` is a slide object as in slide.schema.json; its `id` may be omitted (group children too). Text may be given as a string — a text object\'s `content`, or a rectangle\'s or oval\'s `text` — with one paragraph per line, `$…$` inline math and a line `$$…$$` display math. Returns `{ id }`.',
  args: z.object({
    slide: IdSchema,
    object: z.record(z.string(), z.unknown()),
    index: z.number().int().nonnegative().optional(),
  }),
  run(deck, { slide: slideId, object, index }) {
    const slide = findSlide(deck, slideId);
    const taken = allIds(deck);
    const fill = (raw: Record<string, unknown>): Record<string, unknown> => {
      const id = typeof raw['id'] === 'string' ? raw['id'] : freshId(deck, String(raw['type'] ?? 'object'), taken);
      if (typeof raw['id'] === 'string') {
        if (taken.has(id)) throw new CommandError(`id "${id}" is already used in this deck`);
        taken.add(id);
      }
      const children = Array.isArray(raw['children'])
        ? { children: (raw['children'] as unknown[]).map((c) => fill(c as Record<string, unknown>)) }
        : {};
      return { ...raw, id, ...children };
    };
    // Convenience for scripts: text as plain text with `$math$` (see expandShorthand).
    const parsed = SlideObjectSchema.safeParse(fill(expandShorthand(object)));
    if (!parsed.success) throw new CommandError(`object.add: invalid object\n${z.prettifyError(parsed.error)}`);
    slide.objects.splice(index ?? slide.objects.length, 0, parsed.data);
    return { id: parsed.data.id };
  },
});

export const objectDelete = defineCommand({
  id: 'object.delete',
  title: 'Delete',
  description: 'Delete top-level objects from a slide.',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide: slideId, ids }) {
    const slide = findSlide(deck, slideId);
    topLevel(slide, ids);
    const gone = new Set(ids);
    slide.objects = slide.objects.filter((o) => !gone.has(o.id));
  },
});

export const objectUpdate = defineCommand({
  id: 'object.update',
  title: 'Edit object',
  description:
    'Set properties (any field except `id` and `type`) on one object (`id`) or several (`ids`), also inside groups. Each result is validated.',
  args: z
    .object({ slide: IdSchema, id: IdSchema.optional(), ids: IdsSchema.optional(), props: z.record(z.string(), z.unknown()) })
    .refine((a) => (a.id === undefined) !== (a.ids === undefined), 'give exactly one of `id` and `ids`'),
  run(deck, { slide: slideId, id, ids, props }) {
    const slide = findSlide(deck, slideId);
    if ('id' in props || 'type' in props) throw new CommandError('object.update cannot change `id` or `type`');
    for (const target of ids ?? [id!]) {
      const { object, replace } = locate(slide, target);
      const parsed = SlideObjectSchema.safeParse({ ...object, ...props });
      if (!parsed.success) {
        throw new CommandError(`object.update: invalid result for "${target}"\n${z.prettifyError(parsed.error)}`);
      }
      if (JSON.stringify(parsed.data) !== JSON.stringify(object)) replace(parsed.data);
    }
  },
});

export const objectMove = defineCommand({
  id: 'object.move',
  title: 'Move',
  description: 'Move objects by (dx, dy) points.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, dx: z.number(), dy: z.number() }),
  run(deck, { slide: slideId, ids, dx, dy }) {
    const slide = findSlide(deck, slideId);
    if (!dx && !dy) return;
    for (const i of topLevel(slide, ids)) updateAt(slide, i, (o) => translateObject(o, dx, dy));
  },
});

export const objectSetFrame = defineCommand({
  id: 'object.setFrame',
  title: 'Transform',
  description:
    'Set an object\'s frame in points: `x`, `y` (top-left before rotation), `width`, `height`, `rotation` (degrees clockwise about the center). Omitted fields keep their value. Lines and groups scale and rotate to fit.',
  args: z.object({
    slide: IdSchema,
    id: IdSchema,
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().nonnegative().optional(),
    height: z.number().nonnegative().optional(),
    rotation: z.number().optional(),
  }),
  run(deck, { slide: slideId, id, ...frame }) {
    const slide = findSlide(deck, slideId);
    const [i] = topLevel(slide, [id]);
    updateAt(slide, i!, (o) => {
      const now = objectFrame(o);
      const next: Box = {
        x: frame.x ?? now.x,
        y: frame.y ?? now.y,
        width: frame.width ?? now.width,
        height: frame.height ?? now.height,
        rotation: frame.rotation ?? now.rotation ?? 0,
      };
      // Lines and groups have no stored rotation (their frame's is 0), so `rotation` rotates them by
      // that much.
      return setObjectFrame(o, next);
    });
  },
});

export const objectScale = defineCommand({
  id: 'object.scale',
  title: 'Resize',
  description:
    'Resize objects together: map the axis-aligned box `from` onto `to` (both in points), as when dragging a handle of a multi-selection.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, from: BoxArgSchema, to: BoxArgSchema }),
  run(deck, { slide: slideId, ids, from, to }) {
    const slide = findSlide(deck, slideId);
    for (const i of topLevel(slide, ids)) updateAt(slide, i, (o) => mapObject(o, from, to));
  },
});

export const objectRotate = defineCommand({
  id: 'object.rotate',
  title: 'Rotate',
  description:
    'Rotate objects by `angle` degrees clockwise about `about` (a point), or about the center of their combined bounds when omitted.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, angle: z.number(), about: PointSchema.optional() }),
  run(deck, { slide: slideId, ids, angle, about }) {
    const slide = findSlide(deck, slideId);
    const indices = topLevel(slide, ids);
    const objects = indices.map((i) => current(slide.objects[i]!) as SlideObject);
    const c = about ?? boxCenter(boundsToBox(unionBounds(objects.map(objectBounds))));
    for (const i of indices) updateAt(slide, i, (o) => rotateObject(o, c, angle));
  },
});

export const objectOrder = defineCommand({
  id: 'object.order',
  title: 'Arrange',
  description:
    'Change z-order: `front` (top), `forward` (one step up), `backward` (one step down) or `back` (bottom). Objects keep their relative order.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, to: z.enum(['front', 'forward', 'backward', 'back']) }),
  run(deck, { slide: slideId, ids, to }) {
    const slide = findSlide(deck, slideId);
    topLevel(slide, ids);
    const moving = new Set(ids);
    const list = [...slide.objects];
    let order: typeof list;
    if (to === 'front' || to === 'back') {
      const picked = list.filter((o) => moving.has(o.id));
      const rest = list.filter((o) => !moving.has(o.id));
      order = to === 'front' ? [...rest, ...picked] : [...picked, ...rest];
    } else {
      order = list;
      const step = to === 'forward' ? 1 : -1;
      const indices = list.map((o, i) => (moving.has(o.id) ? i : -1)).filter((i) => i >= 0);
      if (step > 0) indices.reverse();
      for (const i of indices) {
        const j = i + step;
        if (j < 0 || j >= order.length || moving.has(order[j]!.id)) continue;
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
    }
    if (order.every((o, i) => o.id === slide.objects[i]?.id)) return;
    slide.objects = order;
  },
});

export const objectGroup = defineCommand({
  id: 'object.group',
  title: 'Group',
  description: 'Group top-level objects (at least two). The group takes the place of the topmost one. Returns `{ id }`.',
  args: z.object({ slide: IdSchema, ids: z.array(IdSchema).min(2), id: IdSchema.optional(), name: z.string().optional() }),
  run(deck, { slide: slideId, ids, id, name }) {
    const slide = findSlide(deck, slideId);
    const indices = topLevel(slide, ids).sort((a, b) => a - b);
    if (id !== undefined) requireUnused(deck, id);
    const groupId = id ?? freshId(deck, 'group');
    const children = indices.map((i) => current(slide.objects[i]!) as SlideObject);
    const at = indices.at(-1)! - (indices.length - 1);
    const moving = new Set(ids);
    const rest = slide.objects.filter((o) => !moving.has(o.id));
    const group: SlideObject = { type: 'group', id: groupId, opacity: 1, children, ...(name !== undefined ? { name } : {}) };
    rest.splice(at, 0, group);
    slide.objects = rest;
    return { id: groupId };
  },
});

export const objectUngroup = defineCommand({
  id: 'object.ungroup',
  title: 'Ungroup',
  description: 'Replace groups by their children, in place. Returns `{ ids }`: the freed children.',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide: slideId, ids }) {
    const slide = findSlide(deck, slideId);
    topLevel(slide, ids);
    const ungroup = new Set(ids);
    const freed: string[] = [];
    const next: SlideObject[] = [];
    for (const o of slide.objects) {
      const plain = current(o) as SlideObject;
      if (ungroup.has(o.id) && plain.type === 'group') {
        // A group's opacity carries over to its children.
        for (const c of plain.children) {
          next.push(plain.opacity === 1 ? c : { ...c, opacity: c.opacity * plain.opacity });
          freed.push(c.id);
        }
      } else next.push(plain);
    }
    if (freed.length) slide.objects = next;
    return { ids: freed };
  },
});

const ALIGN_EDGES = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;

export const objectAlign = defineCommand({
  id: 'object.align',
  title: 'Align',
  description:
    'Align objects\' bounds: `left`, `center`, `right`, `top`, `middle` or `bottom`, relative to the selection\'s combined bounds or to the slide.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    edge: z.enum(ALIGN_EDGES),
    relativeTo: z.enum(['selection', 'slide']).default('selection'),
  }),
  run(deck, { slide: slideId, ids, edge, relativeTo }) {
    const slide = findSlide(deck, slideId);
    const indices = topLevel(slide, ids);
    const bounds = indices.map((i) => objectBounds(current(slide.objects[i]!) as SlideObject));
    const target =
      relativeTo === 'slide'
        ? { minX: 0, minY: 0, maxX: deck.slideSize.width, maxY: deck.slideSize.height }
        : unionBounds(bounds);
    indices.forEach((i, k) => {
      const b = bounds[k]!;
      let dx = 0;
      let dy = 0;
      if (edge === 'left') dx = target.minX - b.minX;
      if (edge === 'right') dx = target.maxX - b.maxX;
      if (edge === 'center') dx = (target.minX + target.maxX) / 2 - (b.minX + b.maxX) / 2;
      if (edge === 'top') dy = target.minY - b.minY;
      if (edge === 'bottom') dy = target.maxY - b.maxY;
      if (edge === 'middle') dy = (target.minY + target.maxY) / 2 - (b.minY + b.maxY) / 2;
      if (dx || dy) updateAt(slide, i, (o) => translateObject(o, dx, dy));
    });
  },
});

export const objectDistribute = defineCommand({
  id: 'object.distribute',
  title: 'Distribute',
  description:
    'Space objects evenly (equal gaps) along `horizontal` or `vertical`, between the outermost objects or across the slide.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    axis: z.enum(['horizontal', 'vertical']),
    relativeTo: z.enum(['selection', 'slide']).default('selection'),
  }),
  run(deck, { slide: slideId, ids, axis, relativeTo }) {
    const slide = findSlide(deck, slideId);
    const items = topLevel(slide, ids).map((i) => ({ i, b: objectBounds(current(slide.objects[i]!) as SlideObject) }));
    const h = axis === 'horizontal';
    const lo = (b: (typeof items)[number]['b']) => (h ? b.minX : b.minY);
    const size = (b: (typeof items)[number]['b']) => (h ? b.maxX - b.minX : b.maxY - b.minY);
    items.sort((a, b) => lo(a.b) - lo(b.b));
    if (relativeTo === 'selection' && items.length < 3) return;
    const start = relativeTo === 'slide' ? 0 : lo(items[0]!.b);
    const end =
      relativeTo === 'slide'
        ? h
          ? deck.slideSize.width
          : deck.slideSize.height
        : lo(items.at(-1)!.b) + size(items.at(-1)!.b);
    const total = items.reduce((t, x) => t + size(x.b), 0);
    const gap = (end - start - total) / (items.length - 1 || 1);
    let pos = items.length === 1 ? start + (end - start - total) / 2 : start;
    for (const { i, b } of items) {
      const d = pos - lo(b);
      if (d) updateAt(slide, i, (o) => translateObject(o, h ? d : 0, h ? 0 : d));
      pos += size(b) + gap;
    }
  },
});

// --- text --------------------------------------------------------------------------------------

/** Objects among the top-level ids that can hold text (others are skipped). */
function textHosts(slide: Draft<Slide>, ids: readonly string[]): number[] {
  return topLevel(slide, ids).filter((i) => canHoldText(slide.objects[i] as SlideObject));
}

export const textSetStyle = defineCommand({
  id: 'text.setStyle',
  title: 'Format text',
  description:
    'Set box-level text style on text boxes, rectangles and ovals (`fontFamily` — a family or a theme role `body`/`heading`/`mono` —, `fontSize` in pt, `color` — `#rrggbb` or a theme colour name —, `bold`, `italic`, `align`, `lineHeight`). The whole text takes it: matching run-level formatting is removed. A shape without text gets empty text with that style. Other objects are skipped.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    fontFamily: z.string().min(1).optional(),
    fontSize: z.number().positive().optional(),
    color: ColorSchema.optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    align: z.enum(TEXT_ALIGNS).optional(),
    lineHeight: z.number().positive().optional(),
  }),
  run(deck, { slide: slideId, ids, ...style }) {
    const slide = findSlide(deck, slideId);
    const set = Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined));
    const markTypes = [...('bold' in set ? ['bold'] : []), ...('italic' in set ? ['italic'] : [])];
    const attrs = ['fontFamily', 'fontSize', 'color'].filter((k) => k in set);
    for (const i of textHosts(slide, ids)) {
      updateAt(slide, i, (o) => {
        const t = o as TextHost;
        const fields = t.type === 'text' ? t : (t.text ?? emptyShapeText());
        let content = stripMarks(fields.content, markTypes, attrs);
        if ('align' in set) content = clearParagraphAlign(content);
        const style = { ...fields.style, ...set };
        return t.type === 'text' ? { ...t, style, content } : { ...t, text: { ...fields, style, content } };
      });
    }
  },
});

export const textSetList = defineCommand({
  id: 'text.setList',
  title: 'Bullets',
  description: 'Turn all paragraphs of text boxes and shape text into a bulleted (`bullet`) or numbered (`ordered`) list, or plain paragraphs (`none`).',
  args: z.object({ slide: IdSchema, ids: IdsSchema, list: z.enum(['bullet', 'ordered', 'none']) }),
  run(deck, { slide: slideId, ids, list }) {
    const slide = findSlide(deck, slideId);
    for (const i of textHosts(slide, ids)) {
      updateAt(slide, i, (o) => {
        const fields = textFields(o);
        if (!fields) return o;
        const content = setList(fields.content, list);
        return o.type === 'text' ? { ...o, content } : { ...(o as TextHost), text: { ...(o as Exclude<TextHost, { type: 'text' }>).text!, content } };
      });
    }
  },
});

// --- pictures ----------------------------------------------------------------------------------

/** Top-level or grouped pictures among `ids` (others are skipped). */
type Located<T> = { object: T; replace(next: SlideObject): void };
function pictures(slide: Draft<Slide>, ids: readonly string[]): Located<ImageObject>[] {
  return ids.map((id) => locate(slide, id)).filter((l): l is Located<ImageObject> => l.object.type === 'image');
}

export const imageFreeze = defineCommand({
  id: 'image.freeze',
  title: 'Freeze picture',
  description: 'Stop (`frozen: true`) or resume (`false`) following the source file of live pictures. A frozen picture shows its snapshot.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, frozen: z.boolean() }),
  run(deck, { slide: slideId, ids, frozen }) {
    for (const { object, replace } of pictures(findSlide(deck, slideId), ids)) {
      if (object.live && object.live.frozen !== frozen) replace({ ...object, live: { ...object.live, frozen } });
    }
  },
});

export const imageSetSource = defineCommand({
  id: 'image.setSource',
  title: 'Change picture source',
  description: 'Make a picture follow another file (`path`, relative to the deck folder or absolute). A static picture becomes live.',
  args: z.object({ slide: IdSchema, id: IdSchema, path: z.string().min(1) }),
  run(deck, { slide: slideId, id, path }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'image') throw new CommandError(`"${id}" is not a picture`);
    const { src: _src, ...rest } = object;
    replace({ ...rest, live: { path, frozen: object.live?.frozen ?? false } });
  },
});

export const imageMakeStatic = defineCommand({
  id: 'image.makeStatic',
  title: 'Convert to static picture',
  description: 'Turn a live picture into a static one showing `src` (a file in the bundle, e.g. its snapshot copied to `assets/`).',
  args: z.object({ slide: IdSchema, id: IdSchema, src: z.string().min(1) }),
  run(deck, { slide: slideId, id, src }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'image') throw new CommandError(`"${id}" is not a picture`);
    const { live: _live, ...rest } = object;
    replace({ ...rest, src });
  },
});

export const BUILTIN_COMMANDS = [
  deckSetTitle,
  deckSetUnits,
  deckSetSlideSize,
  deckSetMacros,
  deckSetTheme,
  slideAdd,
  slideDuplicate,
  slideDelete,
  slideMove,
  slideSetParent,
  slideSetHidden,
  slideHideInherited,
  slideFillPlaceholder,
  objectAdd,
  objectDelete,
  objectUpdate,
  objectMove,
  objectSetFrame,
  objectScale,
  objectRotate,
  objectOrder,
  objectGroup,
  objectUngroup,
  objectAlign,
  objectDistribute,
  textSetStyle,
  textSetList,
  imageFreeze,
  imageSetSource,
  imageMakeStatic,
] as const;

/** A registry holding every built-in command. */
export function createRegistry(): CommandRegistry {
  const registry = new CommandRegistry();
  for (const command of BUILTIN_COMMANDS) registry.register<unknown, unknown>(command);
  return registry;
}
