import { describe, expect, it } from 'vitest';
import { createRegistry, cropImage } from './builtins.ts';
import { createDeck, SlideObjectSchema, type Deck, type Group, type ImageObject } from './schema.ts';
import { objectBounds } from './transform.ts';

const picture = (extra: Partial<ImageObject> = {}): ImageObject =>
  SlideObjectSchema.parse({ type: 'image', id: 'pic', src: 'assets/a.png', x: 100, y: 50, width: 200, height: 100, ...extra }) as ImageObject;

const none = { left: 0, top: 0, right: 0, bottom: 0 };

describe('picture crop', () => {
  it('trims the box around the part that stays and keeps the image in place', () => {
    const c = cropImage(picture(), { left: 0.25, top: 0, right: 0, bottom: 0.5 });
    expect(c).toMatchObject({ x: 150, y: 50, width: 150, height: 50, crop: { left: 0.25, bottom: 0.5 } });
  });

  it('grows back when the crop is relaxed, and drops the crop at zero', () => {
    const c = cropImage(picture(), { left: 0.25, top: 0.1, right: 0.25, bottom: 0.1 });
    const back = cropImage(c, none);
    expect(back.crop).toBeUndefined();
    expect(back.x).toBeCloseTo(100);
    expect(back.y).toBeCloseTo(50);
    expect(back.width).toBeCloseTo(200);
    expect(back.height).toBeCloseTo(100);
  });

  it('keeps a rotated picture in place', () => {
    const p = picture({ rotation: 90 });
    // Trim the right half of the image: with a quarter turn it is the bottom half on the slide.
    const c = cropImage(p, { ...none, right: 0.5 });
    expect(c.width).toBeCloseTo(100);
    const cx = c.x + c.width / 2;
    const cy = c.y + c.height / 2;
    expect(cx).toBeCloseTo(200);
    expect(cy).toBeCloseTo(50);
  });

  it('runs as a command and rejects a crop that leaves nothing', () => {
    const deck: Deck = { ...createDeck(), slides: [{ id: 's1', objects: [picture()] }] };
    const reg = createRegistry();
    const { deck: next } = reg.run(deck, 'image.crop', { slide: 's1', id: 'pic', crop: { left: 0.5 } });
    expect(next.slides[0]!.objects[0]).toMatchObject({ width: 100, crop: { left: 0.5, top: 0, right: 0, bottom: 0 } });
    expect(() => reg.run(deck, 'image.crop', { slide: 's1', id: 'pic', crop: { left: 0.6, right: 0.4 } })).toThrow();
  });
});

describe('clipping masks', () => {
  const rect = (id: string, x: number, w: number) => SlideObjectSchema.parse({ type: 'rect', id, x, y: 0, width: w, height: 100 });
  it('groups with the topmost object as mask; bounds are the mask', () => {
    const deck: Deck = { ...createDeck(), slides: [{ id: 's1', objects: [rect('a', 0, 300), rect('m', 50, 100)] }] };
    const reg = createRegistry();
    const { deck: next, result } = reg.run(deck, 'object.group', { slide: 's1', ids: ['a', 'm'], clip: true });
    const g = next.slides[0]!.objects[0] as Group;
    expect(g).toMatchObject({ id: (result as { id: string }).id, clip: true });
    expect(objectBounds(g)).toEqual({ minX: 50, minY: 0, maxX: 150, maxY: 100 });
    const { deck: plain } = reg.run(next, 'group.setClip', { slide: 's1', id: g.id, clip: false });
    const pg = plain.slides[0]!.objects[0] as Group;
    expect(pg.clip).toBeUndefined();
    expect(objectBounds(pg).maxX).toBe(300);
  });
});

describe('editing aids', () => {
  it('sets guides, the grid and the nudge distance, and removes them again', () => {
    const reg = createRegistry();
    let d: Deck = { ...createDeck(), slides: [{ id: 's1', objects: [] }] };
    d = reg.run(d, 'deck.setGuides', { x: [480] }).deck;
    d = reg.run(d, 'deck.setGuides', { y: [100, 200] }).deck;
    expect(d.guides).toEqual({ x: [480], y: [100, 200] });
    d = reg.run(d, 'deck.setGrid', { snap: true }).deck;
    expect(d.grid).toEqual({ spacing: 36, show: false, snap: true });
    d = reg.run(d, 'deck.setNudge', { nudge: 4.5 }).deck;
    expect(d.nudge).toBe(4.5);
    d = reg.run(d, 'deck.setGuides', { x: [], y: [] }).deck;
    d = reg.run(d, 'deck.setNudge', { nudge: null }).deck;
    expect(d.guides).toBeUndefined();
    expect(d.nudge).toBeUndefined();
  });
});
