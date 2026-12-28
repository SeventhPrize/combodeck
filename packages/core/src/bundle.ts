/**
 * Deck bundle format (SCOPE §7): a `*.combodeck/` folder with `deck.json` (settings and slide
 * order) and one `slides/<id>.json` per slide. This module is pure: it maps between a `Deck` and
 * the bundle's text files. Reading and writing the folder lives in `@combodeck/core/node`.
 */
import { z } from 'zod';
import { DeckFileSchema, SlideSchema, type Deck, type DeckFile, type Slide } from './schema.ts';
import { slidesInCycles } from './inherit.ts';

export const DECK_FILE = 'deck.json';
export const SLIDES_DIR = 'slides';
export const BUNDLE_EXTENSION = '.combodeck';

export function slidePath(id: string): string {
  return `${SLIDES_DIR}/${id}.json`;
}

/** Slide id from a bundle-relative path like `slides/<id>.json`, else undefined. */
export function slideIdFromPath(path: string): string | undefined {
  const m = /^slides\/([^/]+)\.json$/.exec(path);
  return m?.[1];
}

/** Bundle-relative path (forward slashes) → file text. */
export type BundleFiles = ReadonlyMap<string, string>;

/** Pretty-printed JSON with a trailing newline: the canonical on-disk form. */
export function toJsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The canonical text of every file in the bundle. */
export function serializeDeck(deck: Deck): Map<string, string> {
  const { slides, ...settings } = deck;
  const deckFile: DeckFile = { ...settings, slides: slides.map((s) => s.id) };
  const files = new Map<string, string>();
  files.set(DECK_FILE, toJsonText(deckFile));
  for (const slide of slides) files.set(slidePath(slide.id), toJsonText(slide));
  return files;
}

export interface BundleError {
  /** Bundle-relative file the problem is in. */
  file: string;
  message: string;
}

export type BundleParseResult =
  | { ok: true; deck: Deck }
  | { ok: false; errors: BundleError[] };

function zodErrors(file: string, error: z.ZodError): BundleError[] {
  return error.issues.map((issue) => {
    const where = issue.path.length ? `${issue.path.map(String).join('.')}: ` : '';
    return { file, message: `${where}${issue.message}` };
  });
}

/**
 * How deeply a deck file may nest (v1 review). Validation, rendering and the commands walk groups and
 * rich text recursively, so a file nested thousands deep would overflow the stack; real decks stay
 * below 30.
 */
/** The largest JSON file a deck may hold (v1 review): parsing a far larger one could exhaust the memory. */
export const JSON_LIMIT = 64 * 1024 ** 2;

export const MAX_JSON_DEPTH = 256;

/** The nesting depth of a parsed JSON value, counted without recursion (stops past `limit`). */
export function jsonDepth(value: unknown, limit = MAX_JSON_DEPTH): number {
  let deepest = 0;
  const stack: [unknown, number][] = [[value, 1]];
  while (stack.length) {
    const [v, depth] = stack.pop()!;
    if (v === null || typeof v !== 'object') continue;
    if (depth > deepest) deepest = depth;
    if (deepest > limit) return deepest;
    for (const child of Array.isArray(v) ? v : Object.values(v)) if (child !== null && typeof child === 'object') stack.push([child, depth + 1]);
  }
  return deepest;
}

function parseJson(file: string, text: string): { ok: true; value: unknown } | { ok: false; error: BundleError } {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (e) {
    return { ok: false, error: { file, message: `invalid JSON: ${(e as Error).message}` } };
  }
  if (jsonDepth(value) > MAX_JSON_DEPTH) return { ok: false, error: { file, message: `nested more than ${MAX_JSON_DEPTH} levels deep` } };
  return { ok: true, value };
}

/**
 * Parse and validate a bundle. Every slide listed in `deck.json` must have a valid file whose `id`
 * matches its file name; slide files not listed are ignored. All errors are collected so a human
 * or an LLM can fix them in one pass.
 */
export function parseBundle(files: BundleFiles): BundleParseResult {
  const deckText = files.get(DECK_FILE);
  if (deckText === undefined) return { ok: false, errors: [{ file: DECK_FILE, message: 'missing' }] };
  const deckJson = parseJson(DECK_FILE, deckText);
  if (!deckJson.ok) return { ok: false, errors: [deckJson.error] };
  const deckFile = DeckFileSchema.safeParse(deckJson.value);
  if (!deckFile.success) return { ok: false, errors: zodErrors(DECK_FILE, deckFile.error) };

  const errors: BundleError[] = [];
  const slides: Slide[] = [];
  const objectOwner = new Map<string, string>();
  for (const id of deckFile.data.slides) {
    const path = slidePath(id);
    const text = files.get(path);
    if (text === undefined) {
      errors.push({ file: path, message: `missing (listed in ${DECK_FILE})` });
      continue;
    }
    const json = parseJson(path, text);
    if (!json.ok) {
      errors.push(json.error);
      continue;
    }
    const slide = SlideSchema.safeParse(json.value);
    if (!slide.success) {
      errors.push(...zodErrors(path, slide.error));
      continue;
    }
    if (slide.data.id !== id) {
      errors.push({ file: path, message: `id is "${slide.data.id}" but the file name says "${id}"` });
      continue;
    }
    slide.data.objects.forEach((o, i) => {
      const other = objectOwner.get(o.id);
      if (other !== undefined && other !== id) {
        errors.push({ file: path, message: `objects.${i}.id: "${o.id}" is also used on slide "${other}"` });
      }
      objectOwner.set(o.id, id);
    });
    slides.push(slide.data);
  }
  for (const slide of slides) {
    if (slide.parent !== undefined && !deckFile.data.slides.includes(slide.parent)) {
      errors.push({ file: slidePath(slide.id), message: `parent "${slide.parent}" is not a slide in this deck` });
    }
  }
  for (const id of slidesInCycles({ slides })) {
    errors.push({ file: slidePath(id), message: `parent chain loops back to "${id}"` });
  }
  if (errors.length) return { ok: false, errors };
  const { slides: _order, ...settings } = deckFile.data;
  return { ok: true, deck: { ...settings, slides } };
}

export function formatBundleErrors(errors: readonly BundleError[]): string {
  return errors.map((e) => `${e.file}: ${e.message}`).join('\n');
}

/** Files to write and remove to turn the bundle `before` into `after`. */
export function diffBundle(
  before: BundleFiles,
  after: BundleFiles,
): { write: [path: string, text: string][]; remove: string[] } {
  const write: [string, string][] = [];
  for (const [path, text] of after) if (before.get(path) !== text) write.push([path, text]);
  const remove = [...before.keys()].filter((p) => !after.has(p));
  // Write slide files before deck.json, so a reader never sees deck.json list a missing slide.
  write.sort(([a], [b]) => Number(a === DECK_FILE) - Number(b === DECK_FILE));
  return { write, remove };
}

/**
 * Merge an external edit into the open document at file granularity. `disk` is the bundle as now
 * on disk; `changed` lists the files that changed there since the app last read or wrote them.
 * Changed files win; everything else keeps the in-app state (which may hold edits not yet saved).
 */
export function mergeExternal(current: Deck, disk: Deck, changed: ReadonlySet<string>): Deck {
  const deckChanged = changed.has(DECK_FILE);
  const currentById = new Map(current.slides.map((s) => [s.id, s]));
  const diskById = new Map(disk.slides.map((s) => [s.id, s]));
  const pick = (id: string): Slide | undefined => {
    const mine = currentById.get(id);
    const theirs = diskById.get(id);
    if (changed.has(slidePath(id)) || mine === undefined) return theirs ?? mine;
    return mine;
  };
  const order = deckChanged ? disk.slides.map((s) => s.id) : current.slides.map((s) => s.id);
  const slides = order.map(pick).filter((s): s is Slide => s !== undefined);
  const { slides: _d, ...diskSettings } = disk;
  const { slides: _c, ...currentSettings } = current;
  return { ...(deckChanged ? diskSettings : currentSettings), slides };
}
