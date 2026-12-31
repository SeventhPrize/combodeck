/**
 * Review (decision 0050): comments on slides, and change sets that group edits for review.
 *
 * A change set is found by comparing the deck before and after a stretch of editing (an AI
 * assistant's turn, or the user's own edits while Track Changes is on), not by recording each
 * command: Immer's structural sharing makes the comparison cheap, and it sees every way the deck
 * can change. Reverting is a three-way merge (before, after, now) per slide, per object and per
 * setting, so a change can be reverted after later edits; anything edited again since is left as
 * it is and reported as a conflict.
 */
import { current, type Draft } from 'immer';
import { z } from 'zod';
import { CommandError, defineCommand, type CommandEnv } from './commands.ts';
import {
  ChangeSetSchema,
  IdSchema,
  newId,
  type Author,
  type ChangeSet,
  type ChangeObject,
  type ChangeSetting,
  type ChangeSlide,
  type SlideEdit,
  type Comment,
  type Deck,
  type Slide,
  type SlideObject,
} from './schema.ts';
import { walkObjects } from './schema.ts';
import { objectBounds, unionBounds } from './transform.ts';

/** Deck settings a change set does not track: the format, the review data itself, and cached live values. */
const UNTRACKED_SETTINGS = new Set(['format', 'version', 'slides', 'changes', 'values']);

function stable(v: unknown): string {
  return JSON.stringify(v ?? null, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );
}

/** Deep equality of JSON values (undefined fields ignored). */
export function sameValue(a: unknown, b: unknown): boolean {
  return a === b || stable(a) === stable(b);
}

/** A slide without its comments: what a change set stores and compares. */
export function withoutComments(slide: Slide): Slide {
  if (!slide.comments) return slide;
  const { comments: _comments, ...rest } = slide;
  return rest as Slide;
}

function sameSlide(a: Slide, b: Slide): boolean {
  return a === b || sameValue(withoutComments(a), withoutComments(b));
}

/** Slide fields a slide edit does not list: its id, and the objects and comments it handles itself. */
const SLIDE_OWN = new Set(['id', 'objects', 'comments']);

/** What changed on a slide, stored small: the objects and fields that changed, and the object ids. */
export function slideEdit(before: Slide, after: Slide): SlideEdit {
  const b = new Map(before.objects.map((o) => [o.id, o] as const));
  const a = new Map(after.objects.map((o) => [o.id, o] as const));
  const objects: ChangeObject[] = [];
  for (const id of new Set([...b.keys(), ...a.keys()])) {
    const bo = b.get(id);
    const ao = a.get(id);
    if (!sameValue(bo, ao)) objects.push({ id, before: bo ?? null, after: ao ?? null });
  }
  const fields: NonNullable<SlideEdit['fields']> = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (SLIDE_OWN.has(key)) continue;
    const bv = (before as Record<string, unknown>)[key];
    const av = (after as Record<string, unknown>)[key];
    if (!sameValue(bv, av)) fields.push({ key, ...(bv === undefined ? {} : { before: bv }), ...(av === undefined ? {} : { after: av }) });
  }
  const idsBefore = before.objects.map((o) => o.id);
  const idsAfter = after.objects.map((o) => o.id);
  return {
    ids: sameValue(idsBefore, idsAfter) ? { before: idsBefore } : { before: idsBefore, after: idsAfter },
    ...(objects.length ? { objects } : {}),
    ...(fields.length ? { fields } : {}),
  };
}

/**
 * A slide edit made whole again around the slide as it is now: the objects and fields the change
 * did not touch are taken from `now` (with their later edits), the rest from the edit.
 */
export function expandEdit(now: Slide, edit: SlideEdit): { before: Slide; after: Slide } {
  const changed = new Map((edit.objects ?? []).map((o) => [o.id, o] as const));
  const current = new Map(now.objects.map((o) => [o.id, o] as const));
  const side = (pick: 'before' | 'after'): Slide => {
    const out: Record<string, unknown> = { ...withoutComments(now) };
    for (const f of edit.fields ?? []) {
      const v = f[pick];
      if (v === undefined) delete out[f.key];
      else out[f.key] = v;
    }
    const ids = pick === 'before' ? edit.ids.before : (edit.ids.after ?? edit.ids.before);
    out['objects'] = ids.flatMap((id) => {
      const c = changed.get(id);
      const o = c ? c[pick] : current.get(id);
      return o ? [o] : [];
    });
    return out as Slide;
  };
  return { before: side('before'), after: side('after') };
}

/** What a slide looked like before a change, as far as the deck now allows: null if there was none. */
export function slideBeforeChange(deck: Deck, entry: ChangeSlide): Slide | null {
  if (!entry.edit) return entry.before ?? null;
  const now = deck.slides.find((s) => s.id === entry.id);
  return now ? expandEdit(now, entry.edit).before : null;
}

/** What changed between two versions of a deck, or null if nothing did (comments do not count). */
export type ChangeContent = Pick<ChangeSet, 'slides' | 'order' | 'settings'>;

export function diffDecks(before: Deck, after: Deck): ChangeContent | null {
  const slides: ChangeSlide[] = [];
  const beforeIndex = new Map(before.slides.map((s, i) => [s.id, i] as const));
  const afterIndex = new Map(after.slides.map((s, i) => [s.id, i] as const));
  for (const [i, b] of before.slides.entries()) {
    const ai = afterIndex.get(b.id);
    const a = ai === undefined ? undefined : after.slides[ai];
    if (a && sameSlide(b, a)) continue;
    slides.push(a ? { id: b.id, index: i, edit: slideEdit(b, a) } : { id: b.id, index: i, before: withoutComments(b), after: null });
  }
  for (const [i, a] of after.slides.entries()) {
    if (beforeIndex.has(a.id)) continue;
    slides.push({ id: a.id, index: i, before: null, after: withoutComments(a) });
  }
  const content: ChangeContent = { slides };
  const kept = (ids: string[], other: Map<string, number>) => ids.filter((id) => other.has(id));
  const beforeOrder = before.slides.map((s) => s.id);
  const afterOrder = after.slides.map((s) => s.id);
  if (!sameValue(kept(beforeOrder, afterIndex), kept(afterOrder, beforeIndex))) content.order = { before: beforeOrder, after: afterOrder };
  const settings: ChangeSetting[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of [...keys].sort()) {
    if (UNTRACKED_SETTINGS.has(key)) continue;
    const b = (before as Record<string, unknown>)[key];
    const a = (after as Record<string, unknown>)[key];
    if (sameValue(b, a)) continue;
    settings.push({ key, ...(b === undefined ? {} : { before: b }), ...(a === undefined ? {} : { after: a }) });
  }
  if (settings.length) content.settings = settings;
  return slides.length || content.order || settings.length ? content : null;
}

/** The ids of the slides a change set touched, in deck order where possible. */
export function changedSlideIds(change: Pick<ChangeSet, 'slides'>): string[] {
  return change.slides.map((s) => s.id);
}

/** The top-level objects of a slide a change set touched there (added, removed or edited). */
export function changedObjectIds(entry: ChangeSlide): string[] {
  if (entry.edit) return (entry.edit.objects ?? []).map((o) => o.id);
  const b = new Map((entry.before?.objects ?? []).map((o) => [o.id, o] as const));
  const a = new Map((entry.after?.objects ?? []).map((o) => [o.id, o] as const));
  const ids: string[] = [];
  for (const id of new Set([...b.keys(), ...a.keys()])) if (!sameValue(b.get(id), a.get(id))) ids.push(id);
  return ids;
}

export interface RevertResult {
  deck: Deck;
  /** Parts left as they are because they were edited again after the change. */
  conflicts: string[];
}

function mergeObjects(now: SlideObject[], before: SlideObject[], after: SlideObject[], where: string, conflicts: string[]): SlideObject[] {
  const b = new Map(before.map((o) => [o.id, o] as const));
  const a = new Map(after.map((o) => [o.id, o] as const));
  const c = new Map(now.map((o) => [o.id, o] as const));
  /** An object as it should be after reverting, or undefined to leave it out. */
  const resolve = (o: SlideObject): SlideObject | undefined => {
    const ao = a.get(o.id);
    const bo = b.get(o.id);
    if (!ao) return o; // not in the change's result: added later, or re-added
    if (sameValue(ao, o)) return bo; // as the change left it: back to before (or gone, if the change added it)
    if (bo && sameValue(bo, ao)) return o; // the change did not touch it
    conflicts.push(`${where}: "${o.name ?? o.id}" was edited again after the change`);
    return o;
  };
  for (const [id, ao] of a) {
    if (!c.has(id) && !sameValue(b.get(id), ao)) conflicts.push(`${where}: "${ao.name ?? id}" was deleted after the change`);
  }
  const sameIds = now.length === after.length && now.every((o, i) => o.id === after[i]!.id);
  const out: SlideObject[] = [];
  if (sameIds) {
    // The slide's objects are as the change left them: take the order from before.
    const done = new Set<string>();
    for (const bo of before) {
      const co = c.get(bo.id);
      const r = co ? resolve(co) : a.has(bo.id) ? undefined : bo;
      if (r) out.push(r);
      done.add(bo.id);
    }
    for (const co of now) {
      if (done.has(co.id)) continue;
      const r = resolve(co);
      if (r) out.push(r);
    }
    return out;
  }
  for (const co of now) {
    const r = resolve(co);
    if (r) out.push(r);
  }
  // Objects the change deleted come back next to the object that preceded them before.
  for (const [i, bo] of before.entries()) {
    if (a.has(bo.id) || c.has(bo.id)) continue;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((o) => o.id === before[j]!.id);
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    out.splice(at, 0, bo);
  }
  return out;
}

function mergeSlide(now: Slide, before: Slide, after: Slide, where: string, conflicts: string[]): Slide {
  const out: Record<string, unknown> = { ...now };
  const keys = new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(now)]);
  for (const key of keys) {
    if (key === 'id' || key === 'objects' || key === 'comments') continue;
    const b = (before as Record<string, unknown>)[key];
    const a = (after as Record<string, unknown>)[key];
    const c = (now as Record<string, unknown>)[key];
    if (sameValue(a, c)) {
      if (b === undefined) delete out[key];
      else out[key] = b;
    } else if (!sameValue(a, b)) conflicts.push(`${where}: its ${key} was edited again after the change`);
  }
  out['objects'] = mergeObjects(now.objects, before.objects, after.objects, where, conflicts);
  return out as Slide;
}

/**
 * The deck with `change` reverted. Parts edited again since the change keep their later edits and
 * are listed in `conflicts`; everything else goes back to how it was before the change.
 */
export function revertChange(deck: Deck, change: Pick<ChangeSet, 'slides' | 'order' | 'settings'>): RevertResult {
  const conflicts: string[] = [];
  let slides = [...deck.slides];
  const name = (id: string): string => {
    const i = slides.findIndex((s) => s.id === id);
    return i >= 0 ? `Slide ${i + 1}` : `Slide "${id}"`;
  };
  for (const entry of change.slides) {
    const i = slides.findIndex((s) => s.id === entry.id);
    const now = i >= 0 ? slides[i] : undefined;
    if (entry.edit) {
      if (!now) {
        conflicts.push(`A slide the change edited was deleted later, so it stays deleted`);
        continue;
      }
      const { before, after } = expandEdit(now, entry.edit);
      const merged = mergeSlide(now, before, after, name(entry.id), conflicts);
      slides[i] = now.comments ? { ...merged, comments: now.comments } : merged;
      continue;
    }
    const { before = null, after = null } = entry;
    if (!before && after) {
      if (!now) continue;
      if (sameSlide(now, after)) slides.splice(i, 1);
      else conflicts.push(`${name(entry.id)} was edited again after the change added it, so it stays`);
    } else if (before && !after) {
      if (now) continue;
      slides.splice(Math.min(entry.index, slides.length), 0, before);
    } else if (before && after) {
      if (!now) {
        conflicts.push(`A slide the change edited was deleted later, so it stays deleted`);
        continue;
      }
      const merged = mergeSlide(now, before, after, name(entry.id), conflicts);
      slides[i] = now.comments ? { ...merged, comments: now.comments } : merged;
    }
  }
  if (change.order) {
    const ids = slides.map((s) => s.id);
    const present = new Set(ids);
    const afterOrder = change.order.after.filter((id) => present.has(id));
    const nowOrder = ids.filter((id) => afterOrder.includes(id));
    if (sameValue(afterOrder, nowOrder)) {
      const wanted = change.order.before.filter((id) => present.has(id));
      const slots = ids.map((id, k) => (wanted.includes(id) ? k : -1)).filter((k) => k >= 0);
      const byId = new Map(slides.map((s) => [s.id, s] as const));
      const next = [...slides];
      slots.forEach((slot, k) => {
        next[slot] = byId.get(wanted[k]!)!;
      });
      slides = next;
    } else conflicts.push('The slides were reordered again after the change, so their order stays');
  }
  const out: Record<string, unknown> = { ...deck, slides };
  for (const s of change.settings ?? []) {
    const now = out[s.key];
    if (sameValue(now, s.after)) {
      if (s.before === undefined) delete out[s.key];
      else out[s.key] = s.before;
    } else if (!sameValue(s.after, s.before)) conflicts.push(`The deck setting "${s.key}" was edited again after the change`);
  }
  return { deck: out as Deck, conflicts };
}

/** Every comment in the deck with its slide, in slide order. */
export function* deckComments(deck: Deck): Generator<{ slide: Slide; comment: Comment }> {
  for (const slide of deck.slides) for (const comment of slide.comments ?? []) yield { slide, comment };
}

/** The comment with this id, and its slide. */
export function findComment(deck: Deck, id: string): { slide: Slide; comment: Comment } | undefined {
  for (const found of deckComments(deck)) if (found.comment.id === id) return found;
  return undefined;
}

/** A rectangle in points from the slide's top left. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Half the side of the box around a point comment, in points. */
const POINT_AREA = 36;

/**
 * The area a comment is about, in points: its rectangle, the bounds of its objects (those still on
 * the slide, inside groups too), a box around its point, or null for the whole slide.
 */
export function commentArea(slide: Slide, comment: Pick<Comment, 'objects' | 'at' | 'rect'>): Area | null {
  if (comment.rect) return { ...comment.rect };
  if (comment.objects?.length) {
    const wanted = new Set(comment.objects);
    const found = [...walkObjects(slide.objects)].filter((o) => wanted.has(o.id));
    if (found.length) {
      const b = unionBounds(found.map(objectBounds));
      return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
    }
  }
  if (comment.at) return { x: comment.at.x - POINT_AREA, y: comment.at.y - POINT_AREA, width: 2 * POINT_AREA, height: 2 * POINT_AREA };
  return null;
}

// --- Commands -------------------------------------------------------------------------------

type DeckDraft = Draft<Deck>;

function author(env: CommandEnv): Author {
  return env.actor === 'agent' ? 'agent' : 'user';
}

function now(): string {
  return new Date().toISOString();
}

function slideDraft(deck: DeckDraft, id: string): Draft<Slide> {
  const slide = deck.slides.find((s) => s.id === id);
  if (!slide) throw new CommandError(`no slide "${id}"`);
  return slide;
}

function commentIds(deck: DeckDraft): Set<string> {
  const ids = new Set<string>();
  for (const s of deck.slides) for (const c of s.comments ?? []) {
    ids.add(c.id);
    for (const r of c.replies ?? []) ids.add(r.id);
  }
  return ids;
}

function freshCommentId(deck: DeckDraft, prefix: string): string {
  const taken = commentIds(deck);
  for (;;) {
    const id = newId(prefix);
    if (!taken.has(id)) return id;
  }
}

function commentDraft(deck: DeckDraft, slideId: string, id: string): Draft<Comment> {
  const slide = slideDraft(deck, slideId);
  const c = (slide.comments ?? []).find((x) => x.id === id);
  if (!c) throw new CommandError(`no comment "${id}" on slide "${slideId}"`);
  return c;
}

const PointSchema = z.strictObject({ x: z.number(), y: z.number() });
const RectSchema = z.strictObject({ x: z.number(), y: z.number(), width: z.number().nonnegative(), height: z.number().nonnegative() });

export const commentAdd = defineCommand({
  id: 'comment.add',
  title: 'New Comment',
  description:
    'Add a review comment to a slide, pinned to objects (`objects`), a point (`at`), a rectangle (`rect`, points from the top left) or, with none of these, the whole slide. Comments are never shown in the slide show or exports. Returns the comment id.',
  args: z.strictObject({
    slide: IdSchema,
    text: z.string().trim().min(1),
    objects: z.array(IdSchema).min(1).optional(),
    at: PointSchema.optional(),
    rect: RectSchema.optional(),
  }),
  run(deck, args, env) {
    const slide = slideDraft(deck, args.slide);
    const id = freshCommentId(deck, 'comment');
    const comment: Comment = {
      id,
      author: author(env),
      text: args.text,
      created: now(),
      ...(args.objects ? { objects: args.objects } : {}),
      ...(args.at ? { at: args.at } : {}),
      ...(args.rect ? { rect: args.rect } : {}),
    };
    (slide.comments ??= []).push(comment);
    return id;
  },
});

export const commentReply = defineCommand({
  id: 'comment.reply',
  title: 'Reply to Comment',
  description: "Add a reply to a comment's thread. AI assistants answer questions this way. Returns the reply id.",
  args: z.strictObject({ slide: IdSchema, comment: IdSchema, text: z.string().trim().min(1) }),
  run(deck, args, env) {
    const c = commentDraft(deck, args.slide, args.comment);
    const id = freshCommentId(deck, 'reply');
    (c.replies ??= []).push({ id, author: author(env), text: args.text, created: now() });
    return id;
  },
});

/** Where a comment is pinned: at most one of a point, a rectangle or objects; none is the whole slide. */
const AnchorArgs = { at: PointSchema.optional(), rect: RectSchema.optional(), objects: z.array(IdSchema).min(1).optional() };

/** Pin a comment somewhere else: the new anchor replaces the old one. */
function setAnchor(c: Comment, a: { at?: { x: number; y: number } | undefined; rect?: Area | undefined; objects?: string[] | undefined }): void {
  if ([a.at, a.rect, a.objects].filter((v) => v !== undefined).length > 1) throw new CommandError('give at most one of at, rect and objects');
  delete c.at;
  delete c.rect;
  delete c.objects;
  if (a.at) c.at = a.at;
  if (a.rect) c.rect = a.rect;
  if (a.objects) c.objects = a.objects;
}

export const commentEdit = defineCommand({
  id: 'comment.edit',
  title: 'Edit Comment',
  description:
    "Change a comment's text, or a reply's (`reply`). With `move: true` the comment is also pinned anew: to `at`, `rect` or `objects`, or with none of them to the whole slide. Scripts and AI assistants may edit only their own.",
  args: z.strictObject({ slide: IdSchema, comment: IdSchema, reply: IdSchema.optional(), text: z.string().trim().min(1), move: z.boolean().optional(), ...AnchorArgs }),
  run(deck, args, env) {
    const c = commentDraft(deck, args.slide, args.comment);
    const target = args.reply ? (c.replies ?? []).find((r) => r.id === args.reply) : c;
    if (!target) throw new CommandError(`no reply "${args.reply}"`);
    if (author(env) === 'agent' && target.author !== 'agent') throw new CommandError('scripts and AI assistants may edit only their own comments');
    target.text = args.text;
    if (args.move) {
      if (args.reply) throw new CommandError('a reply has no place of its own on the slide');
      setAnchor(c, args);
    }
  },
});

export const commentDelete = defineCommand({
  id: 'comment.delete',
  title: 'Delete Comment',
  description: 'Delete a comment with its thread, or one reply (`reply`). Scripts and AI assistants may delete only their own.',
  args: z.strictObject({ slide: IdSchema, comment: IdSchema, reply: IdSchema.optional() }),
  run(deck, args, env) {
    const slide = slideDraft(deck, args.slide);
    const c = commentDraft(deck, args.slide, args.comment);
    if (args.reply) {
      const r = (c.replies ?? []).find((x) => x.id === args.reply);
      if (!r) throw new CommandError(`no reply "${args.reply}"`);
      if (author(env) === 'agent' && r.author !== 'agent') throw new CommandError('scripts and AI assistants may delete only their own replies');
      c.replies = c.replies!.filter((x) => x.id !== args.reply);
      if (!c.replies.length) delete c.replies;
      return;
    }
    if (author(env) === 'agent' && c.author !== 'agent') throw new CommandError('scripts and AI assistants may delete only their own comments');
    slide.comments = (slide.comments ?? []).filter((x) => x.id !== args.comment);
    if (!slide.comments.length) delete slide.comments;
  },
});

export const commentMove = defineCommand({
  id: 'comment.move',
  title: 'Move Comment',
  description: 'Pin a comment anew: to a point `at`, a rectangle `rect` or `objects`; with none of them, to the whole slide.',
  args: z.strictObject({ slide: IdSchema, comment: IdSchema, ...AnchorArgs }),
  run(deck, args) {
    setAnchor(commentDraft(deck, args.slide, args.comment), args);
  },
});

export const commentResolve = defineCommand({
  id: 'comment.resolve',
  title: 'Resolve Comment',
  description:
    'Mark a comment as dealt with (`resolved: true`), or open it again (`false`). A resolved comment stays as a record: it is grayed out and has no marker on the slide.',
  args: z.strictObject({ slide: IdSchema, comment: IdSchema, resolved: z.boolean().default(true) }),
  run(deck, args) {
    const c = commentDraft(deck, args.slide, args.comment);
    if (args.resolved) c.resolved = true;
    else delete c.resolved;
  },
});

function noAgents(env: CommandEnv, what: string): void {
  if (author(env) === 'agent') throw new CommandError(`only the user may ${what} a change`);
}

export const changeRecord = defineCommand({
  id: 'change.record',
  title: 'Record Change',
  description: 'Add a change set for review (the app records these itself; decision 0050).',
  args: z.strictObject({ change: ChangeSetSchema }),
  run(deck, args, env) {
    noAgents(env, 'record');
    if ((deck.changes ?? []).some((c) => c.id === args.change.id)) throw new CommandError(`change "${args.change.id}" is already recorded`);
    (deck.changes ??= []).push(args.change);
  },
});

export const changeKeep = defineCommand({
  id: 'change.keep',
  title: 'Keep Change',
  description: 'Accept a change set: its edits stay and it leaves the review list. Returns the change set.',
  args: z.strictObject({ id: IdSchema }),
  run(deck, args, env) {
    noAgents(env, 'keep');
    const list = deck.changes ?? [];
    const i = list.findIndex((c) => c.id === args.id);
    if (i < 0) throw new CommandError(`no change "${args.id}"`);
    const [kept] = list.splice(i, 1);
    if (!list.length) delete deck.changes;
    return current(kept!) as ChangeSet;
  },
});

export const changeRevert = defineCommand({
  id: 'change.revert',
  title: 'Revert Change',
  description:
    'Undo a change set: what it touched goes back to how it was, except parts edited again since (listed in the result). Give the id of a change waiting for review, or a whole `record` (one already kept, from the history).',
  args: z.strictObject({ id: IdSchema.optional(), record: ChangeSetSchema.optional() }),
  run(deck, args, env) {
    noAgents(env, 'revert');
    const list = deck.changes ?? [];
    const i = args.id ? list.findIndex((c) => c.id === args.id) : -1;
    const change = i >= 0 ? (current(list[i]!) as ChangeSet) : args.record;
    if (!change) throw new CommandError(args.id ? `no change "${args.id}"` : 'give a change id or a record');
    if (i >= 0) {
      list.splice(i, 1);
      if (!list.length) delete deck.changes;
    }
    const before = current(deck) as Deck;
    const { deck: next, conflicts } = revertChange(before, change);
    const target = deck as unknown as Record<string, unknown>;
    for (const key of Object.keys(target)) if (!(key in next)) delete target[key];
    for (const [key, value] of Object.entries(next)) if (target[key] !== value && key !== 'changes') target[key] = value;
    return { change, conflicts };
  },
});

export const REVIEW_COMMANDS = [commentAdd, commentReply, commentEdit, commentDelete, commentMove, commentResolve, changeRecord, changeKeep, changeRevert] as const;

/**
 * Text to type into an assistant's prompt as one line (v1 review): control characters (C0, DEL, C1)
 * become spaces, so a comment cannot press Enter, Escape or send a terminal escape sequence for
 * the user, and runs of white space become one space. Invisible characters that reorder or hide
 * text (zero-width, bidirectional controls) are dropped. An `@` that starts a word becomes the
 * full-width ＠: assistants read `@path` in a typed prompt as "attach this file", so a comment in
 * someone else's deck could otherwise send a file such as `@~/.ssh/id_ed25519` along with the question.
 */
export function promptLine(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|\s)@(?=\S)/g, '$1\uff20');
}
