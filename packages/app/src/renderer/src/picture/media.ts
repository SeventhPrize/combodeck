/**
 * Videos and animated GIFs (decision 0026). They play in the slide show; everywhere else (the
 * editor, thumbnails, PDF and PNG export) a picture shows one frame, `media.frame` seconds in.
 * Frames are taken here, in the page, from the media file itself: nothing extra is stored in the
 * deck, so a deck written by an agent exports the same as one made in the app.
 */
import { mediaKind, type ImageObject } from '@combodeck/core';
import { create } from 'zustand';

export type MediaKind = 'video' | 'gif';

/** How long a frame may take to arrive before it is given up. */
const FRAME_TIMEOUT_MS = 15_000;

/** The kind of media a picture shows, if it shows a video or GIF. */
export function pictureMediaKind(o: ImageObject): MediaKind | undefined {
  return mediaKind(o.live?.path ?? o.src ?? '');
}

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took longer than ${FRAME_TIMEOUT_MS / 1000} s`)), FRAME_TIMEOUT_MS);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

function once(target: EventTarget, ok: string, fail = 'error'): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      target.removeEventListener(ok, done);
      target.removeEventListener(fail, bad);
      resolve();
    };
    const bad = () => {
      target.removeEventListener(ok, done);
      target.removeEventListener(fail, bad);
      reject(new Error('the file could not be read as a video'));
    };
    target.addEventListener(ok, done);
    target.addEventListener(fail, bad);
  });
}

/** A video element loaded with `url` (metadata and first frame), muted and off screen. */
async function loadVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.preload = 'auto';
  video.playsInline = true;
  const loaded = once(video, 'loadeddata');
  video.src = url;
  await loaded;
  return video;
}

async function toPngBlob(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
  canvas.getContext('2d')!.drawImage(source, 0, 0, width, height);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** Duration (seconds) and size of a media file; a video whose length is not stored reports 0. */
export interface MediaInfo {
  duration: number;
  width: number;
  height: number;
}

async function gifDecoder(url: string): Promise<ImageDecoder> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the GIF could not be read (${res.status})`);
  const decoder = new ImageDecoder({ data: await res.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  return decoder;
}

/** Each frame's start time (seconds) and the GIF's total duration. */
async function gifTimes(decoder: ImageDecoder): Promise<{ starts: number[]; duration: number }> {
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
  const starts: number[] = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    starts.push(t);
    const { image } = await decoder.decode({ frameIndex: i });
    // Browsers play frames shorter than 20 ms at 100 ms; do the same.
    const d = (image.duration ?? 100_000) / 1e6;
    t += d < 0.02 ? 0.1 : d;
    image.close();
  }
  return { starts, duration: t };
}

/** The frame at `seconds` of a video or GIF, as a PNG blob. */
export async function captureFrame(url: string, kind: MediaKind, seconds: number): Promise<Blob> {
  if (kind === 'gif') {
    const decoder = await gifDecoder(url);
    try {
      const { starts } = await gifTimes(decoder);
      let index = 0;
      while (index + 1 < starts.length && starts[index + 1]! <= seconds) index++;
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        return await toPngBlob(image, image.displayWidth, image.displayHeight);
      } finally {
        image.close();
      }
    } finally {
      decoder.close();
    }
  }
  const video = await withTimeout(loadVideo(url), 'Loading the video');
  try {
    const end = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
    const t = Math.max(0, Math.min(seconds, end - 0.001));
    if (t > 0 || video.currentTime !== 0) {
      const seeked = once(video, 'seeked');
      video.currentTime = t;
      await withTimeout(seeked, 'Finding the frame');
    }
    return await toPngBlob(video, video.videoWidth, video.videoHeight);
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

/** Length and size of a video or GIF. */
export async function mediaInfo(url: string, kind: MediaKind): Promise<MediaInfo> {
  if (kind === 'gif') {
    const decoder = await gifDecoder(url);
    try {
      const { duration } = await gifTimes(decoder);
      const { image } = await decoder.decode({ frameIndex: 0 });
      const info = { duration, width: image.displayWidth, height: image.displayHeight };
      image.close();
      return info;
    } finally {
      decoder.close();
    }
  }
  const video = await withTimeout(loadVideo(url), 'Loading the video');
  try {
    return { duration: Number.isFinite(video.duration) ? video.duration : 0, width: video.videoWidth, height: video.videoHeight };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

// --- frames for the editor ----------------------------------------------------------------------

/** Frame image URLs by `url|kind|seconds`; a failed capture is kept as an error message. */
export const useFrames = create<Record<string, { url?: string; error?: string }>>(() => ({}));
const started = new Set<string>();
/** The last frame each picture showed, kept up while a new one is taken (never a blank box). */
const lastFrame = new Map<string, string>();

/**
 * The frame a picture shows when not playing: its URL once taken (taking it starts here, once per
 * source and time), else the picture's previous frame.
 */
export function frameUrl(o: ImageObject, mediaUrl: string | undefined, kind: MediaKind, frames: ReturnType<typeof useFrames.getState>): { url?: string; error?: string } {
  if (!mediaUrl) return {};
  const key = `${mediaUrl}|${kind}|${o.media?.frame ?? 0}`;
  const got = frames[key];
  if (got?.url) {
    lastFrame.set(o.id, got.url);
    return got;
  }
  if (!started.has(key)) {
    started.add(key);
    void captureFrame(mediaUrl, kind, o.media?.frame ?? 0).then(
      (blob) => useFrames.setState({ [key]: { url: URL.createObjectURL(blob) } }),
      (e: unknown) => useFrames.setState({ [key]: { error: e instanceof Error ? e.message : String(e) } }),
    );
  }
  const previous = lastFrame.get(o.id);
  return { ...(previous ? { url: previous } : {}), ...(got?.error ? { error: got.error } : {}) };
}
