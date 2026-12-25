import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { defaultPictureBox, extensionOf, imageMime, imageSize, sniffImageMime, snapshotPath, webImageName } from './image.ts';
import { createDeck, SlideObjectSchema, type Deck, type ImageObject } from './schema.ts';
import { DocumentSession } from './session.ts';

function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

describe('image helpers', () => {
  it('reads sizes from PNG, JPEG and SVG headers', () => {
    expect(imageSize(png(640, 480), 'image/png')).toEqual({ width: 640, height: 480 });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 200, 1, 44, 3, 0, 0, 0]);
    expect(imageSize(jpeg, 'image/jpeg')).toEqual({ width: 300, height: 200 });
    const svg = (s: string) => new TextEncoder().encode(s);
    expect(imageSize(svg('<?xml version="1.0"?><svg width="72pt" height="36pt" xmlns="x"></svg>'), 'image/svg+xml')).toEqual({ width: 96, height: 48 });
    expect(imageSize(svg('<svg viewBox="0 0 400 300"></svg>'), 'image/svg+xml')).toEqual({ width: 400, height: 300 });
    expect(imageSize(svg('<svg width="100%"></svg>'), 'image/svg+xml')).toBeUndefined();
  });

  it('names files and fits new pictures to the slide', () => {
    expect(extensionOf('figs/Loss.PNG')).toBe('png');
    expect(imageMime('a.jpeg')).toBe('image/jpeg');
    expect(imageMime('a.gif')).toBeUndefined();
    expect(snapshotPath('fig', 'jpeg')).toBe('snapshots/fig.jpg');
    expect(defaultPictureBox({ width: 400, height: 200 }, { width: 960, height: 540 })).toEqual({ x: 330, y: 195, width: 300, height: 150 });
    const big = defaultPictureBox({ width: 4000, height: 1000 }, { width: 960, height: 540 });
    expect(big.width).toBeCloseTo(576);
    expect(big.height).toBeCloseTo(144);
  });
});

describe('web images', () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  it('tells PNG, JPEG and SVG apart by content', () => {
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageMime(bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('image/svg+xml');
    expect(sniffImageMime(bytes('<html><body>not found</body></html>'))).toBeUndefined();
    expect(sniffImageMime(bytes('GIF89a'))).toBeUndefined();
  });
  it('names a download after the last part of its path', () => {
    expect(webImageName('https://example.org/img/Loss%20curve.webp?x=1', 'image/png')).toBe('Loss-curve.png');
    expect(webImageName('https://example.org/', 'image/jpeg')).toBe('web-image.jpg');
    expect(webImageName('https://example.org/a/fig.svg', 'image/svg+xml')).toBe('fig.svg');
  });
  it('keeps a picture source URL', () => {
    const o = SlideObjectSchema.parse({ type: 'image', id: 'p', x: 0, y: 0, width: 10, height: 10, src: 'assets/a.png', sourceUrl: 'https://example.org/a.png' });
    expect((o as ImageObject).sourceUrl).toBe('https://example.org/a.png');
  });
});

describe('picture objects and commands', () => {
  const base = { type: 'image', id: 'p', x: 0, y: 0, width: 10, height: 10 };
  it('needs exactly one of src and live', () => {
    expect(SlideObjectSchema.safeParse({ ...base, src: 'assets/a.png' }).success).toBe(true);
    expect(SlideObjectSchema.safeParse({ ...base, live: { path: '../a.png' } }).success).toBe(true);
    expect(SlideObjectSchema.safeParse(base).success).toBe(false);
    expect(SlideObjectSchema.safeParse({ ...base, src: 'a', live: { path: 'b' } }).success).toBe(false);
  });

  it('freezes, relinks and converts a live picture to a static one', () => {
    const deck: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    const s = new DocumentSession(deck, createRegistry());
    s.execute('object.add', { slide: 's', object: { ...base, live: { path: 'figs/loss.png' } } });
    const pic = () => s.deck.slides[0]!.objects[0] as ImageObject;
    expect(pic().live).toEqual({ path: 'figs/loss.png', frozen: false });
    s.execute('image.freeze', { slide: 's', ids: ['p'], frozen: true });
    expect(pic().live?.frozen).toBe(true);
    s.execute('image.setSource', { slide: 's', id: 'p', path: 'figs/acc.png' });
    expect(pic().live).toEqual({ path: 'figs/acc.png', frozen: true });
    s.execute('image.makeStatic', { slide: 's', id: 'p', src: 'assets/p.png' });
    expect(pic().src).toBe('assets/p.png');
    expect('live' in pic()).toBe(false);
    s.undo();
    expect(pic().live?.path).toBe('figs/acc.png');
  });
});
