import { z } from 'zod';
import { UNITS } from './units.ts';

/** Format version of the deck bundle. Bump on breaking changes and add a migration. */
export const DECK_FORMAT_VERSION = 1;

/** Slide size in points. */
export const SlideSizeSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
});
export type SlideSize = z.infer<typeof SlideSizeSchema>;

/** PowerPoint-compatible presets: 13.333 × 7.5 in and 10 × 7.5 in. */
export const SLIDE_SIZE_PRESETS = {
  '16:9': { width: 960, height: 540 },
  '4:3': { width: 720, height: 540 },
} as const satisfies Record<string, SlideSize>;

export const IdSchema = z.string().min(1);

export const SlideSchema = z.object({
  id: IdSchema,
  /** Parent slide whose objects show underneath as a locked base layer (SCOPE §6.1). */
  parent: IdSchema.optional(),
  /** Slide objects; typed properly when shapes land in milestone M2. */
  objects: z.array(z.unknown()),
});
export type Slide = z.infer<typeof SlideSchema>;

export const DeckSchema = z.object({
  format: z.literal('combodeck'),
  version: z.literal(DECK_FORMAT_VERSION),
  title: z.string(),
  /** Unit shown in the UI. Storage is always points. */
  units: z.enum(UNITS),
  slideSize: SlideSizeSchema,
  /** Slides in presentation order. */
  slides: z.array(SlideSchema),
});
export type Deck = z.infer<typeof DeckSchema>;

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
