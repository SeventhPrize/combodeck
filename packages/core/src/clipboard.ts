/**
 * Copy and paste of slide objects. The clipboard holds plain JSON text, so copied objects can be
 * pasted into a text editor or a chat with an LLM, edited, and pasted back. Pasting accepts the
 * app's own payload, a single slide object, or a list of them (as in `slide.schema.json`).
 */
import { SlideObjectSchema, type SlideObject } from './schema.ts';
import { expandShorthand } from './textHost.ts';

export const CLIPBOARD_FORMAT = 'combodeck-objects';

export interface ClipboardPayload {
  format: typeof CLIPBOARD_FORMAT;
  version: 1;
  /** Folder of the deck the objects came from, so pictures stored in it can be brought along. */
  deck?: string;
  objects: SlideObject[];
}

/** Clipboard text for these objects. */
export function clipboardText(objects: readonly SlideObject[], deckDir?: string | null): string {
  const payload: ClipboardPayload = {
    format: CLIPBOARD_FORMAT,
    version: 1,
    ...(deckDir ? { deck: deckDir } : {}),
    objects: [...objects],
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** A copy of an object with every `id` removed (group children too), so pasting makes fresh ones. */
export function withoutIds(o: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, ...rest } = o;
  if (Array.isArray(rest['children'])) {
    rest['children'] = (rest['children'] as Record<string, unknown>[]).map((c) => withoutIds(c));
  }
  return rest;
}

function withTempIds(o: Record<string, unknown>, n = { i: 0 }): Record<string, unknown> {
  const out: Record<string, unknown> = { ...o, id: `paste-${n.i++}` };
  if (Array.isArray(o['children'])) out['children'] = (o['children'] as Record<string, unknown>[]).map((c) => withTempIds(c, n));
  return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Objects to paste from clipboard text (without ids), or null if the text is not slide objects.
 * Each object must be valid as in `slide.schema.json` (ids aside).
 */
export function parseClipboardObjects(text: string): { objects: Record<string, unknown>[]; deck?: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch {
    return null;
  }
  let list: unknown[];
  let deck: string | undefined;
  if (isRecord(raw) && raw['format'] === CLIPBOARD_FORMAT && Array.isArray(raw['objects'])) {
    list = raw['objects'];
    if (typeof raw['deck'] === 'string') deck = raw['deck'];
  } else if (isRecord(raw) && Array.isArray(raw['objects'])) {
    list = raw['objects']; // a whole slide file
  } else {
    list = Array.isArray(raw) ? raw : [raw];
  }
  if (list.length === 0 || !list.every(isRecord)) return null;
  const objects = list.map((o) => expandShorthand(withoutIds(o)));
  if (!objects.every((o) => SlideObjectSchema.safeParse(withTempIds(o)).success)) return null;
  return deck !== undefined ? { objects, deck } : { objects };
}
