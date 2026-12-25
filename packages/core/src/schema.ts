import { z } from 'zod';
import { ColorSchema } from './theme.ts';
import { UNITS } from './units.ts';

/** Format version of the deck bundle. Bump on breaking changes and add a migration. */
export const DECK_FORMAT_VERSION = 1;

/**
 * Ids are stable and file-name safe: slide ids name their file (`slides/<id>.json`),
 * object ids are how scripts and LLMs address objects.
 */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
export const IdSchema = z
  .string()
  .regex(ID_PATTERN, 'ids use letters, digits, "-" and "_", starting with a letter or digit');

/** Slide size in points. */
export const SlideSizeSchema = z.strictObject({
  width: z.number().positive(),
  height: z.number().positive(),
});
export type SlideSize = z.infer<typeof SlideSizeSchema>;

/** PowerPoint-compatible presets: 13.333 × 7.5 in and 10 × 7.5 in. */
export const SLIDE_SIZE_PRESETS = {
  '16:9': { width: 960, height: 540 },
  '4:3': { width: 720, height: 540 },
} as const satisfies Record<string, SlideSize>;

/** Dash presets scale with the stroke width (like PowerPoint); an array gives exact lengths in pt. */
export const DASH_PRESETS = ['solid', 'dash', 'dot', 'dashDot', 'longDash'] as const;
export type DashPreset = (typeof DASH_PRESETS)[number];
export const LINE_CAPS = ['butt', 'round', 'square'] as const;
export const LINE_JOINS = ['miter', 'round', 'bevel'] as const;

export const StrokeSchema = z.strictObject({
  /** `#rrggbb`, or a theme colour name such as `accent1` (decision 0011). */
  color: ColorSchema,
  /** Width in points. */
  width: z.number().nonnegative(),
  /** A preset, or an explicit on/off pattern in points (e.g. `[3, 2]`). */
  dash: z.union([z.enum(DASH_PRESETS), z.array(z.number().nonnegative()).min(2)]).default('solid'),
  cap: z.enum(LINE_CAPS).default('butt'),
  join: z.enum(LINE_JOINS).default('miter'),
});
export type Stroke = z.infer<typeof StrokeSchema>;

/** Dash pattern in points for SVG/PDF, or undefined for a solid line. */
export function dashArray(stroke: Stroke): number[] | undefined {
  const w = Math.max(stroke.width, 0.25);
  if (Array.isArray(stroke.dash)) return stroke.dash;
  switch (stroke.dash) {
    case 'solid':
      return undefined;
    case 'dash':
      return [4 * w, 3 * w];
    case 'dot':
      return [w, w];
    case 'dashDot':
      return [4 * w, 3 * w, w, 3 * w];
    case 'longDash':
      return [8 * w, 3 * w];
  }
}

/** A colour (literal or theme name), or `none`. */
export const FillSchema = z.union([z.literal('none'), ColorSchema]);
export type Fill = z.infer<typeof FillSchema>;

const common = {
  id: IdSchema,
  /** Optional human-readable name (shown in the layers panel, usable by scripts). */
  name: z.string().optional(),
  /** Object opacity, 0–1. */
  opacity: z.number().min(0).max(1).default(1),
};

/**
 * Box geometry: in points, top-left origin, y down. `rotation` is in degrees, clockwise, about the
 * box center; `x`, `y`, `width`, `height` describe the box before rotation.
 */
const box = {
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  rotation: z.number().default(0),
};

export const ARROWHEADS = ['none', 'triangle', 'open', 'circle'] as const;
export type Arrowhead = (typeof ARROWHEADS)[number];

/** A straight line from (x1, y1) to (x2, y2), with optional arrowheads at either end. */
export const LineSchema = z.strictObject({
  type: z.literal('line'),
  ...common,
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  stroke: StrokeSchema.default({ color: 'text', width: 1.5, dash: 'solid', cap: 'butt', join: 'miter' }),
  startArrow: z.enum(ARROWHEADS).default('none'),
  endArrow: z.enum(ARROWHEADS).default('none'),
});
export type Line = z.infer<typeof LineSchema>;

// --- rich text ---------------------------------------------------------------------------------

/**
 * Rich text is a ProseMirror/TipTap JSON document: `{ type: 'doc', content: [...] }` with nodes
 * `paragraph`, `heading` (attrs.level), `bulletList` / `orderedList` (attrs.indent, attrs.hanging
 * in pt), `listItem`, `text` (with `marks`), `hardBreak`, `inlineMath` and `displayMath`
 * (attrs.latex), and `field` (attrs.kind: `slideNumber`, `slideCount` or `title`, filled in when
 * drawn). Marks: `bold`, `italic`, `underline`, `strike`, `code`, `subscript`,
 * `superscript`, `textStyle` (attrs.color, attrs.fontSize like "24pt", attrs.fontFamily).
 * Validation here is structural; the editor's schema decides what it can show.
 */
export interface RichMark {
  type: string;
  attrs?: Record<string, unknown> | undefined;
}
export interface RichNode {
  type: string;
  attrs?: Record<string, unknown> | undefined;
  content?: RichNode[] | undefined;
  marks?: RichMark[] | undefined;
  text?: string | undefined;
}

export const RichMarkSchema = z.strictObject({
  type: z.string().min(1),
  attrs: z.record(z.string(), z.unknown()).optional(),
});

export const RichNodeSchema: z.ZodType<RichNode, unknown> = z.lazy(() =>
  z.strictObject({
    type: z.string().min(1),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(RichNodeSchema).optional(),
    marks: z.array(RichMarkSchema).optional(),
    text: z.string().optional(),
  }),
);

export const RichDocSchema = z
  .strictObject({
    type: z.literal('doc'),
    content: z.array(RichNodeSchema).min(1),
  })
  .default({ type: 'doc', content: [{ type: 'paragraph' }] });
export type RichDoc = z.infer<typeof RichDocSchema>;

export const TEXT_ALIGNS = ['left', 'center', 'right', 'justify'] as const;
export const VERTICAL_ALIGNS = ['top', 'middle', 'bottom'] as const;

/** Box-level text defaults; marks in the content override them per run. */
export const TextStyleSchema = z.strictObject({
  /** A family name, or a theme font role: `body`, `heading` or `mono`. */
  fontFamily: z.string().min(1).default('body'),
  /** Points. */
  fontSize: z.number().positive().default(20),
  color: ColorSchema.default('text'),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  align: z.enum(TEXT_ALIGNS).default('left'),
  /** Multiple of the font size. */
  lineHeight: z.number().positive().default(1.2),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;
export const DEFAULT_TEXT_STYLE: TextStyle = TextStyleSchema.parse({});

/** Insets between the box edge and the text, in points (PowerPoint's defaults). */
export const PaddingSchema = z.strictObject({
  top: z.number().nonnegative(),
  right: z.number().nonnegative(),
  bottom: z.number().nonnegative(),
  left: z.number().nonnegative(),
});

/** A text box: rich text in a box. With `autoHeight` the box grows with its text. */
export const TextSchema = z.strictObject({
  type: z.literal('text'),
  ...common,
  ...box,
  autoHeight: z.boolean().default(true),
  verticalAlign: z.enum(VERTICAL_ALIGNS).default('top'),
  padding: PaddingSchema.default({ top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }),
  fill: FillSchema.default('none'),
  stroke: StrokeSchema.nullable().default(null),
  style: TextStyleSchema.default(DEFAULT_TEXT_STYLE),
  content: RichDocSchema,
  /**
   * Placeholder prompt (e.g. "Click to add title"), shown in the editor while the box is empty and
   * never in a show or export. On a master, slides that inherit it fill it in (decision 0012).
   */
  placeholder: z.string().min(1).optional(),
});
export type TextBox = z.infer<typeof TextSchema>;

/**
 * Text inside a rectangle or oval, as in PowerPoint: centred both ways by default. In an oval the
 * text area is the inscribed rectangle. The shape keeps its size (no auto-fit).
 */
export const ShapeTextSchema = z.strictObject({
  content: RichDocSchema,
  style: TextStyleSchema.default({ ...DEFAULT_TEXT_STYLE, align: 'center' }),
  verticalAlign: z.enum(VERTICAL_ALIGNS).default('middle'),
  padding: PaddingSchema.default({ top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }),
});
export type ShapeText = z.infer<typeof ShapeTextSchema>;

export const RectSchema = z.strictObject({
  type: z.literal('rect'),
  ...common,
  ...box,
  /** Corner radius in points (clamped to half the shorter side when drawn). */
  cornerRadius: z.number().nonnegative().default(0),
  /** Fill colour (literal or theme name), or `none`. */
  fill: FillSchema.default('light'),
  /** Outline, or `null` for none. Centered on the edge. */
  stroke: StrokeSchema.nullable().default(null),
  /** Text inside the shape. */
  text: ShapeTextSchema.optional(),
});
export type Rect = z.infer<typeof RectSchema>;

export const EllipseSchema = z.strictObject({
  type: z.literal('ellipse'),
  ...common,
  ...box,
  fill: FillSchema.default('light'),
  stroke: StrokeSchema.nullable().default(null),
  /** Text inside the oval (laid out in its inscribed rectangle). */
  text: ShapeTextSchema.optional(),
});
export type Ellipse = z.infer<typeof EllipseSchema>;

/** How a picture fills its box. `contain`: as large as fits, aspect kept, centered (SCOPE §6.9). */
export const IMAGE_FITS = ['contain'] as const;

/** The file a live picture follows (SCOPE §6.9). */
export const LiveSourceSchema = z.strictObject({
  /** Source file: relative to the deck folder (forward slashes), or absolute. */
  path: z.string().min(1),
  /** Stop following the file and keep showing the snapshot. */
  frozen: z.boolean().default(false),
});
export type LiveSource = z.infer<typeof LiveSourceSchema>;

/**
 * A picture. Static: `src` is a file inside the bundle (`assets/…`). Live: `live.path` is the file
 * it follows; its last good render is kept at `snapshots/<id>.<ext>` so the deck opens anywhere.
 */
export const ImageSchema = z
  .strictObject({
    type: z.literal('image'),
    ...common,
    ...box,
    src: z.string().min(1).optional(),
    live: LiveSourceSchema.optional(),
    fit: z.enum(IMAGE_FITS).default('contain'),
  })
  .refine((o) => (o.src === undefined) !== (o.live === undefined), 'a picture has either `src` (static) or `live` (live), not both');
export type ImageObject = z.infer<typeof ImageSchema>;

/** Objects with a box (x, y, width, height, rotation). */
export type BoxObject = Rect | Ellipse | TextBox | ImageObject;

/**
 * A group: its children move, scale and rotate together. Children keep slide coordinates; the
 * group has no box of its own (its frame is the bounds of its children).
 */
export interface Group {
  type: 'group';
  id: string;
  name?: string | undefined;
  opacity: number;
  children: SlideObject[];
}

export type SlideObject = Rect | Ellipse | TextBox | ImageObject | Line | Group;
export type SlideObjectType = SlideObject['type'];

export const GroupSchema = z.strictObject({
  type: z.literal('group'),
  ...common,
  /** Children in z-order, back to front. */
  get children(): z.ZodArray<z.ZodType<SlideObject, unknown>> {
    return z.array(SlideObjectSchema).min(1);
  },
});

/** Every kind of slide object. */
export const SlideObjectSchema: z.ZodType<SlideObject, unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [RectSchema, EllipseSchema, TextSchema, ImageSchema, LineSchema, GroupSchema]),
);

export function isBoxObject(o: SlideObject): o is BoxObject {
  return o.type === 'rect' || o.type === 'ellipse' || o.type === 'text' || o.type === 'image';
}

/** Depth-first walk over objects and their group children. */
export function* walkObjects(objects: readonly SlideObject[]): Generator<SlideObject> {
  for (const o of objects) {
    yield o;
    if (o.type === 'group') yield* walkObjects(o.children);
  }
}

export const SlideSchema = z
  .strictObject({
    id: IdSchema,
    /** Parent slide whose objects show underneath as a locked base layer (decision 0012). */
    parent: IdSchema.optional(),
    /** Not presented or exported: a master that other slides inherit from. */
    hidden: z.boolean().optional(),
    /** Inherited objects (by id) this slide does not show, nor pass on to its children. */
    hide: z.array(IdSchema).optional(),
    /** Objects in z-order, back to front. */
    objects: z.array(SlideObjectSchema).default([]),
  })
  .superRefine((slide, ctx) => {
    const seen = new Set<string>();
    for (const o of walkObjects(slide.objects)) {
      if (seen.has(o.id)) {
        ctx.addIssue({ code: 'custom', path: ['objects'], message: `duplicate object id "${o.id}"` });
      }
      seen.add(o.id);
    }
  });
export type Slide = z.infer<typeof SlideSchema>;

export const MacrosSchema = z.record(
  z.string().regex(/^[A-Za-z]+$/, 'macro names are letters only'),
  z.union([z.string(), z.tuple([z.string(), z.number().int().min(1).max(9)])]),
);
export type Macros = z.infer<typeof MacrosSchema>;

/** Deck-wide settings (everything in `deck.json` except the slide order). */
const deckSettings = {
  format: z.literal('combodeck'),
  version: z.literal(DECK_FORMAT_VERSION),
  title: z.string().default('Untitled deck'),
  /** Unit shown in the UI. Storage is always points. */
  units: z.enum(UNITS).default('in'),
  slideSize: SlideSizeSchema.default({ ...SLIDE_SIZE_PRESETS['16:9'] }),
  /**
   * TeX macros for every equation in the deck, MathJax style: `{ "R": "\\mathbb{R}" }` or, with
   * arguments, `{ "norm": ["\\left\\lVert #1 \\right\\rVert", 1] }`.
   */
  macros: MacrosSchema.default({}),
  /**
   * Theme file (decision 0011): relative to the deck folder (forward slashes), or absolute;
   * usually shared by the project, e.g. `../theme.json`. Without one, the built-in theme applies.
   */
  theme: z.string().min(1).optional(),
};

/** The in-memory document: settings plus the slides themselves, in presentation order. */
export const DeckSchema = z.strictObject({
  ...deckSettings,
  slides: z.array(SlideSchema),
});
export type Deck = z.infer<typeof DeckSchema>;

/** `deck.json` on disk: settings plus the slide order as a list of slide ids. */
export const DeckFileSchema = z
  .strictObject({
    ...deckSettings,
    slides: z.array(IdSchema),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.slides.forEach((id, i) => {
      if (seen.has(id)) {
        ctx.addIssue({ code: 'custom', path: ['slides', i], message: `slide "${id}" listed twice` });
      }
      seen.add(id);
    });
  });
export type DeckFile = z.infer<typeof DeckFileSchema>;

export function newId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
}

/** A new deck with one empty 16:9 slide. */
export function createDeck(title = 'Untitled deck'): Deck {
  return {
    format: 'combodeck',
    version: DECK_FORMAT_VERSION,
    title,
    units: 'in',
    slideSize: { ...SLIDE_SIZE_PRESETS['16:9'] },
    macros: {},
    slides: [{ id: newId('slide'), objects: [] }],
  };
}

/** Every object id in the deck, for generating fresh ones. */
export function objectIds(deck: Deck): Set<string> {
  const ids = new Set<string>();
  for (const s of deck.slides) for (const o of walkObjects(s.objects)) ids.add(o.id);
  return ids;
}
