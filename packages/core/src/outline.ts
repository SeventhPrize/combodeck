/**
 * A compact outline of a deck for agents (decision 0017): each slide's id, title and objects with
 * their kind, box and a text excerpt, without the full rich-text JSON. `get_slide` gives the rest.
 */
import { plainText } from './richtext.ts';
import type { Deck, SlideObject } from './schema.ts';
import { objectDocs } from './textHost.ts';
import { objectBounds } from './transform.ts';

export interface ObjectOutline {
  id: string;
  type: SlideObject['type'];
  name?: string;
  /** Bounding box in points, rounded to 0.1 pt. */
  box: { x: number; y: number; width: number; height: number };
  /** Plain text, shortened (text boxes, shapes with text, tables). */
  text?: string;
  hidden?: true;
  locked?: true;
  owner?: 'human';
  children?: ObjectOutline[];
}

export interface SlideOutline {
  id: string;
  /** Position in the deck, from 1. */
  index: number;
  title: string;
  parent?: string;
  hidden?: true;
  /** The section this slide starts (decision 0021). */
  section?: string;
  /** Speaker notes as plain text, shortened (decision 0022). */
  notes?: string;
  objects: ObjectOutline[];
}

const TEXT_LIMIT = 200;
const round = (v: number) => Math.round(v * 10) / 10;

function excerpt(o: SlideObject): string | undefined {
  const text = objectDocs(o)
    .map((d) => plainText(d).trim())
    .filter(Boolean)
    .join(o.type === 'table' ? ' | ' : '\n');
  if (!text) return undefined;
  return text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT - 1)}…` : text;
}

export function outlineObject(o: SlideObject): ObjectOutline {
  const b = objectBounds(o);
  const out: ObjectOutline = {
    id: o.id,
    type: o.type,
    box: { x: round(b.minX), y: round(b.minY), width: round(b.maxX - b.minX), height: round(b.maxY - b.minY) },
  };
  if (o.name) out.name = o.name;
  const text = excerpt(o);
  if (text) out.text = text;
  if (o.hidden) out.hidden = true;
  if (o.locked) out.locked = true;
  if (o.owner) out.owner = o.owner;
  if (o.type === 'group') out.children = o.children.map(outlineObject);
  return out;
}

/** The slide's title: its title placeholder's text, else the topmost text on it. */
function slideTitle(objects: readonly SlideObject[]): string {
  const withText = objects.map((o) => ({ o, text: excerpt(o)?.split('\n')[0] ?? '' })).filter((x) => x.text && x.o.type !== 'table');
  const placeholder = withText.find((x) => x.o.type === 'text' && x.o.placeholder === 'title');
  if (placeholder) return placeholder.text;
  withText.sort((a, b) => objectBounds(a.o).minY - objectBounds(b.o).minY);
  return withText[0]?.text ?? '';
}

export function outlineDeck(deck: Pick<Deck, 'slides'>): SlideOutline[] {
  return deck.slides.map((s, i) => {
    const out: SlideOutline = { id: s.id, index: i + 1, title: slideTitle(s.objects), objects: s.objects.map(outlineObject) };
    if (s.parent) out.parent = s.parent;
    if (s.hidden) out.hidden = true;
    if (s.section) out.section = s.section;
    const notes = s.notes ? plainText(s.notes).trim() : '';
    if (notes) out.notes = notes.length > TEXT_LIMIT ? `${notes.slice(0, TEXT_LIMIT - 1)}…` : notes;
    return out;
  });
}
