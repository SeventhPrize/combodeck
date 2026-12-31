/** Built-in document commands. Each one is also documented for scripts in `docs/commands.md`. */
import { current, type Draft } from 'immer';
import { z } from 'zod';
import { CommandError, CommandRegistry, defineCommand, type CommandEnv } from './commands.ts';
import { textReplace } from './find.ts';
import { boxCenter, type Box } from './geometry.ts';
import { clearParagraphAlign, isEmptyDoc, plainText, setList, stripMarks } from './richtext.ts';
import { markdownToDoc } from './markdown.ts';
import {
  VERTICAL_ALIGNS,
  FooterSchema,
  type Footer,
  IdSchema,
  MacrosSchema,
  SlideObjectSchema,
  COLUMN_ALIGNS,
  COLUMN_RULES,
  TABLE_VERTICALS,
  type TableVerticals,
  FillSchema,
  RichDocSchema,
  TableStyleSchema,
  TEXT_ALIGNS,
  type LatexObject,
  type CodeObject,
  BlockSchema,
  LatexFloatSchema,
  PathPointSchema,
  CropSchema,
  MediaSchema,
  GradientSchema,
  type PathObject,
  type Crop,
  type TableObject,
  type ImageObject,
  SlideSizeSchema,
  newId,
  walkObjects,
  type Deck,
  type Slide,
  type SlideObject,
  type ConnectorEnd,
  type SymbolDef,
  type SymbolInstance,
  type LayoutDef,
  type LiveValue,
  type Merge,
  type TextStyle,
} from './schema.ts';
import {
  boundsToBox,
  mapObject,
  objectBounds,
  objectFrame,
  rotateObject,
  flipObject,
  setObjectFrame,
  translateObject,
  unionBounds,
} from './transform.ts';
import { canHoldText, emptyShapeText, expandShorthand, expandUpdateShorthand, isShapeTextHost, textFields, type TextHost } from './textHost.ts';
import { isKnownCiteStyle } from './bib.ts';
import { inheritableIds, inheritedObjects, mergeRestyle, parentProblem, slideFamily } from './inherit.ts';
import { SLIDE_LAYOUTS, SLIDE_LAYOUT_NAMES, layoutObjects, type SlideLayout } from './layouts.ts';
import {
  deleteColumns,
  deleteRows,
  insertColumns,
  insertRows,
  mergeCells,
  refreshLiveTable,
  setCellContent,
  splitCell,
} from './table.ts';
import { ColorSchema, ThemeSchema, type ObjectStyle } from './theme.ts';
import { codeHeight } from './blocks.ts';
import { markdownToObjects } from './mdblocks.ts';
import { rerouteConnectors, toPathObject } from './paths.ts';
import { UNITS } from './units.ts';
import { applyNamedStyle, deviatesFrom, keepNamedStyles } from './styles.ts';
import { mergePlan, mergeRecords } from './merge.ts';
import { readValues, valueRefs } from './values.ts';
import { mediaKind } from './image.ts';
import { areaToPath, combineAreas, isFillShape, outlineStrokeArea, PATHFINDER_OPS, shapePolygons, svgPathToContours, type FillShape } from './pathfinder.ts';
import { recolorObject } from './colors.ts';
import { REVIEW_COMMANDS } from './review.ts';
import { detachedObjects, findSymbol, symbolFrame, symbolTextIds, symbolUse } from './symbols.ts';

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
  // A layout's objects too (decision 0045), so a slide made from it never clashes with them.
  for (const l of deck.layouts ?? []) for (const o of walkObjects(l.objects as SlideObject[])) ids.add(o.id);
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
  return copiesWithFreshIds(deck, [o], taken)[0]!;
}

/**
 * Copies of `objects` (and their group children) with new ids (with `keep`, their own ids where
 * those are not taken). A connector copied together with an object it is attached to attaches to
 * that object's copy.
 */
function copiesWithFreshIds(deck: DeckDraft, objects: readonly SlideObject[], taken: Set<string>, keep = false): SlideObject[] {
  const renamed = new Map<string, string>();
  const rekey = (o: SlideObject): SlideObject => {
    const id = keep && !taken.has(o.id) ? (taken.add(o.id), o.id) : freshId(deck, o.type, taken);
    renamed.set(o.id, id);
    return o.type === 'group' ? { ...o, id, children: o.children.map(rekey) } : { ...o, id };
  };
  const reattach = (o: SlideObject): SlideObject => {
    if (o.type === 'group') return { ...o, children: o.children.map(reattach) };
    if (o.type !== 'connector') return o;
    const end = (e: ConnectorEnd | undefined) => (e && renamed.has(e.object) ? { ...e, object: renamed.get(e.object)! } : e);
    const from = end(o.from);
    const to = end(o.to);
    return { ...o, ...(from ? { from } : {}), ...(to ? { to } : {}) };
  };
  return objects.map((o) => rekey(structuredClone(o))).map(reattach);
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

export const deckSetCiteStyle = defineCommand({
  id: 'deck.setCiteStyle',
  title: 'Change citation style',
  description:
    "Format this deck's citations and references in a built-in style (`apa`, `mla`, `chicago`, `ieee`, `acm`, `vancouver`, `harvard1`, `nature`, `numeric` or `author-year-footer`), overriding the project's cite_style. `null` goes back to the project's style.",
  args: z.object({ style: z.string().nullable() }),
  run(deck, { style }) {
    if (style === null) delete deck.citeStyle;
    else if (!isKnownCiteStyle(style)) throw new CommandError(`"${style}" is not a built-in citation style.`);
    else deck.citeStyle = style;
  },
});

export const deckSetFooter = defineCommand({
  id: 'deck.setFooter',
  title: 'Header and footer',
  description:
    "Set the deck's header and footer (decision 0035), drawn on every slide: `header` (top right), `text` (bottom left), `section` (the section name, bottom centre), `number` (`number` or `numberOfCount`, bottom right), `skipFirst` (not on the first slide shown), `countHidden` (hidden slides other than masters take numbers too). Text may hold `{title}`, `{section}`, `{slideNumber}` and `{slideCount}`. `null` removes the footer.",
  args: z.object({ footer: FooterSchema.nullable() }),
  run(deck, { footer }) {
    const clean = footer && Object.fromEntries(Object.entries(footer).filter(([, v]) => v !== undefined && v !== false));
    if (!clean || Object.keys(clean).length === 0) delete deck.footer;
    else deck.footer = clean as Footer;
  },
});

export const slideSetFooter = defineCommand({
  id: 'slide.setFooter',
  title: 'Show footer',
  description: "Show (`show: true`) or leave out (`false`) the deck's header and footer on slides `ids`.",
  args: z.object({ ids: IdsSchema, show: z.boolean() }),
  run(deck, { ids, show }) {
    for (const id of ids) {
      const slide = findSlide(deck, id);
      if (show) delete slide.footer;
      else slide.footer = false;
    }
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

export const deckSetValues = defineCommand({
  id: 'deck.setValues',
  title: 'Refresh values',
  description:
    "Read the live values that come from data file `source` (placeholders such as `{{results.json#/test/acc | .2%}}` in text; decision 0025) out of the file's `text`, into `deck.values`. JSON files use the JSON Pointer; in a CSV or TSV file `/0/acc` is row 0's `acc`, and `/adam/acc` the row whose first column is `adam`; a `.txt` file is one value. A value the file no longer has keeps its last reading and is listed in `missing`. Values of files no placeholder uses any more are dropped. The app and `combodeck refresh` run this when the files change. Returns `{ values, missing }`.",
  args: z.object({ source: z.string().min(1), text: z.string() }),
  run(deck, { source, text }) {
    const refs = valueRefs(deck);
    const pointers = [...new Set((refs.get(source) ?? []).map((r) => r.pointer))].sort();
    let read: ReturnType<typeof readValues>;
    try {
      read = readValues(text, source, pointers);
    } catch (e) {
      throw new CommandError(e instanceof Error ? e.message : String(e));
    }
    const old = deck.values?.[source];
    const next: Record<string, LiveValue> = {};
    for (const p of pointers) {
      if (Object.hasOwn(read.values, p)) next[p] = read.values[p]!;
      else if (old && Object.hasOwn(old, p)) next[p] = old[p]!;
    }
    // Write only what changed, so an unchanged file makes no undo step.
    if (pointers.length && JSON.stringify(old ?? null) !== JSON.stringify(next)) (deck.values ??= {})[source] = next;
    if (deck.values) {
      for (const s of Object.keys(deck.values)) if (!refs.has(s)) delete deck.values[s];
      if (Object.keys(deck.values).length === 0) delete deck.values;
    }
    return { values: next, missing: read.missing };
  },
});

export const deckSetTheme = defineCommand({
  id: 'deck.setTheme',
  title: 'Change theme',
  description:
    'Use a theme file (`path`: relative to the deck folder with forward slashes, or absolute; usually shared by a project, e.g. `../theme.json`), embed a theme in the deck (`theme`: the fields of a theme file), or set `path: null` for the built-in theme. See decisions 0011 and 0020.',
  args: z.union([z.object({ path: z.string().min(1).nullable() }), z.object({ theme: ThemeSchema })]),
  run(deck, args) {
    if ('theme' in args) deck.theme = args.theme;
    else if (args.path === null) delete deck.theme;
    else deck.theme = args.path;
  },
});

export const deckSetGuides = defineCommand({
  id: 'deck.setGuides',
  title: 'Guides',
  description:
    'Set the ruler guides: `x` (vertical guides, points from the left edge) and/or `y` (horizontal guides, points from the top). Guides are editing aids and never drawn in slides or exports. Empty lists remove them.',
  args: z.object({ x: z.array(z.number()).optional(), y: z.array(z.number()).optional() }),
  run(deck, { x, y }) {
    const next = { x: x ?? deck.guides?.x ?? [], y: y ?? deck.guides?.y ?? [] };
    if (next.x.length === 0 && next.y.length === 0) delete deck.guides;
    else deck.guides = next;
  },
});

export const deckSetGrid = defineCommand({
  id: 'deck.setGrid',
  title: 'Grid',
  description: 'Set the editing grid: `spacing` (points), `show` (draw it while editing) and `snap` (objects snap to it). Omitted fields keep their value.',
  args: z.object({ spacing: z.number().positive().optional(), show: z.boolean().optional(), snap: z.boolean().optional() }),
  run(deck, { spacing, show, snap }) {
    const g = deck.grid ?? { spacing: 36, show: false, snap: false };
    deck.grid = { spacing: spacing ?? g.spacing, show: show ?? g.show, snap: snap ?? g.snap };
  },
});

export const deckSetNudge = defineCommand({
  id: 'deck.setNudge',
  title: 'Nudge distance',
  description: 'Set how far the arrow keys move the selection, in points (Shift: ten times as far); `null` restores 1 pt.',
  args: z.object({ nudge: z.number().positive().nullable() }),
  run(deck, { nudge }) {
    if (nudge === null) delete deck.nudge;
    else deck.nudge = nudge;
  },
});

// --- slides ------------------------------------------------------------------------------------

/**
 * The id of a built-in layout's box: the slide id and the box's name ("slide-3-title",
 * "slide-3-text-2"), so a script that adds the slide can fill the box (decision 0053); a fresh id if
 * that one is taken.
 */
function layoutBoxId(deck: Draft<Deck>, slideId: string, name: string, taken: Set<string>): string {
  const want = `${slideId}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  if (!taken.has(want) && IdSchema.safeParse(want).success) {
    taken.add(want);
    return want;
  }
  return freshId(deck, 'text', taken);
}

export const slideAdd = defineCommand({
  id: 'slide.add',
  title: 'New slide',
  description:
    'Add an empty slide after slide `after` (default: right after `parent` if given, else at the end). Returns `{ id }`. Pass `id` to choose the new slide id, `parent` to make it inherit that slide\'s objects (a build step, or a slide on a master), `hidden: true` for a master that is not presented, `layout` for a layout: a built-in one (`title`, `titleBody`, `twoColumns`, `threeColumns`, `titleSidebar`: empty text boxes with prompts, sized for the slide, with ids made from the slide id and the box name, such as `<slide>-title`, `<slide>-text`, `<slide>-text-2` and `<slide>-sidebar`; `blank`, the default, has none) or one of the deck\'s own (`deck.json` › `layouts`, made with `layout.save`): a copy of its objects with new ids, on its master unless `parent` says otherwise.',
  args: z.object({ after: IdSchema.optional(), id: IdSchema.optional(), parent: IdSchema.optional(), hidden: z.boolean().optional(), layout: z.string().min(1).optional() }),
  run(deck, { after, id, parent, hidden, layout }) {
    if (id !== undefined) requireUnused(deck, id);
    if (parent !== undefined) findSlide(deck, parent);
    const slideId = id ?? freshId(deck, 'slide');
    const anchor = after ?? parent;
    const index = anchor === undefined ? deck.slides.length : deck.slides.indexOf(findSlide(deck, anchor)) + 1;
    const taken = allIds(deck);
    const builtIn = layout === undefined || (SLIDE_LAYOUTS as readonly string[]).includes(layout);
    const def = builtIn ? undefined : (current(findLayoutDraft(deck, layout!)) as LayoutDef);
    const objects = def
      ? copiesWithFreshIds(deck, def.objects, taken)
      : layoutObjects((layout ?? 'blank') as SlideLayout, deck.slideSize).map((o) => SlideObjectSchema.parse({ ...o, id: layoutBoxId(deck, slideId, String(o['name']), taken) }));
    const slide: Draft<Slide> = { id: slideId, objects };
    // A layout's master, while it is still in the deck, unless the caller names another.
    const master = parent ?? (def?.parent !== undefined && deck.slides.some((x) => x.id === def.parent) ? def.parent : undefined);
    if (master !== undefined) slide.parent = master;
    if (def && master !== undefined && master === def.parent) {
      if (def.hide?.length) slide.hide = [...def.hide];
      if (def.restyle) slide.restyle = structuredClone(def.restyle);
    }
    if (def?.footer === false) slide.footer = false;
    if (hidden) slide.hidden = true;
    deck.slides.splice(index, 0, slide);
    return { id: slideId };
  },
});

// --- layouts made from slides (decision 0045) ---------------------------------------------------

function findLayoutDraft(deck: DeckDraft, id: string): Draft<LayoutDef> {
  const def = deck.layouts?.find((l) => l.id === id);
  if (def) return def;
  const own = (deck.layouts ?? []).map((l) => `"${l.id}" (${l.name})`);
  const builtIn = SLIDE_LAYOUTS.map((l) => `"${l}"`).join(', ');
  throw new CommandError(`no layout "${id}": the built-in ones are ${builtIn}${own.length ? `; the deck has ${own.join(', ')}` : '; the deck has none of its own'}`);
}

/** A layout id from its name (`Theorem slide` → `layout-theorem-slide`), unused among the deck's layouts. */
function layoutId(deck: DeckDraft, name: string): string {
  const base = `layout-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'slide'}`;
  const taken = new Set((deck.layouts ?? []).map((l) => l.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** The longest prompt kept from a text box's text. */
const PROMPT_MAX = 120;

/**
 * Text boxes as prompts (decision 0045): each text box that has text becomes empty, with that text
 * (on one line) as its greyed prompt. Other objects, and text in shapes, stay as they are.
 */
function asPrompts(objects: readonly SlideObject[]): SlideObject[] {
  return objects.map((o): SlideObject => {
    if (o.type === 'group') return { ...o, children: asPrompts(o.children) };
    if (o.type !== 'text') return o;
    const text = plainText(o.content).replace(/\s+/g, ' ').trim();
    if (!text) return o;
    const placeholder = text.length > PROMPT_MAX ? `${text.slice(0, PROMPT_MAX - 1).trimEnd()}…` : text;
    return { ...o, content: { type: 'doc', content: [{ type: 'paragraph' }] }, placeholder };
  });
}

export const layoutSave = defineCommand({
  id: 'layout.save',
  title: 'Save slide as layout',
  description:
    'Save slide `slide` as a layout of this deck (decision 0045), shown in New Slide ▾ as `name`: a copy of its objects (new ids), and of its master, hidden and restyled objects and footer setting. `slide.add` with `layout` stamps a copy onto a new slide; later changes to either do not reach the other. `prompts: true` turns text boxes into empty boxes that show their text as a greyed prompt. With `layout`, that layout is replaced (it keeps its id, and its name unless `name` is given). Returns `{ id }`.',
  args: z.object({ slide: IdSchema, name: z.string().min(1).optional(), prompts: z.boolean().default(false), layout: IdSchema.optional() }),
  run(deck, { slide: slideId, name, prompts, layout }) {
    const source = current(findSlide(deck, slideId)) as Slide;
    const existing = layout !== undefined ? findLayoutDraft(deck, layout) : undefined;
    if (!existing && name === undefined) throw new CommandError('a new layout needs a `name`');
    const copies = copiesWithFreshIds(deck, source.objects, allIds(deck));
    const def: LayoutDef = { id: existing?.id ?? layoutId(deck, name!), name: name ?? existing!.name, objects: prompts ? asPrompts(copies) : copies };
    if (source.parent !== undefined) def.parent = source.parent;
    if (source.hide?.length) def.hide = [...source.hide];
    if (source.restyle) def.restyle = structuredClone(source.restyle);
    if (source.footer === false) def.footer = false;
    const layouts = (deck.layouts ??= []);
    if (existing) layouts[layouts.indexOf(existing)] = def;
    else layouts.push(def);
    return { id: def.id };
  },
});

export const layoutRename = defineCommand({
  id: 'layout.rename',
  title: 'Rename layout',
  description: 'Rename one of the deck\'s own layouts (its id stays).',
  args: z.object({ layout: IdSchema, name: z.string().min(1) }),
  run(deck, { layout, name }) {
    findLayoutDraft(deck, layout).name = name;
  },
});

export const layoutDelete = defineCommand({
  id: 'layout.delete',
  title: 'Delete layout',
  description: 'Delete one of the deck\'s own layouts. Slides made from it stay as they are.',
  args: z.object({ layout: IdSchema }),
  run(deck, { layout }) {
    const def = findLayoutDraft(deck, layout);
    deck.layouts!.splice(deck.layouts!.indexOf(def), 1);
    if (!deck.layouts!.length) delete deck.layouts;
  },
});

/** A layout's name for a label: a built-in one's, or the deck's own. */
export function layoutName(deck: Pick<Deck, 'layouts'>, layout: string): string | undefined {
  return (SLIDE_LAYOUTS as readonly string[]).includes(layout) ? SLIDE_LAYOUT_NAMES[layout as SlideLayout] : deck.layouts?.find((l) => l.id === layout)?.name;
}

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
    const objects = copiesWithFreshIds(deck, source.objects.map((o) => current(o) as SlideObject), taken);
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
      // Slides and layouts (decision 0045) on the deleted slide.
      const onIt: { objects: SlideObject[]; hide?: string[] | undefined; parent?: string | undefined; restyle?: unknown }[] = [
        ...deck.slides.filter((s) => s.parent === id),
        ...(deck.layouts ?? []).filter((l) => l.parent === id),
      ];
      for (const child of onIt) {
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
      delete slide.restyle;
      return;
    }
    const problem = parentProblem(current(deck) as Deck, id, parent);
    if (problem) throw new CommandError(problem);
    if (slide.parent === parent) return;
    slide.parent = parent;
    delete slide.hide;
    delete slide.restyle;
  },
});

/** Re-parent `slide` the way `slide.setParent` does: a new parent's objects may differ, so hide lists and restyles go. */
function reparent(slide: Slide, parent: string | undefined): void {
  if (slide.parent === parent) return;
  if (parent === undefined) delete slide.parent;
  else slide.parent = parent;
  delete slide.hide;
  delete slide.restyle;
}

export const slidePromote = defineCommand({
  id: 'slide.promote',
  title: 'Promote slide',
  description:
    'Move slide `id` one level up among build steps: it becomes a sibling of its parent (inheriting from the parent\'s parent, or from nothing) and moves, with its own children, to just after the parent\'s family. A slide whose parent is a master (hidden) is already at the top level, and is left alone.',
  args: z.object({ id: IdSchema }),
  run(deck, { id }) {
    const slide = findSlide(deck, id);
    const parent = deck.slides.find((s) => s.id === slide.parent);
    if (!parent || parent.hidden) return;
    const plain = current(deck) as Deck;
    const moving = new Set(slideFamily(plain, id));
    const parentFamily = slideFamily(plain, parent.id).filter((s) => !moving.has(s));
    reparent(slide, parent.parent);
    const picked = deck.slides.filter((s) => moving.has(s.id));
    const rest = deck.slides.filter((s) => !moving.has(s.id));
    const at = rest.findIndex((s) => s.id === parentFamily[parentFamily.length - 1]) + 1;
    deck.slides = [...rest.slice(0, at), ...picked, ...rest.slice(at)];
  },
});

export const slideDemote = defineCommand({
  id: 'slide.demote',
  title: 'Demote slide',
  description:
    'Move slide `id` one level down among build steps: it becomes the last child of the slide before it at its level (its previous sibling), and inherits from that slide. It stays where it is in the deck. A slide with no previous sibling is left alone.',
  args: z.object({ id: IdSchema }),
  run(deck, { id }) {
    const slide = findSlide(deck, id);
    // The nearest earlier slide with the same parent, not looking past the parent itself.
    let before: Slide | undefined;
    for (let i = deck.slides.indexOf(slide) - 1; i >= 0 && !before; i--) {
      const s = deck.slides[i]!;
      if (s.id === slide.parent) break;
      if (s.parent === slide.parent && !s.hidden) before = s;
    }
    if (!before) return;
    const problem = parentProblem(current(deck) as Deck, id, before.id);
    if (problem) throw new CommandError(problem);
    reparent(slide, before.id);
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

export const slideSetSection = defineCommand({
  id: 'slide.setSection',
  title: 'Start section',
  description:
    'Make slide `id` start a section titled `section` (beamer\'s `\\section`): it and the slides after it, up to the next section, belong to it. Section fields and agendas show the title. `null` ends the section there: the slide joins the section before it.',
  args: z.object({ id: IdSchema, section: z.string().nullable() }),
  run(deck, { id, section }) {
    const slide = findSlide(deck, id);
    const title = section?.trim();
    if (title) slide.section = title;
    else delete slide.section;
  },
});

export const slideRename = defineCommand({
  id: 'slide.rename',
  title: 'Rename Slide',
  description: 'Name slide `id` `name`: the name shows where slides are listed, such as the choice of a parent slide. `null` or an empty name removes it, and lists show a hint of the slide\'s text again.',
  args: z.object({ id: IdSchema, name: z.string().nullable() }),
  run(deck, { id, name }) {
    const slide = findSlide(deck, id);
    const n = name?.trim();
    if (n) slide.name = n;
    else delete slide.name;
  },
});

export const slideSetNotes = defineCommand({
  id: 'slide.setNotes',
  title: 'Speaker notes',
  description:
    'Set the speaker notes of slide `id`: Markdown (with `$…$` math) or rich text, or `null` to remove them. Notes are for the presenter and are not drawn on the slide.',
  args: z.object({ id: IdSchema, notes: z.union([z.string(), RichDocSchema]).nullable() }),
  run(deck, { id, notes }) {
    const slide = findSlide(deck, id);
    const doc = typeof notes === 'string' ? markdownToDoc(notes) : notes;
    if (doc && !isEmptyDoc(doc)) slide.notes = doc;
    else delete slide.notes;
  },
});

export const slideAddMarkdown = defineCommand({
  id: 'slide.addMarkdown',
  title: 'Add Markdown',
  description:
    'Add Markdown to slide `slide` as objects stacked down a column: plain text becomes text boxes; each pipe table a table (the first row is the header; colons in the rule line align the columns); each ``` fence a code listing in the fence\'s language; each callout (`> [!theorem] Title` followed by `>` lines; also lemma, definition, proof, algorithm, …, or note and tip as remarks) a styled block. `x`, `y` and `width` place the column (default: the body area of the slide); `fontSize` sets the text size (20 pt). Returns `{ ids }`.',
  args: z.object({
    slide: IdSchema,
    markdown: z.string(),
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().positive().optional(),
    fontSize: z.number().positive().optional(),
  }),
  run(deck, { slide: slideId, markdown, x, y, width, fontSize }) {
    const slide = findSlide(deck, slideId);
    const { width: W, height: H } = deck.slideSize;
    const column = { x: x ?? W * 0.08, y: y ?? H * 0.22, width: width ?? W * 0.84, ...(fontSize !== undefined ? { fontSize } : {}) };
    const taken = allIds(deck);
    const ids: string[] = [];
    for (const raw of markdownToObjects(markdown, column)) {
      const parsed = SlideObjectSchema.safeParse({ ...expandShorthand(raw), id: freshId(deck, String(raw['type']), taken) });
      if (!parsed.success) throw new CommandError(`slide.addMarkdown: ${z.prettifyError(parsed.error)}`);
      slide.objects.push(parsed.data);
      ids.push(parsed.data.id);
    }
    return { ids };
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

export const slideRestyle = defineCommand({
  id: 'slide.restyle',
  title: 'Restyle inherited object',
  description:
    'Draw inherited objects `ids` differently on slide `slide` (and on the slides that inherit from it), as beamer restyles an item on a build step: `props` are object properties merged over what the parent shows, e.g. `{ "opacity": 0.3 }` to dim, `{ "alert": true }` for the alert colour or `{ "style": { "bold": true } }` to make a text box bold (nested settings merge with the parent\'s). A property set to null goes back to the parent\'s; `props: null` drops all of the slide\'s changes to those objects.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, props: z.record(z.string(), z.unknown()).nullable() }),
  run(deck, { slide: slideId, ids, props }) {
    const slide = findSlide(deck, slideId);
    const plain = current(slide) as Slide;
    const inherited = new Map([...walkObjects(inheritedObjects(current(deck) as Deck, { ...plain, restyle: {} }))].map((o) => [o.id, o]));
    const restyle: Record<string, Record<string, unknown>> = { ...(plain.restyle ?? {}) };
    for (const id of ids) {
      const base = inherited.get(id);
      if (!base) throw new CommandError(`slide "${slideId}" does not inherit an object "${id}"`);
      const next: Record<string, unknown> = props === null ? {} : { ...restyle[id] };
      for (const [k, v] of Object.entries(props ?? {})) {
        if (k === 'id' || k === 'type') throw new CommandError(`restyle cannot change "${k}"`);
        if (v === null) delete next[k];
        else next[k] = v;
      }
      const parsed = SlideObjectSchema.safeParse(mergeRestyle(base, next));
      if (!parsed.success) throw new CommandError(`${id}: ${z.prettifyError(parsed.error)}`);
      if (Object.keys(next).length) restyle[id] = next;
      else delete restyle[id];
    }
    if (Object.keys(restyle).length) slide.restyle = restyle;
    else delete slide.restyle;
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

/**
 * The list holding objects `ids` and their indices in it: the slide's own objects, or one group's
 * children (group isolation, decision 0019). All the ids must be in that one list.
 */
function siblings(slide: Draft<Slide>, ids: readonly string[]): { list: Draft<SlideObject>[]; indices: number[]; set(next: SlideObject[]): void; inGroup: boolean } {
  type Holder = { list: Draft<SlideObject>[]; set(next: SlideObject[]): void; inGroup: boolean };
  const search = (holder: Holder): Holder | null => {
    if (holder.list.some((o) => o.id === ids[0])) return holder;
    for (const o of holder.list) {
      if (o.type !== 'group') continue;
      const g = o;
      const found = search({ list: g.children, set: (next) => void (g.children = next), inGroup: true });
      if (found) return found;
    }
    return null;
  };
  const holder = search({ list: slide.objects, set: (next) => void (slide.objects = next), inGroup: false });
  if (!holder) throw new CommandError(`no object "${ids[0]}" on slide "${slide.id}"`);
  const indices = ids.map((id) => {
    const i = holder.list.findIndex((o) => o.id === id);
    if (i < 0) throw new CommandError(`"${id}" and "${ids[0]}" are not side by side: the objects of one command must all be on the slide itself, or all in the same group`);
    return i;
  });
  return { ...holder, indices };
}

/** Replace object `i` of `list` by `f(object)`. */
function updateIn(list: Draft<SlideObject>[], i: number, f: (o: SlideObject) => SlideObject): void {
  list[i] = f(current(list[i]!) as SlideObject);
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
    'Add an object to a slide (or into group `group` on it), on top unless `index` is given (0 = back). `object` is a slide object as in slide.schema.json; its `id` may be omitted (group children too). Text may be given as a string — a text object\'s `content`, or a rectangle\'s or oval\'s `text` — with one paragraph per line, `$…$` inline math and a line `$$…$$` display math. Returns `{ id }`.',
  args: z.object({
    slide: IdSchema,
    object: z.record(z.string(), z.unknown()),
    index: z.number().int().nonnegative().optional(),
    group: IdSchema.optional(),
  }),
  run(deck, { slide: slideId, object, index, group }) {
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
      // A code listing without a height gets the one that fits its lines.
      const fit =
        raw['type'] === 'code' && raw['height'] === undefined
          ? { height: codeHeight({ source: String(raw['source'] ?? ''), fontSize: typeof raw['fontSize'] === 'number' ? raw['fontSize'] : 14 }) }
          : {};
      // A connector may be added by its ends alone; the route is filled in after the command.
      const route = raw['type'] === 'connector' && raw['points'] === undefined ? { points: [{ x: 0, y: 0 }, { x: 0, y: 0 }] } : {};
      // A symbol instance without a size has the symbol's.
      const def = raw['type'] === 'symbol' && typeof raw['symbol'] === 'string' ? findSymbol(current(deck) as Deck, raw['symbol']) : undefined;
      const size = def ? { width: symbolFrame(def).width, height: symbolFrame(def).height } : {};
      return { ...size, ...raw, id, ...children, ...fit, ...route };
    };
    // Convenience for scripts: text as plain text with `$math$` (see expandShorthand).
    const parsed = SlideObjectSchema.safeParse(fill(expandShorthand(object)));
    if (!parsed.success) throw new CommandError(`object.add: invalid object\n${z.prettifyError(parsed.error)}`);
    if (group !== undefined) {
      const g = locate(slide, group);
      if (g.object.type !== 'group') throw new CommandError(`"${group}" is not a group`);
      const children = [...g.object.children];
      children.splice(index ?? children.length, 0, parsed.data);
      g.replace({ ...g.object, children });
    } else slide.objects.splice(index ?? slide.objects.length, 0, parsed.data);
    return { id: parsed.data.id };
  },
});

export const objectDelete = defineCommand({
  id: 'object.delete',
  title: 'Delete',
  description: 'Delete objects from a slide (all on the slide itself, or all in one group; a group left empty goes too).',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide: slideId, ids }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const gone = new Set(ids);
    s.set(s.list.filter((o) => !gone.has(o.id)) as SlideObject[]);
    // Groups emptied by the delete go as well.
    const prune = (list: Draft<SlideObject>[]): SlideObject[] =>
      list.filter((o) => o.type !== 'group' || o.children.length > 0).map((o) => (o.type === 'group' ? { ...(current(o) as SlideObject), children: prune(o.children) } : (current(o) as SlideObject))) as SlideObject[];
    if (s.inGroup) slide.objects = prune(slide.objects);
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
      const parsed = SlideObjectSchema.safeParse({ ...object, ...expandUpdateShorthand(object, props) });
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
    const s = siblings(slide, ids);
    for (const i of s.indices) updateIn(s.list, i, (o) => translateObject(o, dx, dy));
  },
});

export const objectDuplicate = defineCommand({
  id: 'object.duplicate',
  title: 'Duplicate',
  description:
    'Copy objects (with new ids) on the same slide, moved by (dx, dy) points, in front of everything else. Connectors copied with the objects they join attach to the copies. Returns `{ ids }` of the copies, in the order given.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, dx: z.number().default(0), dy: z.number().default(0) }),
  run(deck, { slide: slideId, ids, dx, dy }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const sources = s.indices.map((i) => current(s.list[i]!) as SlideObject);
    const copies = copiesWithFreshIds(deck, sources, allIds(deck)).map((o) => translateObject(o, dx, dy));
    s.list.push(...copies);
    return { ids: copies.map((o) => o.id) };
  },
});

export const objectRepeat = defineCommand({
  id: 'object.repeat',
  title: 'Repeat',
  description:
    'Repeat objects in a grid of `rows` × `columns` (the originals are the top-left cell): each copy is the size of the objects\' combined bounds plus `gapX` / `gapY` points from the previous one (a negative gap overlaps). Returns `{ ids }` of all copies.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    rows: z.number().int().min(1).max(100),
    columns: z.number().int().min(1).max(100),
    gapX: z.number().default(0),
    gapY: z.number().default(0),
  }),
  run(deck, { slide: slideId, ids, rows, columns, gapX, gapY }) {
    if (rows * columns > 1000) throw new CommandError('at most 1000 copies at once');
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const sources = s.indices.map((i) => current(s.list[i]!) as SlideObject);
    const b = unionBounds(sources.map(objectBounds));
    const stepX = b.maxX - b.minX + gapX;
    const stepY = b.maxY - b.minY + gapY;
    const taken = allIds(deck);
    const out: string[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        if (r === 0 && c === 0) continue;
        const copies = copiesWithFreshIds(deck, sources, taken).map((o) => translateObject(o, c * stepX, r * stepY));
        s.list.push(...copies);
        out.push(...copies.map((o) => o.id));
      }
    }
    return { ids: out };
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
    const s = siblings(slide, [id]);
    updateIn(s.list, s.indices[0]!, (o) => {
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
    const s = siblings(slide, ids);
    for (const i of s.indices) updateIn(s.list, i, (o) => mapObject(o, from, to));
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
    const s = siblings(slide, ids);
    const objects = s.indices.map((i) => current(s.list[i]!) as SlideObject);
    const c = about ?? boxCenter(boundsToBox(unionBounds(objects.map(objectBounds))));
    for (const i of s.indices) updateIn(s.list, i, (o) => rotateObject(o, c, angle));
  },
});

export const objectFlip = defineCommand({
  id: 'object.flip',
  title: 'Flip',
  description:
    'Mirror objects: `horizontal` swaps left and right, `vertical` swaps top and bottom, across the center of their combined bounds (or `about`). Rectangles, ovals, shapes, pictures and symbols toggle `flipH` / `flipV`; text stays readable (decision 0038).',
  args: z.object({ slide: IdSchema, ids: IdsSchema, axis: z.enum(['horizontal', 'vertical']), about: PointSchema.optional() }),
  run(deck, { slide: slideId, ids, axis, about }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const objects = s.indices.map((i) => current(s.list[i]!) as SlideObject);
    const c = about ?? boxCenter(boundsToBox(unionBounds(objects.map(objectBounds))));
    for (const i of s.indices) updateIn(s.list, i, (o) => flipObject(o, c, axis));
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
    const s = siblings(slide, ids);
    const moving = new Set(ids);
    const list = [...s.list];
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
    if (order.every((o, i) => o.id === s.list[i]?.id)) return;
    s.set(order as SlideObject[]);
  },
});

export const objectGroup = defineCommand({
  id: 'object.group',
  title: 'Group',
  description:
    'Group objects (at least two) that sit side by side: on the slide, or inside one group. The group takes the place of the topmost one. With `clip: true` it is a clipping mask: the topmost object is the mask shape and the others show only inside it. Returns `{ id }`.',
  args: z.object({ slide: IdSchema, ids: z.array(IdSchema).min(2), id: IdSchema.optional(), name: z.string().optional(), clip: z.boolean().optional() }),
  run(deck, { slide: slideId, ids, id, name, clip }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const indices = [...s.indices].sort((a, b) => a - b);
    if (id !== undefined) requireUnused(deck, id);
    const groupId = id ?? freshId(deck, 'group');
    const children = indices.map((i) => current(s.list[i]!) as SlideObject);
    const at = indices.at(-1)! - (indices.length - 1);
    const moving = new Set(ids);
    const rest = s.list.map((o) => current(o) as SlideObject).filter((o) => !moving.has(o.id));
    const group: SlideObject = { type: 'group', id: groupId, opacity: 1, ...(clip ? { clip: true } : {}), children, ...(name !== undefined ? { name } : {}) };
    rest.splice(at, 0, group);
    s.set(rest);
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
    const s = siblings(slide, ids);
    const ungroup = new Set(ids);
    const freed: string[] = [];
    const next: SlideObject[] = [];
    for (const o of s.list) {
      const plain = current(o) as SlideObject;
      if (ungroup.has(o.id) && plain.type === 'group') {
        // A group's opacity carries over to its children.
        for (const c of plain.children) {
          next.push(plain.opacity === 1 ? c : { ...c, opacity: c.opacity * plain.opacity });
          freed.push(c.id);
        }
      } else next.push(plain);
    }
    if (freed.length) s.set(next);
    return { ids: freed };
  },
});

export const objectReorder = defineCommand({
  id: 'object.reorder',
  title: 'Reorder',
  description: 'Move one top-level object to position `index` in the z-order (0 is the back; the layers panel lists front first).',
  args: z.object({ slide: IdSchema, id: IdSchema, index: z.number().int().min(0) }),
  run(deck, { slide: slideId, id, index }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, [id]);
    const from = s.indices[0]!;
    const to = Math.min(index, s.list.length - 1);
    if (from === to) return;
    const list = s.list.map((x) => current(x) as SlideObject);
    const [o] = list.splice(from, 1);
    list.splice(to, 0, o!);
    s.set(list);
  },
});

/** Object flags of decision 0016: shown, locked on the canvas, owned by the human. */
export const objectSetFlags = defineCommand({
  id: 'object.setFlags',
  title: 'Layer settings',
  description:
    'Hide (`hidden: true`) or show objects, lock them against selecting and moving on the canvas (`locked`), or mark them human-owned (`owner: "human"`; `null` clears it) so scripts and agents may not change them. Works inside groups too.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, hidden: z.boolean().optional(), locked: z.boolean().optional(), owner: z.literal('human').nullable().optional() }),
  run(deck, { slide: slideId, ids, hidden, locked, owner }) {
    const slide = findSlide(deck, slideId);
    for (const id of ids) {
      const { object, replace } = locate(slide, id);
      const next: Record<string, unknown> = { ...object };
      const flag = (key: string, on: unknown) => {
        if (on === undefined) return;
        if (on === false || on === null) delete next[key];
        else next[key] = on;
      };
      flag('hidden', hidden);
      flag('locked', locked);
      flag('owner', owner);
      if (JSON.stringify(next) !== JSON.stringify(object)) replace(next as SlideObject);
    }
  },
});

const ALIGN_EDGES = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;

export const objectAlign = defineCommand({
  id: 'object.align',
  title: 'Align',
  description:
    'Align objects\' bounds: `left`, `center`, `right`, `top`, `middle` or `bottom`, relative to the selection\'s combined bounds or to the slide. With `keepSpacing`, the objects move together as one block (their combined bounds are aligned), so they keep their places relative to each other.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    edge: z.enum(ALIGN_EDGES),
    relativeTo: z.enum(['selection', 'slide']).default('selection'),
    keepSpacing: z.boolean().default(false),
  }),
  run(deck, { slide: slideId, ids, edge, relativeTo, keepSpacing }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    const indices = s.indices;
    const bounds = indices.map((i) => objectBounds(current(s.list[i]!) as SlideObject));
    const target =
      relativeTo === 'slide'
        ? { minX: 0, minY: 0, maxX: deck.slideSize.width, maxY: deck.slideSize.height }
        : unionBounds(bounds);
    const block = keepSpacing ? unionBounds(bounds) : null;
    indices.forEach((i, k) => {
      const b = block ?? bounds[k]!;
      let dx = 0;
      let dy = 0;
      if (edge === 'left') dx = target.minX - b.minX;
      if (edge === 'right') dx = target.maxX - b.maxX;
      if (edge === 'center') dx = (target.minX + target.maxX) / 2 - (b.minX + b.maxX) / 2;
      if (edge === 'top') dy = target.minY - b.minY;
      if (edge === 'bottom') dy = target.maxY - b.maxY;
      if (edge === 'middle') dy = (target.minY + target.maxY) / 2 - (b.minY + b.maxY) / 2;
      if (dx || dy) updateIn(s.list, i, (o) => translateObject(o, dx, dy));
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
    const s = siblings(slide, ids);
    const items = s.indices.map((i) => ({ i, b: objectBounds(current(s.list[i]!) as SlideObject) }));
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
      if (d) updateIn(s.list, i, (o) => translateObject(o, h ? d : 0, h ? 0 : d));
      pos += size(b) + gap;
    }
  },
});

// --- text --------------------------------------------------------------------------------------

/** Objects among the ids (on the slide or in groups) that can hold text (others are skipped). */
function textHosts(slide: Draft<Slide>, ids: readonly string[]): { object: SlideObject; replace(next: SlideObject): void }[] {
  return ids.map((id) => locate(slide, id)).filter((l) => canHoldText(l.object));
}

export const textSetStyle = defineCommand({
  id: 'text.setStyle',
  title: 'Format text',
  description:
    'Set box-level text style on text boxes, rectangles and ovals (`fontFamily` — a family or a theme role `body`/`heading`/`mono` —, `fontSize` in pt, `color` — `#rrggbb` or a theme colour name —, `colorOpacity` 0–1 (`null`: opaque), `bold`, `italic`, `align`, `lineHeight`, and `spaceBefore` / `spaceAfter` in pt around each paragraph). The whole text takes it: matching run-level formatting is removed. A shape without text gets empty text with that style. Other objects are skipped.',
  args: z.object({
    slide: IdSchema,
    ids: IdsSchema,
    fontFamily: z.string().min(1).optional(),
    fontSize: z.number().positive().optional(),
    color: ColorSchema.optional(),
    colorOpacity: z.number().min(0).max(1).nullable().optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    align: z.enum(TEXT_ALIGNS).optional(),
    lineHeight: z.number().positive().optional(),
    spaceBefore: z.number().nonnegative().optional(),
    spaceAfter: z.number().nonnegative().optional(),
  }),
  run(deck, { slide: slideId, ids, ...style }) {
    const slide = findSlide(deck, slideId);
    const set = Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined));
    const markTypes = [...('bold' in set ? ['bold'] : []), ...('italic' in set ? ['italic'] : [])];
    const attrs = ['fontFamily', 'fontSize', 'color', 'colorOpacity'].filter((k) => k in set);
    for (const { object: o, replace } of textHosts(slide, ids)) {
      replace(((): SlideObject => {
        const t = o as TextHost;
        const fields = t.type === 'text' ? t : (t.text ?? emptyShapeText());
        let content = stripMarks(fields.content, markTypes, attrs);
        if ('align' in set) content = clearParagraphAlign(content);
        const { colorOpacity, ...rest } = { ...fields.style, ...set } as TextStyle & { colorOpacity?: number | null };
        const style: TextStyle = { ...rest, ...(typeof colorOpacity === 'number' && colorOpacity < 1 ? { colorOpacity } : {}) };
        return t.type === 'text' ? { ...t, style, content } : { ...t, text: { ...fields, style, content } };
      })());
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
    for (const { object: o, replace } of textHosts(slide, ids)) {
      const fields = textFields(o);
      if (!fields) continue;
      const content = setList(fields.content, list);
      replace(o.type === 'text' ? { ...o, content } : { ...(o as TextHost), text: { ...(o as Exclude<TextHost, { type: 'text' }>).text!, content } } as SlideObject);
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

export const groupSetClip = defineCommand({
  id: 'group.setClip',
  title: 'Clipping mask',
  description: 'Make a group a clipping mask (`clip: true`: its topmost child is the mask shape) or a plain group again.',
  args: z.object({ slide: IdSchema, id: IdSchema, clip: z.boolean() }),
  run(deck, { slide: slideId, id, clip }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'group') throw new CommandError(`"${id}" is not a group`);
    const { clip: _clip, mask: _mask, ...rest } = object;
    replace(clip ? { ...rest, clip: true } : rest);
  },
});

/**
 * Crop a picture to `crop` (fractions of the image trimmed from each side), keeping the image's
 * scale and position on the slide: the box shrinks or grows around the part that stays.
 */
export function cropImage(o: ImageObject, crop: Crop): ImageObject {
  const c0 = o.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  // The whole image, in the unrotated box frame.
  const fw = o.width / (1 - c0.left - c0.right);
  const fh = o.height / (1 - c0.top - c0.bottom);
  const fx = o.x - c0.left * fw;
  const fy = o.y - c0.top * fh;
  const width = fw * (1 - crop.left - crop.right);
  const height = fh * (1 - crop.top - crop.bottom);
  // New center in the old box frame, turned with the box about the old center.
  const ocx = o.x + o.width / 2;
  const ocy = o.y + o.height / 2;
  const dx = fx + crop.left * fw + width / 2 - ocx;
  const dy = fy + crop.top * fh + height / 2 - ocy;
  const t = (o.rotation * Math.PI) / 180;
  const cx = ocx + dx * Math.cos(t) - dy * Math.sin(t);
  const cy = ocy + dx * Math.sin(t) + dy * Math.cos(t);
  const none = crop.left === 0 && crop.top === 0 && crop.right === 0 && crop.bottom === 0;
  const { crop: _crop, ...rest } = o;
  return { ...rest, x: cx - width / 2, y: cy - height / 2, width, height, ...(none ? {} : { crop: { ...crop } }) };
}

export const imageCrop = defineCommand({
  id: 'image.crop',
  title: 'Crop picture',
  description:
    'Crop a picture: `crop` gives the fractions of the image trimmed from the `left`, `top`, `right` and `bottom` (0 keeps that side; all 0 removes the crop). The image keeps its scale and place; the box fits the part that stays.',
  args: z.object({ slide: IdSchema, id: IdSchema, crop: CropSchema }),
  run(deck, { slide: slideId, id, crop }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'image') throw new CommandError(`"${id}" is not a picture`);
    replace(cropImage(object, crop));
  },
});

export const imageSetMedia = defineCommand({
  id: 'image.setMedia',
  title: 'Video settings',
  description:
    'Set how a video or animated GIF plays (decision 0026): `frame` (seconds; the frame shown in the editor, thumbnails and exports), `autoplay`, `loop`, `muted`, `controls`, `start` and `end` (seconds, video only). Fields not given keep their value; `start` or `end` null removes it; `media: null` restores the defaults.',
  args: z.object({
    slide: IdSchema,
    id: IdSchema,
    media: z
      .object({
        frame: z.number().min(0).optional(),
        autoplay: z.boolean().optional(),
        loop: z.boolean().optional(),
        muted: z.boolean().optional(),
        controls: z.boolean().optional(),
        start: z.number().min(0).nullable().optional(),
        end: z.number().positive().nullable().optional(),
      })
      .nullable(),
  }),
  run(deck, { slide: slideId, id, media }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'image') throw new CommandError(`"${id}" is not a picture`);
    if (!mediaKind(object.live?.path ?? object.src ?? '')) throw new CommandError(`"${id}" is not a video or GIF`);
    const { media: old, ...rest } = object;
    if (media === null) {
      if (old) replace(rest);
      return;
    }
    const merged: Record<string, unknown> = { ...old };
    for (const [k, v] of Object.entries(media)) {
      if (v === undefined) continue;
      if (v === null) delete merged[k];
      else merged[k] = v;
    }
    const parsed = MediaSchema.safeParse(merged);
    if (!parsed.success) throw new CommandError(`image.setMedia: ${z.prettifyError(parsed.error)}`);
    if (JSON.stringify(parsed.data) !== JSON.stringify(old)) replace({ ...rest, media: parsed.data });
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

// --- tables (decision 0013) ----------------------------------------------------------------------

const TableRef = { slide: IdSchema, id: IdSchema };
const Index = z.number().int().min(0);

/** Apply `f` to table `id` (also inside a group); the result is validated. */
function editTable(deck: DeckDraft, slideId: string, id: string, f: (t: TableObject) => TableObject): void {
  const { object, replace } = locate(findSlide(deck, slideId), id);
  if (object.type !== 'table') throw new CommandError(`"${id}" is not a table`);
  let next: TableObject;
  try {
    next = f(object);
  } catch (e) {
    throw e instanceof CommandError ? e : new CommandError(e instanceof Error ? e.message : String(e));
  }
  const parsed = SlideObjectSchema.safeParse(next);
  if (!parsed.success) throw new CommandError(`invalid table "${id}"\n${z.prettifyError(parsed.error)}`);
  if (JSON.stringify(parsed.data) !== JSON.stringify(object)) replace(parsed.data); // no change, no undo step
}

export const tableSetCell = defineCommand({
  id: 'table.setCell',
  title: 'Edit cell',
  description: 'Set the content of cell (`row`, `col`), counted from 0: rich-text JSON, or a Markdown string (one paragraph per line, `$…$` math). A position inside a merged cell edits that cell.',
  args: z.object({ ...TableRef, row: Index, col: Index, content: z.union([z.string(), RichDocSchema]) }),
  run(deck, { slide, id, row, col, content }) {
    const doc = typeof content === 'string' ? markdownToDoc(content) : content;
    editTable(deck, slide, id, (t) => setCellContent(t, row, col, doc));
  },
});

export const tableInsertRows = defineCommand({
  id: 'table.insertRows',
  title: 'Insert rows',
  description: 'Insert `count` empty rows before row `at` (0 = top; the row count = at the bottom). The table grows.',
  args: z.object({ ...TableRef, at: Index, count: z.number().int().min(1).default(1) }),
  run(deck, { slide, id, at, count }) {
    editTable(deck, slide, id, (t) => insertRows(t, at, count));
  },
});

export const tableDeleteRows = defineCommand({
  id: 'table.deleteRows',
  title: 'Delete rows',
  description: 'Delete rows by index (at least one row stays).',
  args: z.object({ ...TableRef, rows: z.array(Index).min(1) }),
  run(deck, { slide, id, rows }) {
    editTable(deck, slide, id, (t) => deleteRows(t, rows));
  },
});

export const tableInsertColumns = defineCommand({
  id: 'table.insertColumns',
  title: 'Insert columns',
  description: 'Insert `count` empty columns before column `at`, as wide as their neighbour (or `width` pt). The table grows.',
  args: z.object({ ...TableRef, at: Index, count: z.number().int().min(1).default(1), width: z.number().positive().optional() }),
  run(deck, { slide, id, at, count, width }) {
    editTable(deck, slide, id, (t) => insertColumns(t, at, count, width));
  },
});

export const tableDeleteColumns = defineCommand({
  id: 'table.deleteColumns',
  title: 'Delete columns',
  description: 'Delete columns by index (at least one column stays).',
  args: z.object({ ...TableRef, columns: z.array(Index).min(1) }),
  run(deck, { slide, id, columns }) {
    editTable(deck, slide, id, (t) => deleteColumns(t, columns));
  },
});

export const tableMerge = defineCommand({
  id: 'table.merge',
  title: 'Merge cells',
  description: 'Merge the cells from (`row`, `col`) spanning `rowSpan` × `colSpan` into one (grown to take in merged cells it touches). Their texts are kept, one after the other.',
  args: z.object({ ...TableRef, row: Index, col: Index, rowSpan: z.number().int().min(1), colSpan: z.number().int().min(1) }),
  run(deck, { slide, id, row, col, rowSpan, colSpan }) {
    editTable(deck, slide, id, (t) => mergeCells(t, row, col, rowSpan, colSpan));
  },
});

export const tableSplit = defineCommand({
  id: 'table.split',
  title: 'Split cells',
  description: 'Split the merged cell at (`row`, `col`) back into single cells; its text stays in the first.',
  args: z.object({ ...TableRef, row: Index, col: Index }),
  run(deck, { slide, id, row, col }) {
    editTable(deck, slide, id, (t) => splitCell(t, row, col));
  },
});

export const tableSetColumns = defineCommand({
  id: 'table.setColumns',
  title: 'Column format',
  description:
    'Set the `width` (pt; the table grows or shrinks), `align` (`left`, `center`, `right`, `justify`, `decimal`) and/or `rule` (a vertical line on the column\'s `left`, `right` or `both` sides; `null` removes it) of columns by index.',
  args: z.object({
    ...TableRef,
    columns: z.array(Index).min(1),
    width: z.number().positive().optional(),
    align: z.enum(COLUMN_ALIGNS).optional(),
    rule: z.enum(COLUMN_RULES).nullable().optional(),
  }),
  run(deck, { slide, id, columns, width, align, rule }) {
    editTable(deck, slide, id, (t) => {
      const pick = new Set(columns);
      for (const c of pick) if (c >= t.columns.length) throw new CommandError(`no column ${c}`);
      const cols = t.columns.map((c, i) => {
        if (!pick.has(i)) return c;
        const next = { ...c, ...(width !== undefined ? { width } : {}), ...(align ? { align } : {}) };
        if (rule === null) delete next.rule;
        else if (rule) next.rule = rule;
        return next;
      });
      return { ...t, columns: cols, width: cols.reduce((s, c) => s + c.width, 0) };
    });
  },
});

export const tableSetRows = defineCommand({
  id: 'table.setRows',
  title: 'Row height',
  description:
    'Set the `height` (pt) of rows by index. A row\'s height is its least height: a row whose text needs more grows to fit. The table\'s height becomes the sum of its rows.',
  args: z.object({
    ...TableRef,
    rows: z.array(Index).min(1),
    height: z.number().positive(),
  }),
  run(deck, { slide, id, rows, height }) {
    editTable(deck, slide, id, (t) => {
      const pick = new Set(rows);
      for (const r of pick) if (r >= t.rows.length) throw new CommandError(`no row ${r}`);
      const next = t.rows.map((r, i) => (pick.has(i) ? { ...r, height } : r));
      return { ...t, rows: next, height: next.reduce((s, r) => s + r.height, 0) };
    });
  },
});

export const tableSetCells = defineCommand({
  id: 'table.setCells',
  title: 'Cell format',
  description:
    'Set the `fill` (colour, or `null` to clear), `align` (or `null` to follow the column), `valign` (`top`, `middle`, `bottom`; `null` for the default, middle), and the type: `fontSize` (pt), `color`, `bold` and `italic` (each `null` to follow the table style) of cells, given as `{ row, col }`.',
  args: z.object({
    ...TableRef,
    cells: z.array(z.object({ row: Index, col: Index })).min(1),
    fill: FillSchema.nullable().optional(),
    align: z.enum(COLUMN_ALIGNS).nullable().optional(),
    valign: z.enum(VERTICAL_ALIGNS).nullable().optional(),
    fontSize: z.number().positive().nullable().optional(),
    color: ColorSchema.nullable().optional(),
    bold: z.boolean().nullable().optional(),
    italic: z.boolean().nullable().optional(),
  }),
  run(deck, { slide, id, cells, fill, align, valign, ...type }) {
    editTable(deck, slide, id, (t) => {
      const rows = t.rows.map((r) => ({ ...r, cells: [...r.cells] }));
      for (const { row, col } of cells) {
        const cell = rows[row]?.cells[col];
        if (cell === undefined) throw new CommandError(`no cell (${row}, ${col})`);
        if (cell === null) continue; // covered by a merged cell
        const next = { ...cell };
        if (fill === null) delete next.fill;
        else if (fill !== undefined) next.fill = fill;
        if (align === null) delete next.align;
        else if (align !== undefined) next.align = align;
        if (valign === null || valign === 'middle') delete next.valign;
        else if (valign !== undefined) next.valign = valign;
        for (const k of ['fontSize', 'color', 'bold', 'italic'] as const) {
          const v = type[k];
          if (v === null) delete next[k];
          else if (v !== undefined) (next as Record<string, unknown>)[k] = v;
        }
        rows[row]!.cells[col] = next;
      }
      return { ...t, rows };
    });
  },
});

export const tableSetStyle = defineCommand({
  id: 'table.setStyle',
  title: 'Table style',
  description:
    'Change table style fields of tables `ids`: `borders` (`all`, `outer`, `horizontal`, `booktabs`, `none`), `verticals` (`none`, `inner`, `outer`, `all`; `null` follows `borders`), `headerRow`, `firstColumn`, `bandedRows`, `fontSize`, `fontFamily`, `color`, `borderColor`, `borderWidth`, `headerFill`, `bandFill`, `padding`, `lineHeight`.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, verticals: z.enum(TABLE_VERTICALS).nullable().optional() }).and(TableStyleSchema.omit({ verticals: true }).partial()),
  run(deck, args) {
    const { slide, ids, verticals, ...style } = args as { slide: string; ids: string[]; verticals?: TableVerticals | null } & Record<string, unknown>;
    for (const id of ids)
      editTable(deck, slide, id, (t) => {
        const next = { ...t.style, ...style };
        if (verticals === null) delete next.verticals;
        else if (verticals) next.verticals = verticals;
        return { ...t, style: next };
      });
  },
});

export const tableRefresh = defineCommand({
  id: 'table.refresh',
  title: 'Refresh table',
  description: 'Rebuild a live table from the text of its file (CSV/TSV), as the app and `combodeck refresh` do. Settings are keyed by column name.',
  args: z.object({ ...TableRef, text: z.string() }),
  run(deck, { slide, id, text }) {
    editTable(deck, slide, id, (t) => refreshLiveTable(t, text));
  },
});

// --- LaTeX boxes (decision 0014) -----------------------------------------------------------------

function editLatex(deck: DeckDraft, slideId: string, id: string, f: (o: LatexObject) => LatexObject): void {
  const { object, replace } = locate(findSlide(deck, slideId), id);
  if (object.type !== 'latex') throw new CommandError(`"${id}" is not a LaTeX box`);
  const next = f(object);
  if (JSON.stringify(next) !== JSON.stringify(object)) replace(next);
}

export const latexSetSource = defineCommand({
  id: 'latex.setSource',
  title: 'Edit LaTeX',
  description: 'Set the LaTeX source of box `id` (the body of the document), and optionally its own `preamble` lines. The app (or `combodeck refresh`) compiles it.',
  args: z.object({ slide: IdSchema, id: IdSchema, source: z.string(), preamble: z.string().optional() }),
  run(deck, { slide, id, source, preamble }) {
    editLatex(deck, slide, id, (o) => {
      const next: LatexObject = { ...o, source };
      if (preamble !== undefined) {
        if (preamble.trim() === '') delete next.preamble;
        else next.preamble = preamble;
      }
      return next;
    });
  },
});

export const latexSetFloat = defineCommand({
  id: 'latex.setFloat',
  title: 'Float from the paper',
  description:
    'Make LaTeX box `id` show a float of the project\'s paper (`tex_root` in project.toml; decision 0025): `float` names it by `label` (its `\\label`) or `region` (between `% combodeck:begin name` and `% combodeck:end`), with `caption` (default true) and `width` (`paper`: as wide as in the paper, scaled into the box; `box`: rewrapped at the box width). The box follows the paper and is numbered as in it. `null` keeps the last source as an ordinary LaTeX box.',
  args: z.object({ slide: IdSchema, id: IdSchema, float: LatexFloatSchema.nullable() }),
  run(deck, { slide, id, float }) {
    editLatex(deck, slide, id, (o) => {
      const { float: _old, ...rest } = o;
      return float ? { ...rest, float } : rest;
    });
  },
});

export const latexFitRender = defineCommand({
  id: 'latex.fitRender',
  title: 'Fit LaTeX render',
  description: 'Size box `id` to its render: `width`/`height` are the render’s natural size in points, times the box’s `scale`. The top-left corner stays. Used after a compile.',
  args: z.object({ slide: IdSchema, id: IdSchema, width: z.number().positive(), height: z.number().positive() }),
  run(deck, { slide, id, width, height }) {
    editLatex(deck, slide, id, (o) => {
      // A float rewrapped at the box width keeps the width; the height follows the render.
      const w = o.float?.width === 'box' ? o.width : width * o.scale;
      const h = o.float?.width === 'box' ? (height * o.width) / width : height * o.scale;
      if (Math.abs(w - o.width) < 0.01 && Math.abs(h - o.height) < 0.01) return o;
      return { ...o, width: w, height: h };
    });
  },
});

// --- Styled blocks and code listings (decision 0014) --------------------------------------------

export const textSetBlock = defineCommand({
  id: 'text.setBlock',
  title: 'Set block style',
  description: 'Show text box `id` as a styled block (`kind`: theorem, lemma, proposition, corollary, definition, example, remark, proof, algorithm; optional `title`, `heading`, fixed `number`, `numbered`), or as plain text with `block: null`.',
  args: z.object({ slide: IdSchema, id: IdSchema, block: BlockSchema.nullable() }),
  run(deck, { slide, id, block }) {
    const { object, replace } = locate(findSlide(deck, slide), id);
    if (object.type !== 'text') throw new CommandError(`"${id}" is not a text box`);
    const next = { ...object };
    if (block) next.block = block;
    else delete next.block;
    if (JSON.stringify(next) !== JSON.stringify(object)) replace(next);
  },
});

export const codeSet = defineCommand({
  id: 'code.set',
  title: 'Edit code',
  description: 'Change code listing `id`: its `source`, `language` (highlight.js name, `plaintext` for none), `fontSize` or `lineNumbers`. The box height follows the number of lines.',
  args: z.object({
    slide: IdSchema,
    id: IdSchema,
    source: z.string().optional(),
    language: z.string().min(1).optional(),
    fontSize: z.number().positive().optional(),
    lineNumbers: z.boolean().optional(),
  }),
  run(deck, { slide, id, ...props }) {
    const { object, replace } = locate(findSlide(deck, slide), id);
    if (object.type !== 'code') throw new CommandError(`"${id}" is not a code listing`);
    const next: CodeObject = { ...object };
    if (props.source !== undefined) next.source = props.source;
    if (props.language !== undefined) next.language = props.language;
    if (props.fontSize !== undefined) next.fontSize = props.fontSize;
    if (props.lineNumbers !== undefined) next.lineNumbers = props.lineNumbers;
    next.height = codeHeight(next);
    if (JSON.stringify(next) !== JSON.stringify(object)) replace(next);
  },
});

// --- Paths (decision 0015) ----------------------------------------------------------------------

export const pathSetCorners = defineCommand({
  id: 'path.setCorners',
  title: 'Round corners',
  description: 'Set the corner radius (points) of path `id` at the vertices `indices` (0-based; all vertices when omitted). 0 makes them sharp.',
  args: z.object({ slide: IdSchema, id: IdSchema, radius: z.number().nonnegative(), indices: z.array(z.number().int().nonnegative()).optional() }),
  run(deck, { slide, id, radius, indices }) {
    const { object, replace } = locate(findSlide(deck, slide), id);
    if (object.type !== 'path') throw new CommandError(`"${id}" is not a path`);
    const set = indices ? new Set(indices) : null;
    const points = object.points.map((p, i) => {
      if (set && !set.has(i)) return p;
      const { r: _old, ...rest } = p;
      return radius > 0 ? { ...rest, r: radius } : rest;
    });
    if (JSON.stringify(points) !== JSON.stringify(object.points)) replace({ ...object, points });
  },
});

export const pathSetPoints = defineCommand({
  id: 'path.setPoints',
  title: 'Edit points',
  description: 'Replace the vertices of path `id` (at least 2; each `{ x, y, r?, in?, out? }` in points, `in` and `out` being Bézier control points).',
  args: z.object({ slide: IdSchema, id: IdSchema, points: z.array(PathPointSchema).min(2) }),
  run(deck, { slide, id, points }) {
    const { object, replace } = locate(findSlide(deck, slide), id);
    if (object.type !== 'path') throw new CommandError(`"${id}" is not a path`);
    if (JSON.stringify(points) !== JSON.stringify(object.points)) replace({ ...object, points });
  },
});

export const objectConvertToPath = defineCommand({
  id: 'object.convertToPath',
  title: 'Convert to path',
  description: 'Replace the preset shapes, rectangles and ovals `ids` by paths with the same outline, look, text and id, so their points can be edited one by one.',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide, ids }) {
    const s = findSlide(deck, slide);
    for (const id of ids) {
      const { object, replace } = locate(s, id);
      if (object.type !== 'shape' && object.type !== 'rect' && object.type !== 'ellipse') throw new CommandError(`"${id}" is not a shape, rectangle or oval`);
      replace(toPathObject(object));
    }
  },
});

// --- Illustrator depth (decision 0027) ----------------------------------------------------------

/** Objects that take a gradient fill. */
const takesGradient = (o: SlideObject): o is Extract<SlideObject, { gradient?: unknown }> =>
  o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'path' || o.type === 'text';

export const shapeSetGradient = defineCommand({
  id: 'shape.setGradient',
  title: 'Gradient fill',
  description:
    'Fill shapes, paths and text boxes `ids` with a gradient (`kind` linear or radial, `angle` in degrees clockwise from left-to-right, radial `center` and `radius` as fractions of the box, `stops` of `offset` 0–1, `color` and optional `opacity`), drawn instead of their `fill`. `gradient: null` goes back to the plain fill. Other objects are skipped.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, gradient: GradientSchema.nullable() }),
  run(deck, { slide: slideId, ids, gradient }) {
    const s = findSlide(deck, slideId);
    for (const id of ids) {
      const { object, replace } = locate(s, id);
      if (!takesGradient(object)) continue;
      const { gradient: _old, ...rest } = object;
      replace((gradient ? { ...rest, gradient } : rest) as SlideObject);
    }
  },
});

/** A path standing for an area, styled like `style` (its fill, gradient, outline and text). */
function areaPath(id: string, area: Pick<PathObject, 'points' | 'contours'>, style: FillShape): PathObject {
  return {
    type: 'path',
    id,
    ...(style.name !== undefined ? { name: style.name } : {}),
    opacity: style.opacity,
    ...(style.owner ? { owner: style.owner } : {}),
    ...area,
    closed: true,
    smooth: false,
    fill: style.fill,
    ...(style.gradient ? { gradient: style.gradient } : {}),
    stroke: style.stroke,
    startArrow: 'none',
    endArrow: 'none',
    ...(style.text ? { text: style.text } : {}),
  };
}

export const pathCombine = defineCommand({
  id: 'path.combine',
  title: 'Pathfinder',
  description:
    'Combine closed shapes `ids` (rectangles, ovals, preset shapes, paths; side by side on the slide or in one group) into one path, as Illustrator\'s pathfinder does: `unite` (all of them, styled like the front one), `intersect` (where all overlap, styled like the front one), `subtract` (the back one minus the others, styled like the back one), `exclude` (where an odd number overlap). The path keeps the styling object\'s id and takes the front one\'s place. Returns `{ id }`.',
  args: z.object({ slide: IdSchema, ids: IdsSchema.refine((ids) => ids.length >= 2, 'give at least two shapes'), op: z.enum(PATHFINDER_OPS) }),
  run(deck, { slide: slideId, ids, op }) {
    const s = siblings(findSlide(deck, slideId), ids);
    const order = [...s.indices].sort((a, b) => a - b);
    const objects = order.map((i) => current(s.list[i]!) as SlideObject);
    const shapes = objects.filter(isFillShape);
    if (shapes.length !== objects.length) throw new CommandError(`pathfinder combines rectangles, ovals, preset shapes and paths only ("${objects.find((o) => !isFillShape(o))!.id}" is a ${objects.find((o) => !isFillShape(o))!.type})`);
    const area = areaToPath(combineAreas(op, shapes.map((s) => shapePolygons(s))));
    if (!area) throw new CommandError(op === 'intersect' ? 'The shapes do not all overlap, so nothing is left.' : 'Nothing is left of the shapes.');
    const style = op === 'subtract' ? shapes[0]! : shapes[shapes.length - 1]!;
    const path = areaPath(style.id, area, style);
    const top = order[order.length - 1]!;
    const gone = new Set(ids);
    const list = s.list.map((o) => current(o) as SlideObject);
    const kept = list.filter((o, i) => !gone.has(o.id) || i === top);
    kept[kept.findIndex((o) => o.id === list[top]!.id)] = path;
    s.set(kept);
    return { id: path.id };
  },
});

export const pathOutlineStroke = defineCommand({
  id: 'path.outlineStroke',
  title: 'Outline stroke',
  description:
    'Turn the outlines of objects `ids` (lines, connectors, paths, rectangles, ovals, preset shapes) into filled paths of the same look, arrowheads and dashes included. An object with a fill becomes a group of its fill and its outlined stroke. Returns `{ ids }` (the same ids).',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide: slideId, ids }) {
    const s = findSlide(deck, slideId);
    const taken = allIds(deck);
    for (const id of ids) {
      const { object: o, replace } = locate(s, id);
      const stroke = 'stroke' in o ? o.stroke : null;
      const area = outlineStrokeArea(o);
      const outline = area ? areaToPath(area) : null;
      if (!stroke || !outline) throw new CommandError(`"${id}" has no outline to convert`);
      const strokePath: PathObject = { type: 'path', id, opacity: o.opacity, ...outline, closed: true, smooth: false, fill: stroke.color, stroke: null, startArrow: 'none', endArrow: 'none' };
      const filled = isFillShape(o) && (o.fill !== 'none' || o.gradient !== undefined);
      if (!filled) {
        replace({ ...strokePath, ...(o.name !== undefined ? { name: o.name } : {}), ...(o.owner ? { owner: o.owner } : {}) });
        continue;
      }
      const base = o.type === 'path' ? o : toPathObject(o);
      replace({
        type: 'group',
        id,
        ...(o.name !== undefined ? { name: o.name } : {}),
        opacity: o.opacity,
        ...(o.owner ? { owner: o.owner } : {}),
        children: [
          { ...base, id: freshId(deck, 'fill', taken), opacity: 1, stroke: null, startArrow: 'none', endArrow: 'none' } as PathObject,
          { ...strokePath, id: freshId(deck, 'outline', taken), opacity: 1 },
        ],
      });
    }
    return { ids };
  },
});

export const textToOutlines = defineCommand({
  id: 'text.toOutlines',
  title: 'Convert text to outlines',
  description:
    'Replace object `id` (usually a text box) by the outlines of its letters: `outlines` are SVG path data in slide points (filled nonzero, as fonts are), each with its `fill` colour (the app measures them from the drawn text). A text box\'s background and border become a rectangle behind them. The result keeps the id: a path, or a group when there are several colours or a background. Returns `{ id }`.',
  args: z.object({
    slide: IdSchema,
    id: IdSchema,
    outlines: z.array(z.object({ d: z.string().min(1), fill: ColorSchema, opacity: z.number().min(0).max(1).optional() })).min(1),
  }),
  run(deck, { slide: slideId, id, outlines }) {
    const { object: o, replace } = locate(findSlide(deck, slideId), id);
    const taken = allIds(deck);
    const children: SlideObject[] = [];
    if (o.type === 'text' && (o.fill !== 'none' || o.gradient || o.stroke)) {
      children.push({ type: 'rect', id: freshId(deck, 'box', taken), opacity: 1, x: o.x, y: o.y, width: o.width, height: o.height, rotation: o.rotation, cornerRadius: 0, fill: o.fill, ...(o.gradient ? { gradient: o.gradient } : {}), stroke: o.stroke });
    }
    for (const { d, fill, opacity } of outlines) {
      const contours = svgPathToContours(d).filter((c) => c.length >= 2);
      if (!contours.length) continue;
      children.push({ type: 'path', id: freshId(deck, 'letters', taken), opacity: opacity ?? 1, points: contours[0]!, ...(contours.length > 1 ? { contours: contours.slice(1) } : {}), fillRule: 'nonzero', closed: true, smooth: false, fill, stroke: null, startArrow: 'none', endArrow: 'none' });
    }
    if (!children.length) throw new CommandError(`"${id}" has no letters to convert`);
    const keep = { ...(o.name !== undefined ? { name: o.name } : {}), ...(o.owner ? { owner: o.owner } : {}) };
    if (children.length === 1) replace({ ...children[0]!, id, opacity: o.opacity * children[0]!.opacity, ...keep } as SlideObject);
    else replace({ type: 'group', id, opacity: o.opacity, ...keep, children });
    return { id };
  },
});

export const groupSetMask = defineCommand({
  id: 'group.setMask',
  title: 'Opacity mask',
  description:
    'Make a group an opacity mask (decision 0027): its topmost child is not drawn, and the others show where it is light (`mode: luminance`, the default) or opaque (`alpha`); `invert` swaps shown and hidden. A gradient or a picture as the topmost child fades the rest. `mask: null` makes it a plain group. Replaces a clipping mask.',
  args: z.object({ slide: IdSchema, id: IdSchema, mask: z.object({ mode: z.enum(['luminance', 'alpha']).optional(), invert: z.boolean().optional() }).nullable() }),
  run(deck, { slide: slideId, id, mask }) {
    const { object, replace } = locate(findSlide(deck, slideId), id);
    if (object.type !== 'group') throw new CommandError(`"${id}" is not a group`);
    const { clip: _clip, mask: old, ...rest } = object;
    if (mask === null) return void replace(rest);
    if (object.children.length < 2) throw new CommandError(`"${id}" needs at least two objects: the topmost one is the mask`);
    replace({ ...rest, mask: { mode: mask.mode ?? old?.mode ?? 'luminance', invert: mask.invert ?? old?.invert ?? false } });
  },
});

export const objectRecolor = defineCommand({
  id: 'object.recolor',
  title: 'Recolor',
  description:
    'Replace colours in objects `ids` and everything inside them (fills, gradient stops, outlines, text and table colours): `colors` maps each colour as written (`#rrggbb` or a theme name, case ignored) to its new colour.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, colors: z.record(z.string(), ColorSchema) }),
  run(deck, { slide: slideId, ids, colors }) {
    const s = findSlide(deck, slideId);
    for (const id of ids) {
      const { object, replace } = locate(s, id);
      const next = recolorObject(object, colors);
      if (JSON.stringify(next) !== JSON.stringify(object)) replace(next);
    }
  },
});

// --- named styles and symbols (decision 0023) ---------------------------------------------------

/** A symbol's content from selected objects: a lone plain group (a detached instance) gives its children. */
function symbolContent(objects: SlideObject[]): SlideObject[] {
  const only = objects.length === 1 ? objects[0]! : null;
  const list = only?.type === 'group' && !only.clip && only.opacity === 1 ? only.children : objects;
  return list.map(({ owner: _, ...o }) => o as SlideObject);
}

/** The theme's style `name`, or an error naming the styles there are. */
function themeStyle(env: CommandEnv, name: string): ObjectStyle {
  const styles = env.theme?.styles ?? {};
  const def = styles[name];
  if (!def) {
    const names = Object.keys(styles);
    throw new CommandError(`the theme has no style "${name}"${names.length ? ` (it has ${names.map((n) => `"${n}"`).join(', ')})` : ' (it has no named styles)'}`);
  }
  return def;
}

export const objectApplyStyle = defineCommand({
  id: 'object.applyStyle',
  title: 'Apply style',
  description:
    "Link objects to the theme's named style `style` (theme.json › styles) and give them its settings; `null` unlinks them, keeping their look. A linked object follows later edits of the style; changing a setting the style controls on the object unlinks it.",
  args: z.object({ slide: IdSchema, ids: IdsSchema, style: z.string().nullable() }),
  run(deck, { slide: slideId, ids, style }, env) {
    const slide = findSlide(deck, slideId);
    const def = style === null ? null : themeStyle(env, style);
    for (const id of ids) {
      const { object, replace } = locate(slide, id);
      if (def === null || style === null) {
        if (object.namedStyle === undefined) continue;
        const { namedStyle: _, ...rest } = object;
        replace(rest as SlideObject);
      } else if (object.type !== 'group') {
        replace({ ...applyNamedStyle(object, def), namedStyle: style });
      }
    }
  },
});

export const deckSyncStyles = defineCommand({
  id: 'deck.syncStyles',
  title: 'Update styles',
  description:
    "Give every object linked to a named style the style's current settings (after the theme's styles changed). Objects linked to a style the theme does not have are left alone. Returns `{ count }`: the objects changed.",
  args: z.object({}),
  run(deck, _args, env) {
    const styles = env.theme?.styles ?? {};
    let count = 0;
    const visit = (list: Draft<SlideObject>[]) => {
      list.forEach((o, i) => {
        if (o.type === 'group') visit(o.children);
        const def = o.namedStyle === undefined ? undefined : styles[o.namedStyle];
        if (!def) return;
        const now = current(o) as SlideObject;
        if (!deviatesFrom(now, def)) return;
        list[i] = applyNamedStyle(now, def);
        count++;
      });
    };
    for (const s of deck.slides) visit(s.objects);
    return { count };
  },
});

function findSymbolDraft(deck: DeckDraft, id: string): Draft<SymbolDef> {
  const def = deck.symbols?.find((s) => s.id === id);
  if (!def) throw new CommandError(`no symbol "${id}"${deck.symbols?.length ? ` (the deck has ${deck.symbols.map((s) => `"${s.id}"`).join(', ')})` : ' (the deck has no symbols)'}`);
  return def;
}

/** A symbol id from its name (`Logo block` → `symbol-logo-block`), unused in the deck. */
function symbolId(deck: DeckDraft, name: string): string {
  const base = `symbol-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'symbol'}`;
  const taken = new Set([...allIds(deck), ...(deck.symbols ?? []).map((s) => s.id)]);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** An instance of `def` filling `frame`. */
function instanceAt(id: string, def: SymbolDef, frame: Box): SlideObject {
  return { type: 'symbol', id, opacity: 1, symbol: def.id, x: frame.x, y: frame.y, width: frame.width, height: frame.height, rotation: frame.rotation ?? 0 };
}

export const symbolCreate = defineCommand({
  id: 'symbol.create',
  title: 'Make symbol',
  description:
    'Make a symbol (a reusable object, decision 0023) from objects that sit side by side, and put an instance of it in their place. The symbol is kept in deck.json › symbols. Returns `{ symbol, id }`: the symbol\'s id and the instance\'s.',
  args: z.object({ slide: IdSchema, ids: IdsSchema, name: z.string().min(1), symbol: IdSchema.optional() }),
  run(deck, { slide: slideId, ids, name, symbol }) {
    const slide = findSlide(deck, slideId);
    const s = siblings(slide, ids);
    if (symbol !== undefined && (deck.symbols ?? []).some((d) => d.id === symbol)) throw new CommandError(`symbol "${symbol}" already exists`);
    const indices = [...s.indices].sort((a, b) => a - b);
    const objects = indices.map((i) => current(s.list[i]!) as SlideObject);
    const def: SymbolDef = { id: symbol ?? symbolId(deck, name), name, objects: symbolContent(objects) };
    (deck.symbols ??= []).push(def);
    const instance = instanceAt(freshId(deck, 'symbol'), def, symbolFrame(def));
    const moving = new Set(ids);
    const at = indices.at(-1)! - (indices.length - 1);
    const rest = s.list.map((o) => current(o) as SlideObject).filter((o) => !moving.has(o.id));
    rest.splice(at, 0, instance);
    s.set(rest);
    return { symbol: def.id, id: instance.id };
  },
});

export const symbolPlace = defineCommand({
  id: 'symbol.place',
  title: 'Insert symbol',
  description:
    'Put an instance of symbol `symbol` on slide `slide`, on top. Without `x`/`y` it is centred on the slide; without `width`/`height` it has the symbol\'s own size. Returns `{ id }`.',
  args: z.object({ slide: IdSchema, symbol: IdSchema, x: z.number().optional(), y: z.number().optional(), width: z.number().positive().optional(), height: z.number().positive().optional(), id: IdSchema.optional() }),
  run(deck, { slide: slideId, symbol, x, y, width, height, id }) {
    const slide = findSlide(deck, slideId);
    const def = current(findSymbolDraft(deck, symbol)) as SymbolDef;
    const frame = symbolFrame(def);
    const w = width ?? frame.width;
    const h = height ?? frame.height;
    if (id !== undefined) requireUnused(deck, id);
    const instance = instanceAt(id ?? freshId(deck, 'symbol'), def, {
      x: x ?? (deck.slideSize.width - w) / 2,
      y: y ?? (deck.slideSize.height - h) / 2,
      width: w,
      height: h,
      rotation: 0,
    });
    slide.objects.push(instance);
    return { id: instance.id };
  },
});

export const symbolDetach = defineCommand({
  id: 'symbol.detach',
  title: 'Detach symbol',
  description:
    'Replace symbol instances by plain objects that look the same (a group when the symbol has several), no longer updated with the symbol. The objects keep their ids in the symbol where no slide object has them, so `symbol.redefine` from them keeps instances\' replaced text. Returns `{ ids }`.',
  args: z.object({ slide: IdSchema, ids: IdsSchema }),
  run(deck, { slide: slideId, ids }) {
    const slide = findSlide(deck, slideId);
    const out: string[] = [];
    const taken = allIds(deck);
    for (const id of ids) {
      const { object, replace } = locate(slide, id);
      if (object.type !== 'symbol') throw new CommandError(`"${id}" is not a symbol instance`);
      const def = current(findSymbolDraft(deck, object.symbol)) as SymbolDef;
      const parts = copiesWithFreshIds(deck, detachedObjects(object, def), taken, true);
      const next: SlideObject =
        parts.length === 1
          ? { ...parts[0]!, ...(object.name !== undefined ? { name: object.name } : {}) }
          : { type: 'group', id: object.id, opacity: object.opacity, children: parts, ...(object.name !== undefined ? { name: object.name } : {}) };
      if (parts.length === 1 && object.opacity !== 1) next.opacity = object.opacity * next.opacity;
      replace(next);
      out.push(next.id);
    }
    return { ids: out };
  },
});

export const symbolRedefine = defineCommand({
  id: 'symbol.redefine',
  title: 'Redefine symbol',
  description:
    "Make objects that sit side by side the new content of symbol `symbol`, and put an instance in their place. Every instance updates: it keeps its box, so the new content is scaled into it. Replaced text stays for the symbol's objects that keep their ids. Returns `{ id }`: the new instance.",
  args: z.object({ slide: IdSchema, ids: IdsSchema, symbol: IdSchema }),
  run(deck, { slide: slideId, ids, symbol }) {
    const slide = findSlide(deck, slideId);
    const def = findSymbolDraft(deck, symbol);
    const s = siblings(slide, ids);
    const indices = [...s.indices].sort((a, b) => a - b);
    const objects = indices.map((i) => current(s.list[i]!) as SlideObject);
    if (objects.some((o) => [...walkObjects([o])].some((x) => x.type === 'symbol' && x.symbol === symbol))) {
      throw new CommandError(`a symbol cannot contain an instance of itself`);
    }
    def.objects = symbolContent(objects);
    const kept = new Set(symbolTextIds(current(def) as SymbolDef));
    const instance = instanceAt(freshId(deck, 'symbol'), current(def) as SymbolDef, symbolFrame(current(def) as SymbolDef));
    const moving = new Set(ids);
    const at = indices.at(-1)! - (indices.length - 1);
    const rest = s.list.map((o) => current(o) as SlideObject).filter((o) => !moving.has(o.id));
    rest.splice(at, 0, instance);
    s.set(rest);
    // Replaced text of objects the symbol no longer has goes.
    for (const sl of deck.slides) {
      for (const o of walkObjects(sl.objects as SlideObject[])) {
        if (o.type !== 'symbol' || o.symbol !== symbol || !o.text) continue;
        const d = o as Draft<SymbolInstance>;
        for (const k of Object.keys(d.text!)) if (!kept.has(k)) delete d.text![k];
        if (Object.keys(d.text!).length === 0) delete d.text;
      }
    }
    return { id: instance.id };
  },
});

export const symbolSetText = defineCommand({
  id: 'symbol.setText',
  title: 'Symbol text',
  description:
    "In symbol instance `id`, replace the text of the symbol's text box or shape `child` (its id in the symbol) by `text`: Markdown (with `$…$` math) or rich text. `null` goes back to the symbol's own text.",
  args: z.object({ slide: IdSchema, id: IdSchema, child: IdSchema, text: z.union([z.string(), RichDocSchema]).nullable() }),
  run(deck, { slide: slideId, id, child, text }) {
    const slide = findSlide(deck, slideId);
    const { object, replace } = locate(slide, id);
    if (object.type !== 'symbol') throw new CommandError(`"${id}" is not a symbol instance`);
    const def = current(findSymbolDraft(deck, object.symbol)) as SymbolDef;
    const ids = symbolTextIds(def);
    if (!ids.includes(child)) throw new CommandError(`symbol "${def.id}" has no text box or shape with text "${child}"${ids.length ? ` (it has ${ids.map((i) => `"${i}"`).join(', ')})` : ''}`);
    const own = [...walkObjects(def.objects)].find((o) => o.id === child)!;
    const ownText = own.type === 'text' ? own.content : isShapeTextHost(own) ? own.text?.content : undefined;
    const doc = text === null ? null : typeof text === 'string' ? markdownToDoc(text) : text;
    const next = { ...(object.text ?? {}) };
    if (doc === null || JSON.stringify(doc) === JSON.stringify(ownText)) delete next[child];
    else next[child] = doc;
    const { text: _, ...rest } = object;
    replace(Object.keys(next).length ? { ...rest, text: next } : rest);
  },
});

export const symbolRename = defineCommand({
  id: 'symbol.rename',
  title: 'Rename symbol',
  description: 'Rename symbol `symbol` (its id stays).',
  args: z.object({ symbol: IdSchema, name: z.string().min(1) }),
  run(deck, { symbol, name }) {
    findSymbolDraft(deck, symbol).name = name;
  },
});

export const symbolDelete = defineCommand({
  id: 'symbol.delete',
  title: 'Delete symbol',
  description: 'Delete symbol `symbol`. Refused while instances use it: detach or delete them first.',
  args: z.object({ symbol: IdSchema }),
  run(deck, { symbol }) {
    findSymbolDraft(deck, symbol);
    const n = symbolUse(deck as Deck).get(symbol) ?? 0;
    if (n) throw new CommandError(`symbol "${symbol}" is used by ${n} instance${n === 1 ? '' : 's'}: detach or delete ${n === 1 ? 'it' : 'them'} first`);
    deck.symbols = deck.symbols!.filter((s) => s.id !== symbol);
    if (deck.symbols.length === 0) delete deck.symbols;
  },
});

// --- data merge (decision 0024) -----------------------------------------------------------------

export const slideMerge = defineCommand({
  id: 'slide.merge',
  title: 'Merge data',
  description:
    "Make slide `id` a data-merge template: one child slide per row of a CSV/TSV file, its objects' `{{column}}` placeholders filled from the row (`{{#}}`: the slide's number in the merge, `{{##}}`: how many). Give the file's `text`, or `rows` (column → value records), or neither: then only the settings are saved, and the app and `combodeck apply`/`refresh` read `source` and make the slides. `source` is the file (relative to the deck folder), `key` the column naming the slides (they keep their ids when rows move), `copies` the column saying how many slides a row makes. Running it again updates the merged slides: rows gone remove theirs, new rows add slides. The template is hidden the first time. Returns `{ ids, added, removed }`.",
  args: z
    .object({
      id: IdSchema,
      text: z.string().optional(),
      rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))).optional(),
      source: z.string().min(1).optional(),
      key: z.string().min(1).nullable().optional(),
      copies: z.string().min(1).nullable().optional(),
      delimiter: z.string().length(1).optional(),
    })
    .refine((a) => a.text === undefined || a.rows === undefined, 'give `text` or `rows`, not both'),
  run(deck, { id, text, rows, source, key, copies, delimiter }) {
    const template = findSlide(deck, id);
    if (template.mergeRow) throw new CommandError(`slide "${id}" is itself a merged slide; merge into its template instead`);
    const settings: Record<string, unknown> = { ...(template.merge ? current(template.merge) : {}) };
    if (source !== undefined) settings['source'] = source;
    if (delimiter !== undefined) settings['delimiter'] = delimiter;
    if (key !== undefined) key === null ? delete settings['key'] : (settings['key'] = key);
    if (copies !== undefined) copies === null ? delete settings['copies'] : (settings['copies'] = copies);
    if (text === undefined && rows === undefined) {
      if (typeof settings['source'] !== 'string') throw new CommandError('a merge needs `source` (the data file), or the data as `text` or `rows`');
      const first = !template.merge && !deck.slides.some((s) => s.parent === id && s.mergeRow);
      template.merge = settings as Merge;
      if (first) template.hidden = true;
      const ids = deck.slides.filter((s) => s.parent === id && s.mergeRow).map((s) => s.id);
      return { ids, added: [] as string[], removed: [] as string[] };
    }
    let records: Record<string, string>[];
    let columns: string[];
    if (text !== undefined) {
      let parsed: ReturnType<typeof mergeRecords>;
      try {
        parsed = mergeRecords(text, typeof settings['source'] === 'string' ? settings['source'] : 'data.csv', typeof settings['delimiter'] === 'string' ? settings['delimiter'] : undefined);
      } catch (e) {
        throw new CommandError(e instanceof Error ? e.message : String(e));
      }
      records = parsed.rows;
      columns = parsed.columns;
    } else {
      records = rows!.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? '' : String(v)])));
      columns = [...new Set(records.flatMap((r) => Object.keys(r)))];
    }
    for (const which of ['key', 'copies'] as const) {
      const col = settings[which];
      if (typeof col === 'string' && records.length && !columns.includes(col)) {
        throw new CommandError(`the data has no column "${col}" for \`${which}\` (it has ${columns.map((c) => `"${c}"`).join(', ')})`);
      }
    }
    const first = !template.merge && !deck.slides.some((s) => s.parent === id && s.mergeRow);
    // Write only what changed, so refreshing from an unchanged file makes no undo step.
    if (typeof settings['source'] === 'string' && JSON.stringify(settings) !== JSON.stringify(template.merge ? current(template.merge) : undefined)) template.merge = settings as Merge;
    if (first) template.hidden = true;

    let plan: ReturnType<typeof mergePlan>;
    try {
      plan = mergePlan(id, records, { ...(typeof settings['key'] === 'string' ? { key: settings['key'] } : {}), ...(typeof settings['copies'] === 'string' ? { copies: settings['copies'] } : {}) });
    } catch (e) {
      throw new CommandError(e instanceof Error ? e.message : String(e));
    }
    const all = deck.slides.map((s) => current(s) as Slide);
    const merged = new Map(all.filter((s) => s.parent === id && s.mergeRow).map((s) => [s.id, s]));
    const descendantsOf = (sid: string): Slide[] => all.filter((s) => s.parent === sid).flatMap((c) => [c, ...descendantsOf(c.id)]);
    // Ids of planned slides that something else in the deck already uses get a suffix.
    const taken = new Set([...allIds(deck)].filter((x) => !merged.has(x)));
    const planned = plan.map((p) => {
      let sid = p.id;
      for (let n = 2; taken.has(sid); n++) sid = `${p.id}-m${n}`;
      taken.add(sid);
      return { ...p, id: sid };
    });
    const keep = new Set(planned.map((p) => p.id));
    const removed = [...merged.keys()].filter((sid) => !keep.has(sid));
    const moving = new Set([...merged.keys()].flatMap((sid) => [sid, ...descendantsOf(sid).map((d) => d.id)]));
    const block: Slide[] = planned.flatMap((p) => {
      const existing = merged.get(p.id);
      const slide: Slide = existing ? { ...existing, mergeRow: p.row } : { id: p.id, parent: id, objects: [], mergeRow: p.row };
      return [slide, ...(existing ? descendantsOf(p.id) : [])];
    });
    const rest = all.filter((s) => !moving.has(s.id));
    rest.splice(rest.findIndex((s) => s.id === id) + 1, 0, ...block);
    rest.forEach((s, i) => {
      if (s !== all[i] && JSON.stringify(s) !== JSON.stringify(all[i])) deck.slides[i] = s;
    });
    if (deck.slides.length > rest.length) deck.slides.splice(rest.length);
    return { ids: planned.map((p) => p.id), added: planned.filter((p) => !merged.has(p.id)).map((p) => p.id), removed };
  },
});

export const slideUnmerge = defineCommand({
  id: 'slide.unmerge',
  title: 'Remove merge',
  description: 'Stop the data merge of template slide `id`: its merged slides (and their build steps) are deleted, and the template is shown again.',
  args: z.object({ id: IdSchema }),
  run(deck, { id }) {
    const template = findSlide(deck, id);
    const gone = new Set<string>();
    const mark = (sid: string) => {
      gone.add(sid);
      for (const c of deck.slides.filter((s) => s.parent === sid)) mark(c.id);
    };
    for (const s of deck.slides.filter((x) => x.parent === id && x.mergeRow)) mark(s.id);
    deck.slides = deck.slides.filter((s) => !gone.has(s.id));
    delete template.merge;
    delete template.hidden;
  },
});

export const BUILTIN_COMMANDS = [
  deckSetTitle,
  deckSetUnits,
  deckSetCiteStyle,
  deckSetFooter,
  slideSetFooter,
  deckSetSlideSize,
  deckSetMacros,
  deckSetTheme,
  deckSetValues,
  slideAdd,
  layoutSave,
  layoutRename,
  layoutDelete,
  slideDuplicate,
  slideDelete,
  slideMove,
  slideSetParent,
  slidePromote,
  slideDemote,
  slideSetHidden,
  slideSetSection,
  slideRename,
  slideSetNotes,
  slideAddMarkdown,
  slideHideInherited,
  slideRestyle,
  slideFillPlaceholder,
  objectAdd,
  objectDelete,
  objectUpdate,
  objectMove,
  objectSetFrame,
  objectScale,
  objectRotate,
  objectFlip,
  objectOrder,
  objectGroup,
  objectUngroup,
  objectAlign,
  objectDistribute,
  textReplace,
  textSetStyle,
  textSetList,
  imageFreeze,
  imageSetSource,
  imageMakeStatic,
  imageSetMedia,
  imageCrop,
  groupSetClip,
  groupSetMask,
  shapeSetGradient,
  pathCombine,
  pathOutlineStroke,
  textToOutlines,
  objectRecolor,
  objectReorder,
  objectSetFlags,
  deckSetGuides,
  deckSetGrid,
  deckSetNudge,
  tableSetCell,
  tableInsertRows,
  tableDeleteRows,
  tableInsertColumns,
  tableDeleteColumns,
  tableMerge,
  tableSplit,
  tableSetColumns,
  tableSetRows,
  tableSetCells,
  tableSetStyle,
  tableRefresh,
  latexSetSource,
  latexFitRender,
  latexSetFloat,
  textSetBlock,
  codeSet,
  pathSetCorners,
  pathSetPoints,
  objectConvertToPath,
  objectDuplicate,
  objectRepeat,
  objectApplyStyle,
  deckSyncStyles,
  symbolCreate,
  symbolPlace,
  symbolDetach,
  symbolRedefine,
  symbolSetText,
  symbolRename,
  symbolDelete,
  slideMerge,
  slideUnmerge,
] as const;

/** A registry holding every built-in command. */
export function createRegistry(): CommandRegistry {
  const registry = new CommandRegistry();
  for (const command of BUILTIN_COMMANDS) registry.register<unknown, unknown>(command);
  for (const command of REVIEW_COMMANDS) registry.register<unknown, unknown>(command);
  registry.addDerivation((deck) => rerouteConnectors(deck as Deck));
  registry.addDerivation(keepNamedStyles);
  return registry;
}
