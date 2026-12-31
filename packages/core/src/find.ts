/**
 * Find and replace (decision 0034): the text of every text box, shape, table cell and block, and
 * optionally the speaker notes, on a chosen set of slides. A match lies inside one run of text with
 * the same formatting; a word whose letters are formatted differently part-way is not found.
 */
import type { Draft } from 'immer';
import { z } from 'zod';
import { CommandError, defineCommand } from './commands.ts';
import { IdSchema, type Deck, type Slide, type SlideObject } from './schema.ts';

export interface FindOptions {
  query: string;
  matchCase?: boolean | undefined;
  wholeWord?: boolean | undefined;
  /** Slide ids to search, in deck order; every slide (hidden ones too) when absent. */
  slides?: readonly string[] | undefined;
  /** Search the speaker notes too. */
  notes?: boolean | undefined;
}

/** One match: where it is, which occurrence it is there, and the text around it. */
export interface FindMatch {
  slide: string;
  /** The object holding the text, or null for the slide's speaker notes. */
  object: string | null;
  /** Its place among the matches in that object (or those notes), from 0. */
  occurrence: number;
  /** The words around the match, for a list of results. */
  context: string;
}

/** A text node of rich text (ProseMirror JSON): has `type: 'text'` and a string, and no object id. */
interface TextNode {
  type: 'text';
  text: string;
}
const isTextNode = (v: unknown): v is TextNode =>
  typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'text' && typeof (v as { text?: unknown }).text === 'string' && !('id' in v);

/** The text nodes inside `value`, in document order; a group's children are objects of their own. */
function textNodes(value: unknown, out: TextNode[] = [], top = true): TextNode[] {
  if (Array.isArray(value)) for (const v of value) textNodes(v, out, false);
  else if (isTextNode(value)) out.push(value);
  else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      // Nested objects (a group's children) are searched on their own.
      if (top && k === 'children') continue;
      if (k === 'attrs') continue; // equations' TeX, link targets
      textNodes(v, out, false);
    }
  }
  return out;
}

/** Every object on a slide, groups' children included, in z-order. */
function allObjects(objects: readonly SlideObject[], out: SlideObject[] = []): SlideObject[] {
  for (const o of objects) {
    out.push(o);
    if (o.type === 'group') allObjects(o.children, out);
  }
  return out;
}

export function findPattern(o: Pick<FindOptions, 'query' | 'matchCase' | 'wholeWord'>): RegExp | null {
  if (!o.query) return null;
  const escaped = o.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = o.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  return new RegExp(body, o.matchCase ? 'gu' : 'giu');
}

/** The places text lives on a slide: its objects, then its notes. */
function hosts(slide: Slide, notes: boolean): { object: string | null; nodes: TextNode[] }[] {
  const out = allObjects(slide.objects).map((o) => ({ object: o.id as string | null, nodes: textNodes(o) }));
  if (notes && slide.notes) out.push({ object: null, nodes: textNodes(slide.notes) });
  return out.filter((h) => h.nodes.length > 0);
}

function chosenSlides<S extends Slide>(deck: { slides: readonly S[] }, ids: readonly string[] | undefined): S[] {
  if (!ids) return [...deck.slides];
  const keep = new Set(ids);
  return deck.slides.filter((s) => keep.has(s.id));
}

/** Every match, in deck order. */
export function findMatches(deck: Pick<Deck, 'slides'>, opts: FindOptions): FindMatch[] {
  const re = findPattern(opts);
  if (!re) return [];
  const out: FindMatch[] = [];
  for (const slide of chosenSlides(deck, opts.slides)) {
    for (const h of hosts(slide, opts.notes === true)) {
      let occurrence = 0;
      for (const n of h.nodes) {
        for (const m of n.text.matchAll(re)) {
          const from = Math.max(0, m.index - 30);
          const to = Math.min(n.text.length, m.index + m[0].length + 30);
          out.push({ slide: slide.id, object: h.object, occurrence: occurrence++, context: `${from > 0 ? '…' : ''}${n.text.slice(from, to)}${to < n.text.length ? '…' : ''}` });
        }
      }
    }
  }
  return out;
}

export const textReplace = defineCommand({
  id: 'text.replace',
  title: 'Replace',
  description:
    'Replace text in text boxes, shapes, tables and blocks (and the speaker notes with `notes`): every match of `query` on `slides` (every slide when absent), or only the match `target` names. `matchCase` and `wholeWord` refine the search; `replacement` is literal text. Returns how many were replaced.',
  args: z.object({
    query: z.string().min(1),
    replacement: z.string(),
    matchCase: z.boolean().default(false),
    wholeWord: z.boolean().default(false),
    slides: z.array(IdSchema).optional(),
    notes: z.boolean().default(false),
    /** One match to replace, as `findMatches` numbers them. */
    target: z.object({ slide: IdSchema, object: IdSchema.nullable(), occurrence: z.number().int().nonnegative() }).optional(),
  }),
  run(deck: Draft<Deck>, args) {
    const re = findPattern(args)!;
    let replaced = 0;
    const slides = args.target ? chosenSlides(deck, [args.target.slide]) : chosenSlides(deck, args.slides);
    for (const slide of slides) {
      for (const h of hosts(slide as Slide, args.notes || args.target?.object === null)) {
        if (args.target && h.object !== args.target.object) continue;
        let occurrence = 0;
        for (const n of h.nodes) {
          n.text = n.text.replace(re, (m) => {
            const hit = !args.target || occurrence === args.target.occurrence;
            occurrence++;
            if (!hit) return m;
            replaced++;
            return args.replacement;
          });
        }
      }
    }
    if (args.target && replaced === 0) throw new CommandError('that match is no longer there');
    // An empty text node is not valid rich text: drop any a replacement emptied.
    for (const slide of slides) pruneEmpty(slide);
    return { replaced };
  },
});

/** Remove text nodes left empty by a replacement. */
function pruneEmpty(value: unknown): void {
  if (Array.isArray(value)) {
    for (let i = value.length - 1; i >= 0; i--) {
      if (isTextNode(value[i]) && (value[i] as TextNode).text === '') value.splice(i, 1);
      else pruneEmpty(value[i]);
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) pruneEmpty(v);
  }
}
