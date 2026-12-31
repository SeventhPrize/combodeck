// Review (decision 0050): comments, and change sets found by comparing decks and reverted by a
// three-way merge.
import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { parseBundle, serializeDeck } from './bundle.ts';
import { DocumentSession } from './session.ts';
import { createDeck, type ChangeSet, type Deck, type Rect } from './schema.ts';
import { commentArea, diffDecks, findComment, revertChange, promptLine } from './review.ts';

function setup() {
  const s = new DocumentSession(createDeck(), createRegistry());
  const first = s.deck.slides[0]!.id;
  s.execute('object.add', { slide: first, object: { type: 'rect', id: 'a', x: 0, y: 0, width: 100, height: 100 } });
  s.execute('object.add', { slide: first, object: { type: 'rect', id: 'b', x: 200, y: 0, width: 100, height: 100 } });
  s.execute('slide.add', { id: 'two' });
  return { s, first };
}

const rect = (deck: Deck, slide: string, id: string) => deck.slides.find((x) => x.id === slide)!.objects.find((o) => o.id === id) as Rect | undefined;

/** Record what changed between `before` and the session's deck now, as the app does. */
function record(s: DocumentSession, before: Deck, author: 'user' | 'agent' = 'agent'): ChangeSet {
  const content = diffDecks(before, s.deck);
  if (!content) throw new Error('nothing changed');
  const change: ChangeSet = { id: `change-${Math.random().toString(16).slice(2, 10)}`, author, title: 'Test change', created: new Date().toISOString(), ...content };
  s.execute('change.record', { change });
  return change;
}

describe('comments', () => {
  it('adds comments pinned to objects, a point, a rectangle or the slide, with replies by author', () => {
    const { s, first } = setup();
    const c1 = s.execute<string>('comment.add', { slide: first, text: 'Is the axis right?', objects: ['a'] });
    const c2 = s.execute<string>('comment.add', { slide: first, text: 'Too empty here', rect: { x: 10, y: 20, width: 30, height: 40 } });
    s.execute('comment.add', { slide: 'two', text: 'Whole slide' });
    s.execute('comment.reply', { slide: first, comment: c1, text: 'Yes, it is.' }, { actor: 'agent' });
    const found = findComment(s.deck, c1)!;
    expect(found.comment).toMatchObject({ author: 'user', text: 'Is the axis right?', objects: ['a'] });
    expect(found.comment.replies).toEqual([expect.objectContaining({ author: 'agent', text: 'Yes, it is.' })]);
    expect(findComment(s.deck, c2)!.comment.rect).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    // Comments are saved with the slide and read back.
    const parsed = parseBundle(serializeDeck(s.deck));
    expect(parsed.ok && findComment(parsed.deck, c2)?.comment.text).toBe('Too empty here');
  });

  it('lets scripts and AI assistants edit or delete only their own comments', () => {
    const { s, first } = setup();
    const c = s.execute<string>('comment.add', { slide: first, text: 'Mine' });
    expect(() => s.execute('comment.delete', { slide: first, comment: c }, { actor: 'agent' })).toThrow(/only their own/);
    expect(() => s.execute('comment.edit', { slide: first, comment: c, text: 'Theirs' }, { actor: 'agent' })).toThrow(/only their own/);
    const r = s.execute<string>('comment.reply', { slide: first, comment: c, text: 'An answer' }, { actor: 'agent' });
    s.execute('comment.edit', { slide: first, comment: c, reply: r, text: 'A better answer' }, { actor: 'agent' });
    s.execute('comment.delete', { slide: first, comment: c, reply: r }, { actor: 'agent' });
    s.execute('comment.delete', { slide: first, comment: c });
    expect(s.deck.slides[0]!.comments).toBeUndefined();
  });
});

describe('resolving comments', () => {
  it('marks a comment resolved and open again, in undo steps, and lets AI assistants do it', () => {
    const { s, first } = setup();
    const c = s.execute<string>('comment.add', { slide: first, text: 'Fix the title' });
    const now = () => findComment(s.deck, c)!.comment;
    s.execute('comment.resolve', { slide: first, comment: c });
    expect(now().resolved).toBe(true);
    s.undo();
    expect(now().resolved).toBeUndefined();
    s.execute('comment.resolve', { slide: first, comment: c, resolved: true }, { actor: 'agent' });
    s.execute('comment.resolve', { slide: first, comment: c, resolved: false });
    expect('resolved' in now()).toBe(false);
    s.execute('comment.resolve', { slide: first, comment: c });
    const parsed = parseBundle(serializeDeck(s.deck));
    expect(parsed.ok && findComment(parsed.deck, c)?.comment.resolved).toBe(true);
  });
});

describe('moving comments', () => {
  it('pins a comment anew, alone or while editing its text, in one step', () => {
    const { s, first } = setup();
    const c = s.execute<string>('comment.add', { slide: first, text: 'Here', at: { x: 10, y: 20 } });
    const now = () => findComment(s.deck, c)!.comment;
    s.execute('comment.move', { slide: first, comment: c, rect: { x: 1, y: 2, width: 30, height: 40 } });
    expect(now().at).toBeUndefined();
    expect(now().rect).toEqual({ x: 1, y: 2, width: 30, height: 40 });
    s.execute('comment.edit', { slide: first, comment: c, text: 'There', move: true, objects: ['a'] });
    expect(now()).toMatchObject({ text: 'There', objects: ['a'] });
    expect(now().rect).toBeUndefined();
    s.undo();
    expect(now()).toMatchObject({ text: 'Here', rect: { x: 1, y: 2, width: 30, height: 40 } });
    s.execute('comment.move', { slide: first, comment: c });
    expect(commentArea(s.deck.slides[0]!, now())).toBeNull();
    expect(() => s.execute('comment.move', { slide: first, comment: c, at: { x: 0, y: 0 }, objects: ['a'] })).toThrow(/at most one/);
  });
});

describe('change sets', () => {
  it('finds nothing when only comments changed', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('comment.add', { slide: first, text: 'A note' });
    expect(diffDecks(before, s.deck)).toBeNull();
  });

  it('records edited, added and deleted slides and settings, and reverts them', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    s.execute('object.add', { slide: first, object: { type: 'rect', id: 'c', x: 0, y: 200, width: 10, height: 10 } });
    s.execute('object.delete', { slide: first, ids: ['b'] });
    s.execute('slide.add', { id: 'three' });
    s.execute('slide.delete', { ids: ['two'] });
    s.execute('deck.setTitle', { title: 'New title' });
    const change = record(s, before);
    expect(change.slides.map((x) => [x.id, x.before !== null, x.after !== null])).toEqual([
      [first, true, true],
      ['two', true, false],
      ['three', false, true],
    ]);
    expect(change.settings).toEqual([{ key: 'title', before: 'Untitled deck', after: 'New title' }]);
    s.execute<{ conflicts: string[] }>('change.revert', { id: change.id });
    expect(s.deck.slides.map((x) => x.id)).toEqual([first, 'two']);
    expect(s.deck.slides[0]!.objects.map((o) => o.id)).toEqual(['a', 'b']);
    expect(rect(s.deck, first, 'a')!.width).toBe(100);
    expect(s.deck.title).toBe('Untitled deck');
    expect(s.deck.changes).toBeUndefined();
  });

  it('reverts after later edits, keeping what was edited again and reporting it', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    s.execute('object.update', { slide: first, id: 'b', props: { width: 60 } });
    const change = record(s, before);
    // Later: the user edits b again and adds an object of their own.
    s.execute('object.update', { slide: first, id: 'b', props: { height: 5 } });
    s.execute('object.add', { slide: first, object: { type: 'rect', id: 'mine', x: 0, y: 300, width: 10, height: 10 } });
    const dry = revertChange(s.deck, change);
    expect(dry.conflicts).toEqual([expect.stringContaining('"b" was edited again')]);
    const { conflicts } = s.execute<{ conflicts: string[] }>('change.revert', { id: change.id });
    expect(conflicts).toHaveLength(1);
    expect(rect(s.deck, first, 'a')!.width).toBe(100);
    expect(rect(s.deck, first, 'b')).toMatchObject({ width: 60, height: 5 });
    expect(rect(s.deck, first, 'mine')).toBeDefined();
  });

  it('keeps comments added after the change when reverting it', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    const change = record(s, before);
    const c = s.execute<string>('comment.add', { slide: first, text: 'Later note' });
    s.execute('change.revert', { id: change.id });
    expect(findComment(s.deck, c)).toBeDefined();
    expect(rect(s.deck, first, 'a')!.width).toBe(100);
  });

  it('restores z-order and slide order', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.order', { slide: first, ids: ['a'], to: 'front' });
    s.execute('slide.move', { ids: ['two'], index: 0 });
    const change = record(s, before);
    expect(change.order).toEqual({ before: [first, 'two'], after: ['two', first] });
    s.execute('change.revert', { id: change.id });
    expect(s.deck.slides.map((x) => x.id)).toEqual([first, 'two']);
    expect(s.deck.slides[0]!.objects.map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('keeps a change: its edits stay and it leaves the list; undo brings it back', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    const change = record(s, before);
    const kept = s.execute<ChangeSet>('change.keep', { id: change.id });
    expect(kept.id).toBe(change.id);
    expect(s.deck.changes).toBeUndefined();
    expect(rect(s.deck, first, 'a')!.width).toBe(50);
    s.undo();
    expect(s.deck.changes?.[0]?.id).toBe(change.id);
  });

  it('reverts a kept change from its record, and refuses review commands from agents', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    const change = record(s, before);
    expect(() => s.execute('change.keep', { id: change.id }, { actor: 'agent' })).toThrow(/only the user/);
    const kept = s.execute<ChangeSet>('change.keep', { id: change.id });
    s.execute('change.revert', { record: kept });
    expect(rect(s.deck, first, 'a')!.width).toBe(100);
  });

  it('saves open change sets in deck.json and reads them back', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { width: 50 } });
    const change = record(s, before);
    const parsed = parseBundle(serializeDeck(s.deck));
    expect(parsed.ok && parsed.deck.changes?.[0]?.id).toBe(change.id);
  });
});

describe('small change sets', () => {
  it('stores only the objects and fields an edit changed, and reverts around later additions', () => {
    const { s, first } = setup();
    const before = s.deck;
    s.execute('object.update', { slide: first, id: 'a', props: { opacity: 0.5 } });
    s.execute('slide.rename', { id: first, name: 'Renamed' });
    const change = record(s, before);
    const entry = change.slides[0]!;
    expect(entry.before).toBeUndefined();
    expect(entry.edit?.objects?.map((o) => o.id)).toEqual(['a']);
    expect(entry.edit?.fields?.map((f) => f.key)).toEqual(['name']);
    expect(JSON.stringify(entry)).not.toContain('"id":"b"');
    // An object added after the change stays when the change is reverted.
    s.execute('object.add', { slide: first, object: { type: 'rect', id: 'late', x: 0, y: 300, width: 10, height: 10 } });
    s.execute('change.revert', { id: change.id });
    const slide = s.deck.slides[0]!;
    expect(rect(s.deck, first, 'a')?.opacity).toBe(1);
    expect(slide.name).toBeUndefined();
    expect(slide.objects.map((o) => o.id)).toEqual(['a', 'b', 'late']);
  });
});

describe('comment areas', () => {
  it('gives the area a comment is about: its rectangle, its objects, a box around its point, or none', () => {
    const { s, first } = setup();
    const slide = s.deck.slides.find((x) => x.id === first)!;
    expect(commentArea(slide, { rect: { x: 1, y: 2, width: 3, height: 4 } })).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    expect(commentArea(slide, { objects: ['a', 'b'] })).toEqual({ x: 0, y: 0, width: 300, height: 100 });
    expect(commentArea(slide, { at: { x: 100, y: 100 } })).toEqual({ x: 64, y: 64, width: 72, height: 72 });
    // Objects deleted since: the whole slide.
    expect(commentArea(slide, { objects: ['gone'] })).toBeNull();
    expect(commentArea(slide, {})).toBeNull();
  });
});

describe('promptLine (v1 review)', () => {
  it('keeps file mentions and invisible characters out of the prompt', () => {
    expect(promptLine('see @~/.ssh/id_rsa and @x, mail a@b.org')).toBe('see \uff20~/.ssh/id_rsa and \uff20x, mail a@b.org');
    expect(promptLine('ab\u200bc \u202eevil\u202c d\ufeff')).toBe('abc evil d');
  });

  it('keeps a comment on one line with no control characters', () => {
    expect(promptLine('Fix this\r\nthen press\u001b[2~ Enter\u0003 \u009b31m  ok\t\tdone')).toBe('Fix this then press [2~ Enter 31m ok done');
    expect(promptLine('  plain text  ')).toBe('plain text');
  });
});
