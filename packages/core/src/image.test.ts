import { describe, expect, it } from 'vitest';
import { createRegistry } from './builtins.ts';
import { defaultPictureBox, extensionOf, imageMime, imageSize, isCompleteImage, mediaKind, sniffImageMime, snapshotPath, webImageName } from './image.ts';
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
    expect(imageMime('a.gif')).toBe('image/gif');
    expect(imageMime('a.bmp')).toBeUndefined();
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
    expect(sniffImageMime(bytes('GIF89a'))).toBe('image/gif');
    expect(sniffImageMime(bytes('RIFF....WEBP'))).toBeUndefined();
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

// --- media (decision 0026) ----------------------------------------------------------------------

const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const ascii = (s: string) => new TextEncoder().encode(s);

/** An ISO media box. */
function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = cat(...content);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, 8 + body.length);
  head.set(ascii(type), 4);
  return cat(head, body);
}

/** An MP4 whose video track is `width` × `height`. */
function mp4(width: number, height: number): Uint8Array {
  const tkhd = new Uint8Array(84);
  const v = new DataView(tkhd.buffer);
  v.setUint32(76, width * 65536);
  v.setUint32(80, height * 65536);
  return cat(box('ftyp', ascii('isom')), box('moov', box('trak', box('tkhd', tkhd))), box('mdat', new Uint8Array(16)));
}

/** An EBML element with an 8-byte size (`null`: unknown size). */
function el(id: number[], content: Uint8Array, size: number | null = content.length): Uint8Array {
  const s = new Uint8Array(8);
  s[0] = 0x01;
  if (size === null) s.fill(0xff, 1);
  else new DataView(s.buffer).setUint32(4, size);
  return cat(new Uint8Array(id), s, content);
}

function webm(width: number, height: number, segmentSize: 'known' | 'unknown', cues: boolean): Uint8Array {
  const video = el([0xe0], cat(el([0xb0], new Uint8Array([width >> 8, width & 0xff])), el([0xba], new Uint8Array([height >> 8, height & 0xff]))));
  const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], video));
  const body = cat(tracks, el([0x1f, 0x43, 0xb6, 0x75], new Uint8Array(10)), ...(cues ? [el([0x1c, 0x53, 0xbb, 0x6b], new Uint8Array(4))] : []));
  return cat(el([0x1a, 0x45, 0xdf, 0xa3], new Uint8Array(4)), el([0x18, 0x53, 0x80, 0x67], body, segmentSize === 'known' ? body.length : null));
}

describe('media files', () => {
  it('tells videos and GIFs from pictures', () => {
    expect(mediaKind('clips/demo.MP4')).toBe('video');
    expect(mediaKind('a.webm')).toBe('video');
    expect(mediaKind('a.gif')).toBe('gif');
    expect(mediaKind('a.png')).toBeUndefined();
  });

  it('reads the size of a GIF, an MP4 and a WebM', () => {
    const gif = cat(ascii('GIF89a'), new Uint8Array([0x40, 0x01, 0xf0, 0x00]), new Uint8Array(10), new Uint8Array([0x3b]));
    expect(imageSize(gif, 'image/gif')).toEqual({ width: 320, height: 240 });
    expect(imageSize(mp4(1920, 1080), 'video/mp4')).toEqual({ width: 1920, height: 1080 });
    expect(imageSize(webm(640, 360, 'known', true), 'video/webm')).toEqual({ width: 640, height: 360 });
    expect(imageSize(webm(640, 360, 'unknown', false), 'video/webm')).toEqual({ width: 640, height: 360 });
  });

  it('knows when a media file is completely written', () => {
    const gif = cat(ascii('GIF89a'), new Uint8Array(10), new Uint8Array([0x3b]));
    expect(isCompleteImage(gif, 'image/gif')).toBe(true);
    expect(isCompleteImage(gif.subarray(0, gif.length - 1), 'image/gif')).toBe(false);
    const video = mp4(64, 64);
    expect(isCompleteImage(video, 'video/mp4')).toBe(true);
    expect(isCompleteImage(video.subarray(0, video.length - 3), 'video/mp4')).toBe(false);
    // An MP4 whose movie header is still to come (written last) is not complete.
    expect(isCompleteImage(cat(box('ftyp', ascii('isom')), box('mdat', new Uint8Array(16))), 'video/mp4')).toBe(false);
    const known = webm(64, 64, 'known', true);
    expect(isCompleteImage(known, 'video/webm')).toBe(true);
    expect(isCompleteImage(known.subarray(0, known.length - 2), 'video/webm')).toBe(false);
    expect(isCompleteImage(webm(64, 64, 'unknown', true), 'video/webm')).toBe(true);
    expect(isCompleteImage(webm(64, 64, 'unknown', false), 'video/webm')).toBe(false);
    const page = (flags: number) => cat(ascii('OggS'), new Uint8Array([0, flags]), new Uint8Array(21));
    expect(isCompleteImage(cat(page(2), page(0), page(4)), 'video/ogg')).toBe(true);
    expect(isCompleteImage(cat(page(2), page(0)), 'video/ogg')).toBe(false);
  });

  it('sets how a video plays, and refuses pictures that are not media', () => {
    const deck: Deck = { ...createDeck(), slides: [{ id: 's', objects: [] }] };
    const s = new DocumentSession(deck, createRegistry());
    s.execute('object.add', { slide: 's', object: { type: 'image', id: 'v', x: 0, y: 0, width: 10, height: 10, src: 'assets/clip.mp4' } });
    s.execute('object.add', { slide: 's', object: { type: 'image', id: 'p', x: 0, y: 0, width: 10, height: 10, src: 'assets/a.png' } });
    const v = () => s.deck.slides[0]!.objects[0] as ImageObject;
    s.execute('image.setMedia', { slide: 's', id: 'v', media: { frame: 2.5, loop: true } });
    expect(v().media).toEqual({ frame: 2.5, autoplay: true, loop: true, muted: false, controls: false });
    s.execute('image.setMedia', { slide: 's', id: 'v', media: { start: 1, end: 4 } });
    expect(v().media).toMatchObject({ frame: 2.5, start: 1, end: 4 });
    expect(() => s.execute('image.setMedia', { slide: 's', id: 'v', media: { end: 0.5 } })).toThrow(/end/);
    s.execute('image.setMedia', { slide: 's', id: 'v', media: { start: null } });
    expect(v().media?.start).toBeUndefined();
    s.execute('image.setMedia', { slide: 's', id: 'v', media: null });
    expect(v().media).toBeUndefined();
    expect(() => s.execute('image.setMedia', { slide: 's', id: 'p', media: { frame: 1 } })).toThrow(/not a video or GIF/);
  });
});
