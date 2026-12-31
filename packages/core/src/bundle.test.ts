import { describe, expect, it } from 'vitest';
import {
  DECK_FILE,
  diffBundle,
  formatBundleErrors,
  jsonDepth,
  MAX_JSON_DEPTH,
  mergeExternal,
  parseBundle,
  serializeDeck,
  slideIdFromPath,
  slidePath,
} from './bundle.ts';
import { createDeck, type Deck } from './schema.ts';

function sample(): Deck {
  return {
    ...createDeck('Talk'),
    slides: [
      { id: 's1', objects: [{ type: 'rect', id: 'r1', x: 10, y: 20, width: 100, height: 50, rotation: 0, opacity: 1, cornerRadius: 0, fill: '#ff0000', stroke: null }] },
      { id: 's2', objects: [] },
    ],
  };
}

describe('bundle serialization', () => {
  it('round-trips a deck through its files', () => {
    const deck = sample();
    const files = serializeDeck(deck);
    expect([...files.keys()]).toEqual([DECK_FILE, 'slides/s1.json', 'slides/s2.json']);
    expect(JSON.parse(files.get(DECK_FILE)!).slides).toEqual(['s1', 's2']);
    expect(files.get('slides/s2.json')).toBe('{\n  "id": "s2",\n  "objects": []\n}\n');
    const parsed = parseBundle(files);
    expect(parsed).toEqual({ ok: true, deck });
  });

  it('fills defaults for terse hand-written files', () => {
    const files = new Map([
      [DECK_FILE, '{"format":"combodeck","version":1,"slides":["a"]}'],
      ['slides/a.json', '{"id":"a","objects":[{"type":"rect","id":"box","x":0,"y":0,"width":10,"height":10}]}'],
    ]);
    const parsed = parseBundle(files);
    if (!parsed.ok) throw new Error(formatBundleErrors(parsed.errors));
    expect(parsed.deck.units).toBe('in');
    expect(parsed.deck.slides[0]?.objects[0]).toMatchObject({ rotation: 0, stroke: null });
  });

  it('reports every problem with its file', () => {
    const files = new Map([
      [DECK_FILE, '{"format":"combodeck","version":1,"slides":["a","b","c","d"]}'],
      ['slides/a.json', '{"id":"a","objects":[{"type":"rect","id":"x","x":0,"y":0,"width":-1,"height":1}]}'],
      ['slides/b.json', '{ not json'],
      ['slides/c.json', '{"id":"zzz","objects":[]}'],
    ]);
    const parsed = parseBundle(files);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const text = formatBundleErrors(parsed.errors);
    expect(text).toContain('slides/a.json: objects.0.width');
    expect(text).toContain('slides/b.json: invalid JSON');
    expect(text).toContain('slides/c.json: id is "zzz"');
    expect(text).toContain('slides/d.json: missing');
  });

  it('rejects unknown keys, duplicate ids and bad parents', () => {
    const files = new Map([
      [DECK_FILE, '{"format":"combodeck","version":1,"slides":["a","b"]}'],
      ['slides/a.json', '{"id":"a","colour":"red","objects":[]}'],
      ['slides/b.json', '{"id":"b","parent":"nope","objects":[]}'],
    ]);
    const parsed = parseBundle(files);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(formatBundleErrors(parsed.errors)).toMatch(/colour/);
    expect(formatBundleErrors(parsed.errors)).toMatch(/parent "nope"/);
  });

  it('rejects object ids shared between slides', () => {
    const deck = sample();
    deck.slides[1] = { id: 's2', objects: [{ ...deck.slides[0]!.objects[0]! }] };
    const parsed = parseBundle(serializeDeck(deck));
    expect(parsed.ok).toBe(false);
  });

  it('ignores slide files that deck.json does not list', () => {
    const files = serializeDeck(sample());
    files.set('slides/orphan.json', '{ broken');
    expect(parseBundle(files).ok).toBe(true);
  });

  it('refuses a slide file nested too deeply to walk (v1 review)', () => {
    const files = serializeDeck(sample());
    let deep: unknown = { type: 'rect' };
    for (let i = 0; i < 100_000; i++) deep = { type: 'group', objects: [deep] };
    // Built as text: JSON.stringify of this would itself overflow.
    const text = '{"id":"s1","objects":' + '['.repeat(50_000) + ']'.repeat(50_000) + '}';
    files.set(slidePath('s1'), text);
    const r = parseBundle(files);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toMatch(/nested more than/);
    expect(jsonDepth(deep, MAX_JSON_DEPTH)).toBeGreaterThan(MAX_JSON_DEPTH);
    expect(jsonDepth({ a: [1, { b: 2 }] })).toBe(3);
  });

  it('maps slide paths both ways', () => {
    expect(slidePath('abc')).toBe('slides/abc.json');
    expect(slideIdFromPath('slides/abc.json')).toBe('abc');
    expect(slideIdFromPath('deck.json')).toBeUndefined();
  });
});

describe('diffBundle', () => {
  it('writes changed files with deck.json last and removes deleted slides', () => {
    const before = serializeDeck(sample());
    const deck = sample();
    deck.title = 'New';
    deck.slides = [{ ...deck.slides[0]!, objects: [] }, { id: 's3', objects: [] }];
    const { write, remove } = diffBundle(before, serializeDeck(deck));
    expect(write.map(([p]) => p)).toEqual(['slides/s1.json', 'slides/s3.json', DECK_FILE]);
    expect(remove).toEqual(['slides/s2.json']);
  });

  it('is empty when nothing changed', () => {
    expect(diffBundle(serializeDeck(sample()), serializeDeck(sample()))).toEqual({ write: [], remove: [] });
  });
});

describe('mergeExternal', () => {
  it('takes changed files from disk and keeps unsaved in-app edits elsewhere', () => {
    const current = sample();
    current.slides[0]!.objects = []; // unsaved in-app edit on s1
    const disk = sample();
    disk.slides[1] = { id: 's2', objects: [{ ...disk.slides[0]!.objects[0]!, id: 'r2' }] };
    const merged = mergeExternal(current, disk, new Set(['slides/s2.json']));
    expect(merged.slides[0]!.objects).toEqual([]);
    expect(merged.slides[1]!.objects[0]!.id).toBe('r2');
  });

  it('follows the slide order and settings of a changed deck.json', () => {
    const current = sample();
    const disk = { ...sample(), title: 'Renamed' };
    disk.slides = [disk.slides[1]!, { id: 'new', objects: [] }, disk.slides[0]!];
    const merged = mergeExternal(current, disk, new Set([DECK_FILE, 'slides/new.json']));
    expect(merged.title).toBe('Renamed');
    expect(merged.slides.map((s) => s.id)).toEqual(['s2', 'new', 's1']);
  });
});
