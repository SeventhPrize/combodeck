/**
 * Pure helpers for pictures: file types, intrinsic size from the file header, bundle paths for
 * snapshots and assets, and the default box for a newly inserted picture.
 */
import type { SlideSize } from './schema.ts';

export const IMAGE_MIME: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  // Media (decision 0026): they play in the slide show; elsewhere they show one chosen frame.
  gif: 'image/gif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg',
};

/** What kind of media a file is: a video, an (animated) GIF, or neither (a still picture). */
export function mediaKind(path: string): 'video' | 'gif' | undefined {
  const mime = imageMime(path);
  return mime?.startsWith('video/') ? 'video' : mime === 'image/gif' ? 'gif' : undefined;
}

/** File extensions the picture dialogs offer. */
export const PICTURE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'svg', 'pdf', 'gif'] as const;
export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'ogv'] as const;

/** Lower-case extension without the dot ('' if none). */
export function extensionOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function imageMime(path: string): string | undefined {
  return IMAGE_MIME[extensionOf(path)];
}

/** PDF figures are shown through an SVG made from one page (`pdftocairo -svg`, decision 0015). */
export const PDF_MIME = 'application/pdf';

/** Type of a file a picture can show: an image, or a PDF (converted to SVG). */
export function pictureSourceMime(path: string): string | undefined {
  return imageMime(path) ?? (extensionOf(path) === 'pdf' ? PDF_MIME : undefined);
}

/** The image type of `bytes` judged from its content (PNG, JPEG or SVG), whatever its name says. */
export function sniffImageMime(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6)))) return 'image/gif';
  const head = new TextDecoder().decode(bytes.subarray(0, 1024)).replace(/^\uFEFF/, '').trimStart();
  if ((head.startsWith('<?xml') || head.startsWith('<svg') || head.startsWith('<!--') || head.startsWith('<!DOCTYPE svg')) && /<svg[\s>]/.test(head)) return 'image/svg+xml';
  return undefined;
}

/**
 * A file name for an image downloaded from `url`: the last part of its path, reduced to letters,
 * digits, `-` and `_`, with the extension of `mime` (`web-image` when the path gives no name).
 */
export function webImageName(url: string, mime: string): string {
  let stem = '';
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
    stem = last.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  } catch {
    stem = '';
  }
  stem = stem.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/svg+xml' ? 'svg' : mime === 'image/gif' ? 'gif' : 'png';
  return `${stem || 'web-image'}.${ext}`;
}

export const SNAPSHOTS_DIR = 'snapshots';
export const ASSETS_DIR = 'assets';

/** Where a live picture's last good render is kept in the bundle. */
export function snapshotPath(objectId: string, ext: string): string {
  return `${SNAPSHOTS_DIR}/${objectId}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

/** Intrinsic size in pixels (SVG: user units) read from the file's header, if it can be found. */
export function imageSize(bytes: Uint8Array, mime: string): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png') {
    if (bytes.length < 24) return undefined;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (mime === 'image/jpeg') {
    let p = 2;
    while (p + 9 < bytes.length) {
      if (bytes[p] !== 0xff) return undefined;
      const marker = bytes[p + 1]!;
      const len = view.getUint16(p + 2);
      // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: view.getUint16(p + 7), height: view.getUint16(p + 5) };
      }
      p += 2 + len;
    }
    return undefined;
  }
  if (mime === 'image/svg+xml') {
    const head = new TextDecoder().decode(bytes.subarray(0, 4096));
    const tag = /<svg\b[^>]*>/i.exec(head)?.[0];
    if (!tag) return undefined;
    const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
    const len = (v: string | undefined) => {
      const m = v && /^\s*([\d.]+)\s*(px|pt)?\s*$/.exec(v);
      return m ? Number(m[1]) * (m[2] === 'pt' ? 4 / 3 : 1) : undefined;
    };
    const w = len(attr('width'));
    const h = len(attr('height'));
    if (w && h) return { width: w, height: h };
    const vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
    if (vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return { width: vb[2]!, height: vb[3]! };
    return undefined;
  }
  if (mime === 'image/gif') return bytes.length >= 10 ? { width: view.getUint16(6, true), height: view.getUint16(8, true) } : undefined;
  if (mime === 'video/mp4' || mime === 'video/quicktime') return mp4Size(bytes);
  if (mime === 'video/webm') return webmSize(bytes);
  return undefined;
}

/** The ISO media boxes (`[type, start of content, end]`) between `from` and `to`. */
function* mp4Boxes(bytes: Uint8Array, from: number, to: number): Generator<[string, number, number]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = from;
  while (p + 8 <= to) {
    let size = view.getUint32(p);
    const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    let head = 8;
    if (size === 1) {
      if (p + 16 > to) return;
      size = Number(view.getBigUint64(p + 8));
      head = 16;
    } else if (size === 0) size = to - p;
    if (size < head || p + size > to) return;
    yield [type, p + head, p + size];
    p += size;
  }
}

/** The display size of an MP4/QuickTime video: the first track header with a size. */
function mp4Size(bytes: Uint8Array): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const [type, start, end] of mp4Boxes(bytes, 0, bytes.length)) {
    if (type !== 'moov') continue;
    for (const [t, s, e] of mp4Boxes(bytes, start, end)) {
      if (t !== 'trak') continue;
      for (const [h, hs, he] of mp4Boxes(bytes, s, e)) {
        // tkhd ends with width and height as 16.16 fixed point.
        if (h !== 'tkhd' || he - hs < 8) continue;
        const width = view.getUint32(he - 8) / 65536;
        const height = view.getUint32(he - 4) / 65536;
        if (width > 0 && height > 0) return { width, height };
      }
    }
  }
  return undefined;
}

/** An EBML variable-length integer at `p`: its value and length (value -1 for "unknown size"). */
function ebmlVint(bytes: Uint8Array, p: number, keepMarker = false): { value: number; length: number } | undefined {
  const first = bytes[p];
  if (first === undefined || first === 0) return undefined;
  const length = Math.clz32(first) - 23;
  if (p + length > bytes.length) return undefined;
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[p + i]!;
    if (bytes[p + i] !== 0xff) allOnes = false;
  }
  return { value: !keepMarker && allOnes ? -1 : value, length };
}

/**
 * The EBML elements (`[id, start of content, end, cut]`) between `from` and `to`; an unknown size
 * runs to `to`, and `cut` marks an element whose stated size runs past `to`.
 */
function* ebmlElements(bytes: Uint8Array, from: number, to: number): Generator<[number, number, number, boolean]> {
  let p = from;
  while (p < to) {
    const id = ebmlVint(bytes, p, true);
    if (!id) return;
    const size = ebmlVint(bytes, p + id.length);
    if (!size) return;
    const start = p + id.length + size.length;
    const end = size.value < 0 ? to : start + size.value;
    if (end > to) {
      yield [id.value, start, to, true];
      return;
    }
    yield [id.value, start, end, false];
    p = end;
  }
}

const EBML_SEGMENT = 0x18538067;
const EBML_TRACKS = 0x1654ae6b;
const EBML_TRACK_ENTRY = 0xae;
const EBML_VIDEO = 0xe0;
const EBML_CUES = 0x1c53bb6b;

/** The size of a WebM video: PixelWidth and PixelHeight of the first video track. */
function webmSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const uint = (s: number, e: number) => bytes.subarray(s, e).reduce((v, b) => v * 256 + b, 0);
  for (const [id, s, e] of ebmlElements(bytes, 0, bytes.length)) {
    if (id !== EBML_SEGMENT) continue;
    for (const [id2, s2, e2] of ebmlElements(bytes, s, e)) {
      if (id2 !== EBML_TRACKS) continue;
      for (const [id3, s3, e3] of ebmlElements(bytes, s2, e2)) {
        if (id3 !== EBML_TRACK_ENTRY) continue;
        for (const [id4, s4, e4] of ebmlElements(bytes, s3, e3)) {
          if (id4 !== EBML_VIDEO) continue;
          let width = 0;
          let height = 0;
          for (const [id5, s5, e5] of ebmlElements(bytes, s4, e4)) {
            if (id5 === 0xb0) width = uint(s5, e5);
            if (id5 === 0xba) height = uint(s5, e5);
          }
          if (width > 0 && height > 0) return { width, height };
        }
      }
    }
  }
  return undefined;
}

/**
 * The box for a newly inserted picture: its natural size (1 px = 0.75 pt) shrunk to fit 60% of the
 * slide, centered.
 */
export function defaultPictureBox(
  natural: { width: number; height: number } | undefined,
  slide: SlideSize,
): { x: number; y: number; width: number; height: number } {
  const w0 = natural ? natural.width * 0.75 : 384;
  const h0 = natural ? natural.height * 0.75 : 288;
  const k = Math.min(1, (slide.width * 0.6) / w0, (slide.height * 0.6) / h0);
  const width = w0 * k;
  const height = h0 * k;
  return { x: (slide.width - width) / 2, y: (slide.height - height) / 2, width, height };
}

function indexOfBytes(bytes: Uint8Array, needle: string, from = 0): number {
  const codes = [...needle].map((c) => c.charCodeAt(0));
  outer: for (let i = from; i + codes.length <= bytes.length; i++) {
    for (let j = 0; j < codes.length; j++) if (bytes[i + j] !== codes[j]) continue outer;
    return i;
  }
  return -1;
}

/**
 * Is this a complete file of its type? Cheap structural checks, no decoding: a plotting script
 * may still be writing the file when a watcher or `combodeck refresh` reads it.
 */
export function isCompleteImage(bytes: Uint8Array, mime: string): boolean {
  const n = bytes.length;
  if (mime === 'image/png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (n < 20 || sig.some((b, i) => bytes[i] !== b)) return false;
    // Last chunk must be IEND: length 0, type "IEND", CRC.
    return bytes[n - 8] === 0x49 && bytes[n - 7] === 0x45 && bytes[n - 6] === 0x4e && bytes[n - 5] === 0x44;
  }
  if (mime === 'image/jpeg') {
    return n > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[n - 2] === 0xff && bytes[n - 1] === 0xd9;
  }
  if (mime === PDF_MIME) {
    // Header first; an end-of-file marker within the last kilobyte.
    return n > 8 && indexOfBytes(bytes, '%PDF-') === 0 && indexOfBytes(bytes, '%%EOF', Math.max(0, n - 1024)) >= 0;
  }
  if (mime === 'image/svg+xml') {
    let end = n;
    while (end > 0 && (bytes[end - 1] === 0x20 || bytes[end - 1] === 0x0a || bytes[end - 1] === 0x0d || bytes[end - 1] === 0x09)) end--;
    return indexOfBytes(bytes, '<svg') >= 0 && end >= 6 && indexOfBytes(bytes, '</svg>', end - 6) === end - 6;
  }
  // A GIF ends with its trailer byte.
  if (mime === 'image/gif') return n > 13 && indexOfBytes(bytes, 'GIF8') === 0 && bytes[n - 1] === 0x3b;
  if (mime === 'video/mp4' || mime === 'video/quicktime') {
    // The top-level boxes tile the whole file, and the movie header is there.
    let end = 0;
    let moov = false;
    for (const [type, , e] of mp4Boxes(bytes, 0, n)) {
      end = e;
      if (type === 'moov') moov = true;
    }
    return moov && end === n;
  }
  if (mime === 'video/webm') {
    // A segment of known size that ends with the file, or one of unknown size that has its index (Cues).
    for (const [id, s, e, cut] of ebmlElements(bytes, 0, n)) {
      if (id !== EBML_SEGMENT) continue;
      if (cut) return false;
      let cues = false;
      for (const [id2, , , cut2] of ebmlElements(bytes, s, e)) {
        if (cut2) return false;
        if (id2 === EBML_CUES) cues = true;
      }
      return cues && e === n;
    }
    return false;
  }
  if (mime === 'video/ogg') {
    // The last page is flagged end of stream.
    const last = bytes.lastIndexOf(0x4f, n - 27);
    for (let p = last; p >= 0; p = bytes.lastIndexOf(0x4f, p - 1)) {
      if (bytes[p + 1] === 0x67 && bytes[p + 2] === 0x67 && bytes[p + 3] === 0x53) return ((bytes[p + 5] ?? 0) & 0x04) !== 0;
    }
    return false;
  }
  return false;
}
