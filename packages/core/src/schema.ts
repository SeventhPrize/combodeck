import { z } from 'zod';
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

/** `#rrggbb` or `#rrggbbaa`. */
export const ColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'colors are "#rrggbb" or "#rrggbbaa"');

export const StrokeSchema = z.strictObject({
  color: ColorSchema,
  /** Width in points. */
  width: z.number().nonnegative(),
});
export type Stroke = z.infer<typeof StrokeSchema>;

/**
 * Fields every slide object has. The box is in points, top-left origin; `rotation` is in degrees,
 * clockwise, about the box center.
 */
const objectBase = {
  id: IdSchema,
  /** Optional human-readable name (shown in the layers panel, usable by scripts). */
  name: z.string().optional(),
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  rotation: z.number().default(0),
};

export const RectSchema = z.strictObject({
  type: z.literal('rect'),
  ...objectBase,
  /** Fill color, or `none`. */
  fill: z.union([ColorSchema, z.literal('none')]).default('#d9e6e8'),
  /** Outline, or `null` for none. Centered on the box edge. */
  stroke: StrokeSchema.nullable().default(null),
});
export type Rect = z.infer<typeof RectSchema>;

/** Every kind of slide object. Shapes, text and live objects join this union in M2–M4. */
export const SlideObjectSchema = z.discriminatedUnion('type', [RectSchema]);
export type SlideObject = z.infer<typeof SlideObjectSchema>;
export type SlideObjectType = SlideObject['type'];

export const SlideSchema = z
  .strictObject({
    id: IdSchema,
    /** Parent slide whose objects show underneath as a locked base layer (SCOPE §6.1, M7). */
    parent: IdSchema.optional(),
    /** Objects in z-order, back to front. */
    objects: z.array(SlideObjectSchema).default([]),
  })
  .superRefine((slide, ctx) => {
    const seen = new Set<string>();
    slide.objects.forEach((o, i) => {
      if (seen.has(o.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['objects', i, 'id'],
          message: `duplicate object id "${o.id}"`,
        });
      }
      seen.add(o.id);
    });
  });
export type Slide = z.infer<typeof SlideSchema>;

/** Deck-wide settings (everything in `deck.json` except the slide order). */
const deckSettings = {
  format: z.literal('combodeck'),
  version: z.literal(DECK_FORMAT_VERSION),
  title: z.string().default('Untitled deck'),
  /** Unit shown in the UI. Storage is always points. */
  units: z.enum(UNITS).default('in'),
  slideSize: SlideSizeSchema.default({ ...SLIDE_SIZE_PRESETS['16:9'] }),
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
    slides: [{ id: newId('slide'), objects: [] }],
  };
}

/** Every object id in the deck, for generating fresh ones. */
export function objectIds(deck: Deck): Set<string> {
  const ids = new Set<string>();
  for (const s of deck.slides) for (const o of s.objects) ids.add(o.id);
  return ids;
}
