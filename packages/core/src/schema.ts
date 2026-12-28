import { z } from 'zod';
import { BLOCK_KINDS, ColorSchema, DASH_PRESETS, HexColorSchema, LINE_CAPS, LINE_JOINS, STYLE_NAME, TEXT_ALIGNS, ThemeSchema } from './theme.ts';

// Defined in theme.ts (named styles use them); re-exported here, where they belong.
export { BLOCK_KINDS, DASH_PRESETS, LINE_CAPS, LINE_JOINS, TEXT_ALIGNS };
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
  '16:10': { width: 960, height: 600 },
  A4: { width: (297 * 72) / 25.4, height: (210 * 72) / 25.4 },
  letter: { width: 11 * 72, height: 8.5 * 72 },
  // A poker-size playing card, portrait.
  card: { width: 2.5 * 72, height: 3.5 * 72 },
  // Posters (SCOPE §6.6): ISO A0/A1 portrait, US 48×36 in and 36×24 in landscape.
  A0: { width: (841 * 72) / 25.4, height: (1189 * 72) / 25.4 },
  A1: { width: (594 * 72) / 25.4, height: (841 * 72) / 25.4 },
  '48x36in': { width: 48 * 72, height: 36 * 72 },
  '36x24in': { width: 36 * 72, height: 24 * 72 },
} as const satisfies Record<string, SlideSize>;

/** Names for the size presets, as menus show them. */
export const SLIDE_SIZE_LABELS: Record<keyof typeof SLIDE_SIZE_PRESETS, string> = {
  '16:9': 'Widescreen (16:9)',
  '4:3': 'Standard (4:3)',
  '16:10': 'Widescreen (16:10)',
  A4: 'A4 paper, landscape (297 × 210 mm)',
  letter: 'US Letter paper, landscape (11 × 8.5 in)',
  card: 'Playing card, portrait (2.5 × 3.5 in)',
  A0: 'Poster A0 (841 × 1189 mm)',
  A1: 'Poster A1 (594 × 841 mm)',
  '48x36in': 'Poster 48 × 36 in',
  '36x24in': 'Poster 36 × 24 in',
};

/** A colour (literal or theme name), or `none`. */
export const FillSchema = z.union([z.literal('none'), ColorSchema]);
export type Fill = z.infer<typeof FillSchema>;

/** One colour of a gradient: where it sits along the gradient (0–1) and how opaque it is. */
export const GradientStopSchema = z.strictObject({
  offset: z.number().min(0).max(1),
  color: ColorSchema,
  opacity: z.number().min(0).max(1).optional(),
});
export type GradientStop = z.infer<typeof GradientStopSchema>;

/**
 * A gradient fill (decision 0027), drawn instead of `fill` where it is set. `linear` runs across
 * the object at `angle` degrees (0: left to right, 90: top to bottom, clockwise), from edge to
 * edge. `radial` spreads from `center` (fractions of the box) to `radius` (a fraction of the
 * box's width and height, so 0.5 reaches the middle of each edge). Theme colours work in stops.
 */
export const GradientSchema = z.strictObject({
  kind: z.enum(['linear', 'radial']).default('linear'),
  angle: z.number().default(0),
  center: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  radius: z.number().positive().optional(),
  stops: z.array(GradientStopSchema).min(2),
});
export type Gradient = z.infer<typeof GradientSchema>;

/** Dash presets scale with the stroke width (like PowerPoint); an array gives exact lengths in pt. */
export type DashPreset = (typeof DASH_PRESETS)[number];

export const StrokeSchema = z.strictObject({
  /** `#rrggbb`, or a theme colour name such as `accent1` (decision 0011). */
  color: ColorSchema,
  /** Width in points. */
  width: z.number().nonnegative(),
  /** A preset, or an explicit on/off pattern in points (e.g. `[3, 2]`). */
  dash: z.union([z.enum(DASH_PRESETS), z.array(z.number().nonnegative()).min(2)]).default('solid'),
  cap: z.enum(LINE_CAPS).default('butt'),
  join: z.enum(LINE_JOINS).default('miter'),
  /** How opaque the line is, 0–1 (absent: 1). */
  opacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `color` (filled shapes and paths; panel review). */
  gradient: GradientSchema.optional(),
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

const common = {
  id: IdSchema,
  /** Optional human-readable name (shown in the layers panel, usable by scripts). */
  name: z.string().optional(),
  /** Object opacity, 0–1. */
  opacity: z.number().min(0).max(1).default(1),
  /** Not drawn anywhere (editor, show, export); listed in the layers panel (decision 0016). */
  hidden: z.boolean().optional(),
  /** Locked against selecting and moving on the canvas; the layers panel can still select it. */
  locked: z.boolean().optional(),
  /** Drawn behind what the slide inherits from its parent slide, not in front of it (decision 0039). */
  behindParent: z.boolean().optional(),
  /** Text drawn in the theme's `alert` colour (else `accent2`), like beamer's `\alert` (decision 0021). */
  alert: z.boolean().optional(),
  /** `human`: scripts and agents (CLI `apply`, local API, MCP) may not change or delete it. */
  owner: z.literal('human').optional(),
  /**
   * The theme's named style this object follows (decision 0023): editing the style in the theme
   * restyles the object; changing a setting the style controls unlinks it.
   */
  namedStyle: z.string().regex(STYLE_NAME).optional(),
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

/**
 * A mirror image (decision 0038): the object is flipped in its own box before it is rotated, across
 * the box's vertical center line (`flipH`) or its horizontal one (`flipV`). Text inside is not
 * mirrored. Absent means not flipped.
 */
const flips = {
  flipH: z.boolean().optional(),
  flipV: z.boolean().optional(),
};

/** The object kinds that keep a flip as a setting (others are mirrored by moving their points). */
export const FLIPPABLE_TYPES = ['rect', 'ellipse', 'shape', 'image', 'symbol'] as const;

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
  /** The arrowheads' size, as a multiple of the usual size for the line's width (1). */
  arrowSize: z.number().positive().optional(),
});
export type Line = z.infer<typeof LineSchema>;

const ControlPointSchema = z.strictObject({ x: z.number(), y: z.number() });

/**
 * A vertex of a path, in points; `r` rounds the corner there (decision 0015). `in` and `out` are
 * Bézier control points (decision 0019): the segment from a point to the next is a cubic curve
 * when the first has `out` or the next has `in`; otherwise it is straight.
 */
export const PathPointSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  /** Corner radius in points (sharp when absent or 0). Ignored on a smooth path, at open ends and next to curves. */
  r: z.number().nonnegative().optional(),
  /** Control point of the curve arriving at this point. */
  in: ControlPointSchema.optional(),
  /** Control point of the curve leaving this point. */
  out: ControlPointSchema.optional(),
});
export type PathPoint = z.infer<typeof PathPointSchema>;

export const ANCHORS = ['top', 'right', 'bottom', 'left', 'center'] as const;
export type Anchor = (typeof ANCHORS)[number];

/** Where a connector end is attached: an object on the same slide and a point of its frame. */
export const ConnectorEndSchema = z.strictObject({ object: z.string().min(1), anchor: z.enum(ANCHORS).default('center') });
export type ConnectorEnd = z.infer<typeof ConnectorEndSchema>;

/**
 * A connector (decision 0015): a line from `from` to `to` that follows the objects it is attached to.
 * `points` is the current route (kept up to date by every command); an end that is not attached
 * stays where its point is. `elbow` routes with horizontal and vertical segments only.
 */
export const ConnectorSchema = z.strictObject({
  type: z.literal('connector'),
  ...common,
  from: ConnectorEndSchema.optional(),
  to: ConnectorEndSchema.optional(),
  routing: z.enum(['straight', 'elbow']).default('straight'),
  points: z.array(z.strictObject({ x: z.number(), y: z.number() })).min(2),
  stroke: StrokeSchema.default({ color: 'text', width: 1.5, dash: 'solid', cap: 'butt', join: 'miter' }),
  startArrow: z.enum(ARROWHEADS).default('none'),
  endArrow: z.enum(ARROWHEADS).default('triangle'),
  /** The arrowheads' size, as a multiple of the usual size for the line's width (1). */
  arrowSize: z.number().positive().optional(),
});
export type ConnectorObject = z.infer<typeof ConnectorSchema>;

// --- rich text ---------------------------------------------------------------------------------

/**
 * Rich text is a ProseMirror/TipTap JSON document: `{ type: 'doc', content: [...] }` with nodes
 * `paragraph`, `heading` (attrs.level), `bulletList` / `orderedList` (attrs.indent, attrs.hanging
 * in pt), `listItem`, `text` (with `marks`), `hardBreak`, `inlineMath` and `displayMath`
 * (attrs.latex), and `field` (attrs.kind: `slideNumber`, `slideCount` or `title`, filled in when
 * drawn). Marks: `bold`, `italic`, `underline`, `strike`, `code`, `subscript`,
 * `superscript`, `textStyle` (attrs.color, attrs.colorOpacity 0–1, attrs.fontSize like "24pt", attrs.fontFamily).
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

/** A rich-text document; `RichDocSchema` fills in an empty one when it is left out. */
export const RichDocValueSchema = z.strictObject({
  type: z.literal('doc'),
  content: z.array(RichNodeSchema).min(1),
});
export const RichDocSchema = RichDocValueSchema.default({ type: 'doc', content: [{ type: 'paragraph' }] });
export type RichDoc = z.infer<typeof RichDocSchema>;

export const VERTICAL_ALIGNS = ['top', 'middle', 'bottom'] as const;

/** Box-level text defaults; marks in the content override them per run. */
export const TextStyleSchema = z.strictObject({
  /** A family name, or a theme font role: `body`, `heading` or `mono`. */
  fontFamily: z.string().min(1).default('body'),
  /** Points. */
  fontSize: z.number().positive().default(20),
  color: ColorSchema.default('text'),
  /** How opaque the text is, 0–1 (absent: opaque); runs may set their own (textStyle attrs.colorOpacity). */
  colorOpacity: z.number().min(0).max(1).optional(),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  align: z.enum(TEXT_ALIGNS).default('left'),
  /** Multiple of the font size. */
  lineHeight: z.number().positive().default(1.2),
  /** Points of space above and below each paragraph (and list item), as in PowerPoint's Paragraph dialog. */
  spaceBefore: z.number().nonnegative().optional(),
  spaceAfter: z.number().nonnegative().optional(),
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

/** Styled block kinds (decision 0014): theorem-like blocks share one counter; algorithms have their own. */
export type BlockKind = (typeof BLOCK_KINDS)[number];

/**
 * A text box shown as a styled block: a heading such as "Theorem 2 (Title)." above its text,
 * numbered in deck order unless `number` fixes it (to match the paper) or `numbered` is false.
 */
export const BlockSchema = z.strictObject({
  kind: z.enum(BLOCK_KINDS),
  /** Shown after the name and number, in parentheses (for an algorithm, after them). */
  title: z.string().min(1).optional(),
  /** Replaces the kind's name, e.g. "Conjecture" on a theorem-like block. */
  heading: z.string().min(1).optional(),
  /** A fixed number, e.g. "3.2"; otherwise the next one in deck order. */
  number: z.string().min(1).optional(),
  numbered: z.boolean().default(true),
});
export type Block = z.infer<typeof BlockSchema>;

/**
 * Fitting text to a fixed-size box (decision 0020): `shrink` makes the text smaller when it would
 * overflow, `fit` sizes it up or down to fill the box. The editor computes the scale.
 */
export const AUTOFITS = ['shrink', 'fit'] as const;
export type Autofit = (typeof AUTOFITS)[number];
const fitting = {
  autofit: z.enum(AUTOFITS).optional(),
  /** The text scale the editor computed for `autofit` (1: as styled). Stored, so exports need no layout pass. */
  fontScale: z.number().min(0.05).max(10).optional(),
};

/** A text box: rich text in a box. With `autoHeight` the box grows with its text. */
export const TextSchema = z.strictObject({
  type: z.literal('text'),
  ...common,
  ...box,
  autoHeight: z.boolean().default(true),
  verticalAlign: z.enum(VERTICAL_ALIGNS).default('top'),
  padding: PaddingSchema.default({ top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }),
  /** Used when `autoHeight` is false. */
  ...fitting,
  fill: FillSchema.default('none'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `fill` (decision 0027). */
  gradient: GradientSchema.optional(),
  stroke: StrokeSchema.nullable().default(null),
  style: TextStyleSchema.default(DEFAULT_TEXT_STYLE),
  content: RichDocSchema,
  /**
   * Placeholder prompt (e.g. "Click to add title"), shown in the editor while the box is empty and
   * never in a show or export. On a master, slides that inherit it fill it in (decision 0012).
   */
  placeholder: z.string().min(1).optional(),
  /** Show the box as a theorem, proof, algorithm… block (decision 0014). */
  block: BlockSchema.optional(),
});
export type TextBox = z.infer<typeof TextSchema>;

/**
 * Text inside a rectangle, oval or closed path, as in PowerPoint: centred both ways by default. In an oval the
 * text area is the inscribed rectangle. The shape keeps its size; `autofit` can scale the text.
 */
export const ShapeTextSchema = z.strictObject({
  content: RichDocSchema,
  style: TextStyleSchema.default({ ...DEFAULT_TEXT_STYLE, align: 'center' }),
  verticalAlign: z.enum(VERTICAL_ALIGNS).default('middle'),
  padding: PaddingSchema.default({ top: 3.6, right: 7.2, bottom: 3.6, left: 7.2 }),
  ...fitting,
});
export type ShapeText = z.infer<typeof ShapeTextSchema>;

/**
 * A polygon, polyline or freehand stroke through `points` (slide coordinates, like a line's ends):
 * `closed` joins the last point to the first, `smooth` draws a curve through the points instead of
 * straight segments. Open paths may carry arrowheads.
 */
export const PathSchema = z.strictObject({
  type: z.literal('path'),
  ...common,
  points: z.array(PathPointSchema).min(2),
  closed: z.boolean().default(true),
  smooth: z.boolean().default(false),
  /**
   * More closed outlines of the same path (decision 0027): holes and islands, as pathfinder
   * results and letters converted to outlines have. Filled with the even-odd rule, so an outline
   * inside another is a hole. Only a closed, unsmoothed path has them.
   */
  contours: z.array(z.array(PathPointSchema).min(2)).optional(),
  /**
   * How the outlines fill: `evenodd` (absent: an outline inside another is a hole) or `nonzero`
   * (outlines running the same way add up, as in fonts: letters converted to outlines use it).
   */
  fillRule: z.enum(['evenodd', 'nonzero']).optional(),
  fill: FillSchema.default('none'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `fill` (decision 0027). */
  gradient: GradientSchema.optional(),
  stroke: StrokeSchema.nullable().default({ color: 'text', width: 1.5, dash: 'solid', cap: 'round', join: 'round' }),
  startArrow: z.enum(ARROWHEADS).default('none'),
  endArrow: z.enum(ARROWHEADS).default('none'),
  /** The arrowheads' size, as a multiple of the usual size for the line's width (1). */
  arrowSize: z.number().positive().optional(),
  /** Text inside a closed path, laid out in its bounding box (open paths ignore it). */
  text: ShapeTextSchema.optional(),
});
export type PathObject = z.infer<typeof PathSchema>;

export const RectSchema = z.strictObject({
  type: z.literal('rect'),
  ...common,
  ...box,
  ...flips,
  /** Corner radius in points (clamped to half the shorter side when drawn). */
  cornerRadius: z.number().nonnegative().default(0),
  /** Fill colour (literal or theme name), or `none`. */
  fill: FillSchema.default('light'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `fill` (decision 0027). */
  gradient: GradientSchema.optional(),
  /** Outline, or `null` for none. Centered on the edge. */
  stroke: StrokeSchema.nullable().default(null),
  /** Text inside the shape. */
  text: ShapeTextSchema.optional(),
});
export type Rect = z.infer<typeof RectSchema>;

/** Preset shapes (decision 0019). */
export const SHAPE_KINDS = ['blockArrow', 'polygon', 'star'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const ARROW_DIRECTIONS = ['right', 'left', 'up', 'down'] as const;
export type ArrowDirection = (typeof ARROW_DIRECTIONS)[number];

/**
 * A preset shape drawn in its box and adjusted by a few numbers, like PowerPoint's shapes
 * (decision 0019): a block arrow, a regular polygon or a star. Settings that do not apply to the
 * kind are ignored; absent ones take the defaults below. `object.convertToPath` turns the shape
 * into a path whose points can be edited.
 */
export const ShapeSchema = z.strictObject({
  type: z.literal('shape'),
  ...common,
  ...box,
  ...flips,
  kind: z.enum(SHAPE_KINDS),
  /** Block arrow: the way the head points (default `right`). */
  direction: z.enum(ARROW_DIRECTIONS).optional(),
  /** Polygon: the number of sides (default 6). Star: the number of points (default 5). */
  sides: z.number().int().min(3).max(64).optional(),
  /** Block arrow: the shaft's thickness as a share of the arrow's thickness, 0–1 (default 0.5). */
  shaft: z.number().min(0).max(1).optional(),
  /**
   * Block arrow: the head's length as a multiple of the arrow's thickness (default 0.5), so a
   * longer arrow keeps its head. The head never takes more than the arrow's length.
   */
  head: z.number().nonnegative().optional(),
  /** Star: the inner radius as a share of the outer radius, 0–1 (default 0.5). */
  inner: z.number().min(0).max(1).optional(),
  /**
   * Polygon and star: keep the shape regular (default true), so the app keeps the box in the
   * shape's natural proportions when it is drawn, resized or given more sides. `false` lets the
   * shape stretch to any box.
   */
  regular: z.boolean().optional(),
  /** Corner radius in points, on every corner (limited by the edges). */
  cornerRadius: z.number().nonnegative().default(0),
  fill: FillSchema.default('light'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `fill` (decision 0027). */
  gradient: GradientSchema.optional(),
  stroke: StrokeSchema.nullable().default(null),
  /** Text inside the shape, laid out in its box. */
  text: ShapeTextSchema.optional(),
});
export type ShapeObject = z.infer<typeof ShapeSchema>;

export const EllipseSchema = z.strictObject({
  type: z.literal('ellipse'),
  ...common,
  ...box,
  ...flips,
  fill: FillSchema.default('light'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  /** A gradient drawn instead of `fill` (decision 0027). */
  gradient: GradientSchema.optional(),
  stroke: StrokeSchema.nullable().default(null),
  /** A hole in the middle, as a fraction of the oval's size (0 to 0.95): a ring. */
  hole: z.number().min(0).max(0.95).optional(),
  /**
   * A slice: the oval runs clockwise from `startAngle` to `endAngle`, in degrees clockwise from
   * the right, measured on the circle the oval is stretched from. Without a hole it closes through
   * the center (a pie slice); with one it is a thick arc. Both absent: the whole oval.
   */
  startAngle: z.number().optional(),
  endAngle: z.number().optional(),
  /**
   * An open arc (decision 0037): only the outline is drawn, from `startAngle` to `endAngle` (all
   * the way round without them), with the stroke's caps at the ends. `fill`, `gradient` and `hole`
   * are kept but not drawn, so turning it off brings them back.
   */
  arc: z.boolean().optional(),
  /** Text inside the oval (laid out in its inscribed rectangle). */
  text: ShapeTextSchema.optional(),
});
export type Ellipse = z.infer<typeof EllipseSchema>;

/**
 * How a picture fills its box (SCOPE §6.9, decision 0020). `contain`: the whole picture, as large as
 * fits, aspect kept. `cover`: the box filled, aspect kept, the picture's edges trimmed around
 * `focus`. `fill`: stretched to the box.
 */
export const IMAGE_FITS = ['contain', 'cover', 'fill'] as const;
export type ImageFit = (typeof IMAGE_FITS)[number];

/** The file a live picture follows (SCOPE §6.9). */
/**
 * A live script (decision 0025): a command that writes the live picture's file. It runs when asked
 * (the app's Run script, `combodeck refresh --run-scripts`), with the box size in its environment
 * (`COMBODECK_WIDTH_IN`, `COMBODECK_HEIGHT_IN`, …), so the figure is made at the size it is shown.
 */
export const LiveScriptSchema = z.strictObject({
  /** The command line, run by the shell (`python plot_loss.py`). */
  command: z.string().min(1),
  /** The folder it runs in, relative to the deck folder; default `..`, the folder the deck is in. */
  cwd: z.string().min(1).optional(),
  /** Files (relative to the deck folder) whose change runs it again, in a deck allowed to run scripts. */
  inputs: z.array(z.string().min(1)).optional(),
  /** Seconds before the command is stopped (default 120). */
  timeout: z.number().positive().max(3600).optional(),
});
export type LiveScript = z.infer<typeof LiveScriptSchema>;

/** One live value: what a data file holds at a pointer (objects and lists are kept as JSON text). */
export const LiveValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type LiveValue = z.infer<typeof LiveValueSchema>;

export const LiveSourceSchema = z.strictObject({
  /** Source file: relative to the deck folder (forward slashes), or absolute. */
  path: z.string().min(1),
  /** Stop following the file and keep showing the snapshot. */
  frozen: z.boolean().default(false),
  /** For a PDF source: the page shown (1-based; default 1). */
  page: z.number().int().min(1).optional(),
  /** A command that makes the file, sized to the box (decision 0025). */
  script: LiveScriptSchema.optional(),
});
export type LiveSource = z.infer<typeof LiveSourceSchema>;

/**
 * The part of a picture shown: fractions of the image trimmed from each side. With a crop the
 * visible part fills the box (the crop command keeps the box at the image's aspect).
 */
export const CropSchema = z
  .strictObject({
    left: z.number().min(0).max(1).default(0),
    top: z.number().min(0).max(1).default(0),
    right: z.number().min(0).max(1).default(0),
    bottom: z.number().min(0).max(1).default(0),
  })
  .refine((c) => c.left + c.right < 1 && c.top + c.bottom < 1, 'a crop must leave part of the picture');
export type Crop = z.infer<typeof CropSchema>;

/**
 * A picture. Static: `src` is a file inside the bundle (`assets/…`). Live: `live.path` is the file
 * it follows; its last good render is kept at `snapshots/<id>.<ext>` so the deck opens anywhere.
 */
/**
 * How a video or animated GIF plays (decision 0026). It plays in the slide show; the editor,
 * thumbnails and exports show the frame at `frame` seconds.
 */
export const MediaSchema = z
  .strictObject({
    /** Seconds into the video (or GIF) of the frame shown when it is not playing. */
    frame: z.number().min(0).default(0),
    /** Start playing when the slide appears in the show (else on a click on the video). */
    autoplay: z.boolean().default(true),
    /** Play again from the start when it ends. GIFs loop as their file says. */
    loop: z.boolean().default(false),
    /** Play without sound. */
    muted: z.boolean().default(false),
    /** Show the play bar in the show. */
    controls: z.boolean().default(false),
    /** Video only: play from this second. */
    start: z.number().min(0).optional(),
    /** Video only: stop at this second. */
    end: z.number().positive().optional(),
  })
  .refine((m) => m.start === undefined || m.end === undefined || m.end > m.start, '`end` must come after `start`');
export type Media = z.infer<typeof MediaSchema>;

export const ImageSchema = z
  .strictObject({
    type: z.literal('image'),
    ...common,
    ...box,
    ...flips,
    src: z.string().min(1).optional(),
    live: LiveSourceSchema.optional(),
    fit: z.enum(IMAGE_FITS).default('contain'),
    /**
     * For `contain` and `cover`: the point of the picture kept in view, as fractions of its width
     * and height (default the centre). With `cover`, `{ x: 0.5, y: 0 }` keeps the top.
     */
    focus: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
    crop: CropSchema.optional(),
    /** Where a picture dropped from a web page came from, kept for citing it. */
    sourceUrl: z.string().min(1).optional(),
    /** For a video or GIF source: how it plays and which frame stands for it. */
    media: MediaSchema.optional(),
  })
  .refine((o) => (o.src === undefined) !== (o.live === undefined), 'a picture has either `src` (static) or `live` (live), not both');
export type ImageObject = z.infer<typeof ImageSchema>;

/** Column alignment in a table; `decimal` lines numbers up on their decimal point (decision 0013). */
/** `justify` spreads each wrapped line to both edges (the last line stays left), as in a text box. */
export const COLUMN_ALIGNS = ['left', 'center', 'right', 'justify', 'decimal'] as const;
export type ColumnAlign = (typeof COLUMN_ALIGNS)[number];

/** A vertical line on one or both sides of a column, like `|` in a LaTeX column spec (`l|rr`). */
export const COLUMN_RULES = ['left', 'right', 'both'] as const;
export type ColumnRule = (typeof COLUMN_RULES)[number];

export const TableColumnSchema = z.strictObject({
  /** Points. The table's `width` is the sum of its columns. */
  width: z.number().positive(),
  align: z.enum(COLUMN_ALIGNS).default('left'),
  /** A vertical line on this side of the column, in addition to the table's `verticals`. */
  rule: z.enum(COLUMN_RULES).optional(),
  /** In a live table: the data column shown here (keeps its width when columns change). */
  key: z.string().optional(),
});
export type TableColumn = z.infer<typeof TableColumnSchema>;

/** A cell. `colSpan` / `rowSpan` merge cells to the right and below; the cells they cover are `null`. */
export const TableCellSchema = z.strictObject({
  content: RichDocSchema,
  colSpan: z.number().int().min(1).optional(),
  rowSpan: z.number().int().min(1).optional(),
  /** Background, over the table style's header/band fill. */
  fill: FillSchema.optional(),
  /** Overrides the column's alignment. */
  align: z.enum(COLUMN_ALIGNS).optional(),
  /** Where the text sits in a cell taller than it (default `middle`). */
  valign: z.enum(VERTICAL_ALIGNS).optional(),
  /** The cell's own type size (pt), color, bold and italic, over the table style (panel review). */
  fontSize: z.number().positive().optional(),
  color: ColorSchema.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
});
export type TableCell = z.infer<typeof TableCellSchema>;

export const TableRowSchema = z.strictObject({
  /** Points: at least this tall; the app raises it to fit the text (like an auto-height text box). */
  height: z.number().positive(),
  /** One entry per column: a cell, or `null` where a merged cell covers it. */
  cells: z.array(TableCellSchema.nullable()),
});
export type TableRow = z.infer<typeof TableRowSchema>;

/** Border presets; `booktabs`: heavy rules at top and bottom, a light rule under the header, no verticals. */
export const TABLE_BORDERS = ['all', 'outer', 'horizontal', 'booktabs', 'none'] as const;
export type TableBorders = (typeof TABLE_BORDERS)[number];

/** Vertical lines: none, between columns (`inner`), at the left and right edges (`outer`), or both (`all`). */
export const TABLE_VERTICALS = ['none', 'inner', 'outer', 'all'] as const;
export type TableVerticals = (typeof TABLE_VERTICALS)[number];

export const TableStyleSchema = z.strictObject({
  fontFamily: z.string().min(1).default('body'),
  fontSize: z.number().positive().default(16),
  color: ColorSchema.default('text'),
  lineHeight: z.number().positive().default(1.15),
  /** First row is a header: bold, its own fill, a rule beneath. */
  headerRow: z.boolean().default(true),
  /** First column bold. */
  firstColumn: z.boolean().default(false),
  /** Every other body row filled with `bandFill`. */
  bandedRows: z.boolean().default(false),
  borders: z.enum(TABLE_BORDERS).default('all'),
  /** Vertical lines, overriding the preset's (`all` has them inside and out, `outer` at the edges, the others none). */
  verticals: z.enum(TABLE_VERTICALS).optional(),
  borderColor: ColorSchema.default('text'),
  /** Points (booktabs: the heavy rules are 1.5×, the header rule 0.75×). */
  borderWidth: z.number().nonnegative().default(0.75),
  headerFill: FillSchema.default('none'),
  bandFill: ColorSchema.default('light'),
  padding: PaddingSchema.default({ top: 3, right: 6, bottom: 3, left: 6 }),
});
export type TableStyle = z.infer<typeof TableStyleSchema>;

export const NUMBER_FORMATS = ['auto', 'fixed', 'percent', 'scientific'] as const;

/** How a live table shows one data column, keyed by its name in the file (SCOPE §6.9). */
export const LiveColumnSchema = z.strictObject({
  /** Column name in the file. */
  name: z.string().min(1),
  /** Header text (`$…$` for math); default: the name. */
  label: z.string().optional(),
  format: z.enum(NUMBER_FORMATS).default('auto'),
  /** Digits after the decimal point (default: as needed, at most 3; with `std`, two significant digits of the largest std). */
  decimals: z.number().int().min(0).max(12).optional(),
  /** Group thousands with commas. */
  thousands: z.boolean().default(false),
  /** A column of standard deviations shown with this one as `mean ± std`. */
  std: z.string().min(1).optional(),
  /** Bold the best value. */
  best: z.enum(['max', 'min']).optional(),
  /** With `best`: underline the second best. */
  second: z.boolean().default(false),
  /** Fill cells on a scale from `low` (smallest) to `high` (largest). */
  colorScale: z.strictObject({ low: HexColorSchema, high: HexColorSchema }).optional(),
  align: z.enum(COLUMN_ALIGNS).optional(),
  /** Points; default: keep the current width. */
  width: z.number().positive().optional(),
});
export type LiveColumn = z.infer<typeof LiveColumnSchema>;

export const FILTER_OPS = ['==', '!=', '<', '<=', '>', '>='] as const;

/** A table that follows a CSV/TSV file (SCOPE §6.9). Its rows hold the last good render. */
export const LiveTableSchema = z.strictObject({
  /** Source file: relative to the deck folder (forward slashes), or absolute. */
  path: z.string().min(1),
  frozen: z.boolean().default(false),
  /** Field separator; default: tab for `.tsv`, else comma. */
  delimiter: z.string().length(1).optional(),
  /** In a JSON file: a JSON Pointer to the table (`/runs`); default: the whole file. */
  pointer: z.string().regex(/^\//).optional(),
  /** Columns to show, in order; default: every column of the file. */
  columns: z.array(LiveColumnSchema).optional(),
  filter: z.array(z.strictObject({ column: z.string().min(1), op: z.enum(FILTER_OPS), value: z.union([z.string(), z.number()]) })).optional(),
  sort: z.strictObject({ column: z.string().min(1), descending: z.boolean().default(false) }).optional(),
  /** At most this many rows (after filter and sort): top-k. */
  limit: z.number().int().positive().optional(),
  /** Shown for empty cells. */
  missing: z.string().default('\u2014'),
});
export type LiveTable = z.infer<typeof LiveTableSchema>;

/** Why the table's grid is inconsistent (wrong cell count, a merge that overlaps or leaves the table), or null. */
export function tableGridProblem(t: { columns: readonly unknown[]; rows: readonly { cells: readonly (TableCell | null)[] }[] }): string | null {
  const cols = t.columns.length;
  const covered = t.rows.map(() => new Array<boolean>(cols).fill(false));
  for (let r = 0; r < t.rows.length; r++) {
    const cells = t.rows[r]!.cells;
    if (cells.length !== cols) return `row ${r} has ${cells.length} cells for ${cols} columns`;
    for (let c = 0; c < cols; c++) {
      const cell = cells[c];
      if (cell === null) {
        if (!covered[r]![c]) return `cell (${r}, ${c}) is null but no merged cell covers it`;
        continue;
      }
      if (covered[r]![c]) return `cell (${r}, ${c}) is covered by a merged cell, so it must be null`;
      const rs = cell!.rowSpan ?? 1;
      const cs = cell!.colSpan ?? 1;
      if (r + rs > t.rows.length || c + cs > cols) return `cell (${r}, ${c}) spans past the edge of the table`;
      for (let i = r; i < r + rs; i++) for (let j = c; j < c + cs; j++) if (i !== r || j !== c) covered[i]![j] = true;
    }
  }
  return null;
}

/**
 * A table (decision 0013): columns with widths and alignment, rows of rich-text cells (math
 * included), merged cells, a style with border presets including booktabs. `width` is the sum of
 * the column widths and `height` the sum of the row heights. With `live`, rows come from a file.
 */
export const TableSchema = z
  .strictObject({
    type: z.literal('table'),
    ...common,
    ...box,
    columns: z.array(TableColumnSchema).min(1),
    rows: z.array(TableRowSchema).min(1),
    style: TableStyleSchema.default(TableStyleSchema.parse({})),
    live: LiveTableSchema.optional(),
  })
  .superRefine((t, ctx) => {
    const problem = tableGridProblem(t);
    if (problem) ctx.addIssue({ code: 'custom', path: ['rows'], message: problem });
  });
export type TableObject = z.infer<typeof TableSchema>;

/**
 * A LaTeX box (SCOPE §6.3, decision 0014): `source` compiled with the project preamble and engine,
 * drawn from its last good render (`snapshots/<id>.svg`). The box is the render's natural size
 * times `scale`; resizing changes `scale`.
 */
/**
 * A live LaTeX float (decision 0025): a float of the project's paper (`tex_root`), found by its
 * `\label` or a marked region (`% combodeck:begin name` … `% combodeck:end`), rendered with the
 * paper's class and preamble and numbered as in the paper.
 */
export const LatexFloatSchema = z
  .strictObject({
    label: z.string().min(1).optional(),
    region: z.string().regex(/^\S+$/).optional(),
    /** Keep the float's caption. */
    caption: z.boolean().default(true),
    /** `paper`: as wide as in the paper, scaled into the box. `box`: rewrapped at the box width. */
    width: z.enum(['paper', 'box']).default('paper'),
  })
  .refine((f) => (f.label === undefined) !== (f.region === undefined), 'give `label` or `region`, not both');
export type LatexFloat = z.infer<typeof LatexFloatSchema>;

export const LatexSchema = z.strictObject({
  type: z.literal('latex'),
  ...common,
  ...box,
  /** The body of the document, e.g. a `tikzpicture` or an `align*` environment. For a float: its source as last read from the paper. */
  source: z.string(),
  /** Take the source from a float of the paper, following it (decision 0025). */
  float: LatexFloatSchema.optional(),
  /** Extra preamble lines for this box only, e.g. `\usepackage{tikz}`. */
  preamble: z.string().optional(),
  /** Slide points per point of the LaTeX render (2: 10 pt text shows at 20 pt). */
  scale: z.number().positive().default(2),
});
export type LatexObject = z.infer<typeof LatexSchema>;

/**
 * A code listing (decision 0014): plain source, syntax-highlighted for `language` (highlight.js
 * names: python, julia, r, cpp, …; `plaintext` for none). Lines do not wrap; the box height follows
 * the number of lines.
 */
export const CodeSchema = z.strictObject({
  type: z.literal('code'),
  ...common,
  ...box,
  source: z.string(),
  language: z.string().min(1).default('plaintext'),
  /** Points. */
  fontSize: z.number().positive().default(14),
  lineNumbers: z.boolean().default(false),
  fill: FillSchema.default('light'),
  /** How opaque the fill is, 0–1 (absent: 1); the outline and text keep their own. */
  fillOpacity: z.number().min(0).max(1).optional(),
  stroke: StrokeSchema.nullable().default(null),
});
export type CodeObject = z.infer<typeof CodeSchema>;

/**
 * An instance of a symbol (decision 0023): the deck's symbol `symbol` (`deck.json` › `symbols`)
 * drawn scaled into this box. Every instance updates when the symbol is redefined. `text` replaces
 * the text of the symbol's text boxes and shapes in this instance, by their id in the symbol.
 */
export const SymbolInstanceSchema = z.strictObject({
  type: z.literal('symbol'),
  ...common,
  ...box,
  ...flips,
  symbol: IdSchema,
  text: z.record(IdSchema, RichDocValueSchema).optional(),
});
export type SymbolInstance = z.infer<typeof SymbolInstanceSchema>;

/**
 * A references list (SCOPE §6.4, decision 0014): every key cited in the deck, formatted in the
 * project's citation style from its bibliography. It updates as citations change.
 */
export const ReferencesSchema = z.strictObject({
  type: z.literal('references'),
  ...common,
  ...box,
  fontFamily: z.string().min(1).default('body'),
  fontSize: z.number().positive().default(12),
  color: ColorSchema.default('text'),
});
export type ReferencesObject = z.infer<typeof ReferencesSchema>;

/** Objects with a box (x, y, width, height, rotation). */
export type BoxObject = Rect | Ellipse | ShapeObject | TextBox | ImageObject | TableObject | LatexObject | ReferencesObject | CodeObject | SymbolInstance;

/**
 * A group: its children move, scale and rotate together. Children keep slide coordinates; the
 * group has no box of its own (its frame is the bounds of its children).
 */
export interface Group {
  type: 'group';
  id: string;
  name?: string | undefined;
  opacity: number;
  hidden?: boolean | undefined;
  locked?: boolean | undefined;
  behindParent?: boolean | undefined;
  alert?: boolean | undefined;
  owner?: 'human' | undefined;
  namedStyle?: string | undefined;
  /** Clipping mask: the topmost child is the mask shape; the others show only inside it. */
  clip?: boolean | undefined;
  /** Opacity mask: the topmost child fades the others (decision 0027). */
  mask?: { mode: 'luminance' | 'alpha'; invert: boolean } | undefined;
  children: SlideObject[];
}

export type SlideObject = Rect | Ellipse | ShapeObject | TextBox | ImageObject | TableObject | LatexObject | ReferencesObject | CodeObject | SymbolInstance | Line | PathObject | ConnectorObject | Group;
export type SlideObjectType = SlideObject['type'];

export const GroupSchema = z.strictObject({
  type: z.literal('group'),
  ...common,
  /** Clipping mask: the topmost child (a rectangle, oval or path) is the mask shape; the others show only inside it. */
  clip: z.boolean().optional(),
  /**
   * Opacity mask (decision 0027): the topmost child is not drawn; the others show where it is light
   * (`luminance`) or opaque (`alpha`), so a gradient or a picture fades them. `invert` swaps
   * shown and hidden. Takes the place of `clip`.
   */
  mask: z.strictObject({ mode: z.enum(['luminance', 'alpha']).default('luminance'), invert: z.boolean().default(false) }).optional(),
  /** Children in z-order, back to front. */
  get children(): z.ZodArray<z.ZodType<SlideObject, unknown>> {
    return z.array(SlideObjectSchema).min(1);
  },
});

/** Every kind of slide object. */
export const SlideObjectSchema: z.ZodType<SlideObject, unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [RectSchema, EllipseSchema, ShapeSchema, TextSchema, ImageSchema, TableSchema, LatexSchema, ReferencesSchema, CodeSchema, SymbolInstanceSchema, LineSchema, PathSchema, ConnectorSchema, GroupSchema]),
);

export function isBoxObject(o: SlideObject): o is BoxObject {
  return o.type === 'rect' || o.type === 'ellipse' || o.type === 'shape' || o.type === 'text' || o.type === 'image' || o.type === 'table' || o.type === 'latex' || o.type === 'references' || o.type === 'code' || o.type === 'symbol';
}

/**
 * A symbol (decision 0023): objects kept once in `deck.json` and drawn by every instance on the
 * slides. Its frame is the bounds of its objects; instances scale it into their boxes.
 */
export const SymbolDefSchema = z.strictObject({
  id: IdSchema,
  name: z.string().min(1),
  objects: z.array(SlideObjectSchema).min(1),
});
export type SymbolDef = z.infer<typeof SymbolDefSchema>;

/** Depth-first walk over objects and their group children. */
export function* walkObjects(objects: readonly SlideObject[]): Generator<SlideObject> {
  for (const o of objects) {
    yield o;
    if (o.type === 'group') yield* walkObjects(o.children);
  }
}

/**
 * A data merge on a template slide (decision 0024): one child slide per row of a CSV/TSV file, with
 * `{{column}}` placeholders in the template's objects filled from the row.
 */
export const MergeSchema = z.strictObject({
  /** The CSV or TSV file: relative to the deck folder (forward slashes) or absolute. */
  source: z.string().min(1),
  /** The column whose values name the child slides, so edits on them survive reordering the rows. */
  key: z.string().min(1).optional(),
  /** The column holding how many slides a row makes (blank: one; 0: none). */
  copies: z.string().min(1).optional(),
  /** The field separator; default tab for `.tsv`, else comma. */
  delimiter: z.string().length(1).optional(),
});
export type Merge = z.infer<typeof MergeSchema>;

/** The row a merged slide shows (decision 0024): its values, and its place among the merge's slides. */
export const MergeRowSchema = z.strictObject({
  values: z.record(z.string(), z.string()),
  /** `{{#}}`: this slide's number among the slides the merge makes, from 1. */
  number: z.number().int().positive(),
  /** `{{##}}`: how many slides the merge makes. */
  total: z.number().int().positive(),
});
export type MergeRow = z.infer<typeof MergeRowSchema>;

/** Who wrote a comment, a reply or a change (decision 0050): the user, or a script or AI assistant. */
export const AUTHORS = ['user', 'agent'] as const;
export type Author = (typeof AUTHORS)[number];

/** A reply in a comment's thread (decision 0050). */
export const CommentReplySchema = z.strictObject({
  id: IdSchema,
  author: z.enum(AUTHORS),
  text: z.string().min(1),
  /** When it was written (ISO 8601). */
  created: z.string(),
});
export type CommentReply = z.infer<typeof CommentReplySchema>;

/**
 * A review comment (decision 0050): a note on a slide, never drawn in the show or in exports. It is
 * pinned to objects (`objects`), to a point (`at`), to a rectangle (`rect`, in points from the
 * slide's top left), or, with none of these, to the whole slide. A resolved comment (`resolved`) has
 * been dealt with: it stays as a record, grayed out, without a marker on the slide.
 */
export const CommentSchema = z.strictObject({
  id: IdSchema,
  author: z.enum(AUTHORS),
  text: z.string().min(1),
  created: z.string(),
  objects: z.array(IdSchema).min(1).optional(),
  at: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  rect: z.strictObject({ x: z.number(), y: z.number(), width: z.number().nonnegative(), height: z.number().nonnegative() }).optional(),
  replies: z.array(CommentReplySchema).optional(),
  resolved: z.boolean().optional(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const SlideSchema = z
  .strictObject({
    id: IdSchema,
    /** Parent slide whose objects show underneath as a locked base layer (decision 0012). */
    parent: IdSchema.optional(),
    /** Not presented or exported: a master that other slides inherit from. */
    hidden: z.boolean().optional(),
    /** A name for the slide, shown in lists (the parent choice, the slide list's tooltip); absent: a hint of its text. */
    name: z.string().min(1).optional(),
    /**
     * Starts a section with this title, like beamer's `\section`: the slide and those after it, up to
     * the next section, belong to it. Section fields and agendas show it (decision 0021).
     */
    section: z.string().min(1).optional(),
    /** Speaker notes: rich text with math, for the presenter (decision 0022). */
    notes: RichDocValueSchema.optional(),
    /** Inherited objects (by id) this slide does not show, nor pass on to its children. */
    hide: z.array(IdSchema).optional(),
    /**
     * Inherited objects drawn differently here (and on the slides that inherit from this one): object
     * properties by object id, merged over what the parent shows, e.g. `{"title": {"opacity": 0.3}}`
     * (decision 0021).
     */
    restyle: z.record(IdSchema, z.record(z.string(), z.unknown())).optional(),
    /** A template slide's data merge: its child slides come from the rows of a file (decision 0024). */
    merge: MergeSchema.optional(),
    /** A merged slide's row: what the `{{…}}` placeholders of the objects it inherits show. */
    mergeRow: MergeRowSchema.optional(),
    /** `false`: this slide does not show the deck's footer (decision 0035). */
    footer: z.boolean().optional(),
    /** Review comments (decision 0050): never drawn in the show or in exports. */
    comments: z.array(CommentSchema).optional(),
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

/**
 * A layout made from a slide (decision 0045): a frozen copy of its objects, and of its place under a
 * master, that `slide.add` with `layout` stamps onto a new slide (with new object ids). It lives in
 * the deck (`deck.json` › `layouts`) and nowhere else; the built-in layouts are recipes in code.
 */
export const LayoutDefSchema = z
  .strictObject({
    /** `layout-…`, unique among the deck's layouts. */
    id: IdSchema,
    /** Shown in New Slide ▾. */
    name: z.string().min(1),
    /** The master new slides inherit from (when it is still in the deck), with these hidden and restyled. */
    parent: IdSchema.optional(),
    hide: z.array(IdSchema).optional(),
    restyle: z.record(IdSchema, z.record(z.string(), z.unknown())).optional(),
    /** `false`: new slides do not show the deck's footer. */
    footer: z.boolean().optional(),
    objects: z.array(SlideObjectSchema).default([]),
  })
  .superRefine((layout, ctx) => {
    const seen = new Set<string>();
    for (const o of walkObjects(layout.objects)) {
      if (seen.has(o.id)) ctx.addIssue({ code: 'custom', path: ['objects'], message: `duplicate object id "${o.id}"` });
      seen.add(o.id);
    }
  });
export type LayoutDef = z.infer<typeof LayoutDefSchema>;

export const MacrosSchema = z.record(
  z.string().regex(/^[A-Za-z]+$/, 'macro names are letters only'),
  z.union([z.string(), z.tuple([z.string(), z.number().int().min(1).max(9)]), z.tuple([z.string(), z.number().int().min(1).max(9), z.string()])]),
);
export type Macros = z.infer<typeof MacrosSchema>;

/** An object a change set touched on a slide it edited: before and after (null: not there). */
export const ChangeObjectSchema = z.strictObject({
  id: IdSchema,
  before: SlideObjectSchema.nullable(),
  after: SlideObjectSchema.nullable(),
});
export type ChangeObject = z.infer<typeof ChangeObjectSchema>;

/**
 * A slide a change set edited, stored small: only the objects and slide fields that changed, and
 * the ids of the slide's objects in z-order before and after (`after` left out when the same).
 */
export const SlideEditSchema = z.strictObject({
  ids: z.strictObject({ before: z.array(IdSchema), after: z.array(IdSchema).optional() }),
  objects: z.array(ChangeObjectSchema).optional(),
  /** Slide fields other than objects and comments; a side left out means the field was not there. */
  fields: z.array(z.strictObject({ key: z.string().min(1), before: z.unknown().optional(), after: z.unknown().optional() })).optional(),
});
export type SlideEdit = z.infer<typeof SlideEditSchema>;

/**
 * A change set (decision 0050): a group of edits waiting for review. A slide it added or deleted is
 * stored whole (`before` or `after` null); a slide it edited stores only what changed (`edit`).
 * Comments are left out.
 */
export const ChangeSlideSchema = z
  .strictObject({
    id: IdSchema,
    /** The slide's place in the deck before the change (after it, for a slide the change added). */
    index: z.number().int().nonnegative(),
    /** Null: the change added the slide. */
    before: SlideSchema.nullable().optional(),
    /** Null: the change deleted the slide. */
    after: SlideSchema.nullable().optional(),
    edit: SlideEditSchema.optional(),
  })
  .refine((e) => (e.edit ? e.before === undefined && e.after === undefined : (e.before === null) !== (e.after === null) && e.before !== undefined && e.after !== undefined), {
    message: 'a changed slide is either added (before null), deleted (after null) or edited (edit)',
  });
export type ChangeSlide = z.infer<typeof ChangeSlideSchema>;

/** A deck setting a change set altered; a side left out means the setting was not there. */
export const ChangeSettingSchema = z.strictObject({
  key: z.string().min(1),
  before: z.unknown().optional(),
  after: z.unknown().optional(),
});
export type ChangeSetting = z.infer<typeof ChangeSettingSchema>;

/** A file in the deck's folder that changed during an AI assistant's turn: content hashes in the history folder, null for none. */
export const ChangeFileSchema = z.strictObject({
  path: z.string().min(1),
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export type ChangeFile = z.infer<typeof ChangeFileSchema>;

export const ChangeSetSchema = z.strictObject({
  id: IdSchema,
  author: z.enum(AUTHORS),
  /** The summary shown on the change (an AI assistant's own, or "Your changes"). */
  title: z.string().min(1),
  created: z.string(),
  /** The comment whose question the AI assistant was answering. */
  comment: IdSchema.optional(),
  slides: z.array(ChangeSlideSchema).default([]),
  /** The slide order before and after, when the change moved slides. */
  order: z.strictObject({ before: z.array(IdSchema), after: z.array(IdSchema) }).optional(),
  settings: z.array(ChangeSettingSchema).optional(),
  files: z.array(ChangeFileSchema).optional(),
});
export type ChangeSet = z.infer<typeof ChangeSetSchema>;

/** Deck-wide settings (everything in `deck.json` except the slide order). */
/** Ruler guides (decision 0015): positions in points from the slide's left (`x`) and top (`y`) edges. */
export const GuidesSchema = z.strictObject({
  x: z.array(z.number()).default([]),
  y: z.array(z.number()).default([]),
});
export type Guides = z.infer<typeof GuidesSchema>;

/** The editing grid: `spacing` in points; drawn when `show`, objects snap to it when `snap`. */
export const GridSchema = z.strictObject({
  spacing: z.number().positive().default(36),
  show: z.boolean().default(false),
  snap: z.boolean().default(false),
});
export type Grid = z.infer<typeof GridSchema>;

/**
 * The deck's header and footer (decision 0035), drawn on every slide in the theme's body font: a
 * short header at the top right, footer text at the bottom left, the section name in the middle and
 * the slide number at the bottom right. Text may hold the fields `{title}`, `{section}`,
 * `{slideNumber}` and `{slideCount}`.
 */
export const FooterSchema = z.strictObject({
  header: z.string().min(1).optional(),
  text: z.string().min(1).optional(),
  section: z.boolean().optional(),
  /** The slide number: `number` ("3") or `numberOfCount` ("3 / 12"). */
  number: z.enum(['number', 'numberOfCount']).optional(),
  /** Not on the first slide shown (a title slide). */
  skipFirst: z.boolean().optional(),
  /** Hidden slides take numbers too, so the numbers stay as they are when a slide is hidden (masters never do). */
  countHidden: z.boolean().optional(),
});
export type Footer = z.infer<typeof FooterSchema>;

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
   * Theme (decisions 0011 and 0020): a theme file's path, relative to the deck folder (forward
   * slashes) or absolute, usually shared by the project (`../theme.json`); or the theme itself,
   * embedded in the deck (the theme file's fields). Without one, the built-in theme applies.
   */
  theme: z.union([z.string().min(1), ThemeSchema]).optional(),
  /**
   * Project TeX environment (decision 0014): a `project.toml`, relative to the deck folder or
   * absolute. Without one, a `project.toml` beside the bundle or up to three folders above is used.
   */
  project: z.string().min(1).optional(),
  /**
   * Citation style for this deck (M24): a built-in style's name (`apa`, `mla`, `chicago`, `ieee`,
   * `acm`, `vancouver`, `harvard1`, `nature`, `numeric`, `author-year-footer`). It overrides the
   * project's `cite_style`; without it the project's style applies.
   */
  citeStyle: z.string().min(1).optional(),
  /** Editing aids (never drawn in slides or exports): ruler guides, the grid, the arrow-key step. */
  guides: GuidesSchema.optional(),
  grid: GridSchema.optional(),
  /** Arrow keys move the selection by this many points (Shift: ten times as far). Default 1. */
  nudge: z.number().positive().optional(),
  /** Header and footer on every slide (decision 0035). */
  footer: FooterSchema.optional(),
  /** Symbols (decision 0023): reusable objects that `symbol` objects on the slides draw. */
  symbols: z.array(SymbolDefSchema).optional(),
  /** Layouts made from slides (decision 0045), shown in New Slide ▾ after the built-in ones. */
  layouts: z.array(LayoutDefSchema).optional(),
  /**
   * Live values (decision 0025): the last values read for `{{file#/pointer}}` placeholders,
   * source → JSON Pointer → value, so the deck shows them without the files.
   */
  values: z.record(z.string(), z.record(z.string(), LiveValueSchema)).optional(),
  /** Change sets waiting for review (decision 0050): Keep or Revert removes them. */
  changes: z.array(ChangeSetSchema).optional(),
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
