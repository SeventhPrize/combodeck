/**
 * Pictures: an `<img>` fitted to its box (contain, cover or fill; decision 0020). A video or
 * animated GIF (decision 0026) plays where `PlayMediaContext` is true (the slide show) and shows
 * its chosen frame everywhere else.
 * Where the image comes from is the host's business: the app resolves bundle files and live
 * sources through `PictureContext`. A picture never draws as a blank box: with no image it shows
 * its file name.
 */
import type { ImageObject } from '@combodeck/core';
import { createContext, useContext, useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { useRenderMode } from './context.tsx';

export interface PictureSource {
  /** URL of the image to show (undefined: nothing loaded yet). */
  url?: string | undefined;
  /** Short badge text drawn on the picture (e.g. "Missing"); canvas only. */
  badge?: string | undefined;
  /** Hover text (provenance: path, modified time, hash). */
  title?: string | undefined;
  /** For a video or GIF: the file itself (`url` is then the frame shown when not playing). */
  media?: { url: string; kind: 'video' | 'gif' } | undefined;
}

export const PictureContext = createContext<(object: ImageObject) => PictureSource>(() => ({}));

/** True where videos and GIFs play (the slide show); elsewhere they show their chosen frame. */
export const PlayMediaContext = createContext(false);

function fileName(o: ImageObject): string {
  const path = o.live?.path ?? o.src ?? '';
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

/**
 * Style of the `<img>`: the picture fitted to the box (`fit` and `focus`), or (cropped) scaled so
 * the kept part fills it.
 */
export function pictureStyle(o: Pick<ImageObject, 'crop'> & Partial<Pick<ImageObject, 'fit' | 'focus'>>): CSSProperties {
  const c = o.crop;
  if (!c || (c.left === 0 && c.top === 0 && c.right === 0 && c.bottom === 0)) {
    const f = o.focus;
    return { display: 'block', width: '100%', height: '100%', objectFit: o.fit ?? 'contain', objectPosition: f ? `${f.x * 100}% ${f.y * 100}%` : 'center' };
  }
  const kx = 1 - c.left - c.right;
  const ky = 1 - c.top - c.bottom;
  return {
    display: 'block',
    position: 'absolute',
    maxWidth: 'none',
    left: `${(-c.left / kx) * 100}%`,
    top: `${(-c.top / ky) * 100}%`,
    width: `${100 / kx}%`,
    height: `${100 / ky}%`,
    objectFit: 'fill',
  };
}

export function ImageView({ object: o }: { object: ImageObject }): ReactElement {
  const resolve = useContext(PictureContext);
  const play = useContext(PlayMediaContext);
  const mode = useRenderMode();
  const { url, badge, title, media } = resolve(o);
  // A flipped picture (decision 0038): the picture is mirrored inside its box; badges are not.
  const mirror = o.flipH || o.flipV ? `scale(${o.flipH ? -1 : 1}, ${o.flipV ? -1 : 1})` : undefined;
  const mirrored = (node: ReactElement): ReactElement => (mirror ? <div style={{ position: 'absolute', inset: 0, transform: mirror }}>{node}</div> : node);
  return (
    <div
      className="cd-object cd-picture"
      data-object-id={o.id}
      data-object-type="image"
      title={title}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${o.width}pt`,
        height: `${o.height}pt`,
        transform: `translate(${o.x}pt, ${o.y}pt)${o.rotation ? ` rotate(${o.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        ...(o.opacity !== 1 ? { opacity: o.opacity } : {}),
        ...(o.crop ? { overflow: 'hidden' } : {}),
      }}
    >
      {play && media ? (
        mirrored(
          media.kind === 'video' ? (
            <VideoPlayer object={o} url={media.url} poster={url} />
          ) : (
            <img src={media.url} alt="" draggable={false} data-src={media.url} data-media="gif" style={pictureStyle(o)} />
          ),
        )
      ) : url ? (
        mirrored(<img src={url} alt="" draggable={false} data-src={url} style={pictureStyle(o)} />)
      ) : (
        <div className="cd-picture-empty">{fileName(o)}</div>
      )}
      {badge && <span className="cd-picture-badge">{badge}</span>}
      {media && mode === 'edit' && (
        <span className="cd-picture-media" aria-hidden="true">
          {media.kind === 'video' ? '▶ Video' : '▶ GIF'}
        </span>
      )}
    </div>
  );
}

export const PICTURE_CSS = `
.cd-picture-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border: 1px dashed #9aa0a6; color: #6a707a; font: 10pt 'Source Sans 3', sans-serif; background: #f6f7f8; overflow: hidden; text-align: center; }
.cd-picture-media { position: absolute; right: 4px; bottom: 4px; padding: 1px 6px; border-radius: 3px; background: rgba(32, 33, 36, 0.72); color: #fff; font: 600 9pt 'Source Sans 3', sans-serif; pointer-events: none; }
.cd-picture-badge { position: absolute; top: 4px; left: 4px; padding: 1px 6px; border-radius: 3px; background: #b3261e; color: #fff; font: 600 9pt 'Source Sans 3', sans-serif; }
`;

/**
 * A video in the slide show: it starts when the slide appears (`autoplay`) or on a click, plays
 * from `start` to `end`, and loops if asked. A click that starts the video, or any click on a
 * video with a play bar, stays with the video instead of moving to the next slide.
 */
function VideoPlayer({ object: o, url, poster }: { object: ImageObject; url: string; poster: string | undefined }): ReactElement {
  const ref = useRef<HTMLVideoElement>(null);
  const m = o.media;
  const start = m?.start ?? 0;
  const end = m?.end;
  const loop = m?.loop ?? false;
  const autoplay = m?.autoplay ?? true;
  const controls = m?.controls ?? false;
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const begin = () => {
      if (start > 0) v.currentTime = start;
      if (autoplay) void v.play().catch(() => undefined);
    };
    if (v.readyState >= 1) begin();
    else v.addEventListener('loadedmetadata', begin, { once: true });
    const onTime = () => {
      if (end === undefined || v.currentTime < end) return;
      if (loop) v.currentTime = start;
      else v.pause();
    };
    const onEnded = () => {
      if (!loop) return;
      v.currentTime = start;
      void v.play().catch(() => undefined);
    };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    return () => {
      v.removeEventListener('loadedmetadata', begin);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
    };
  }, [url, start, end, loop, autoplay]);
  return (
    <video
      ref={ref}
      src={url}
      poster={poster}
      muted={m?.muted ?? false}
      controls={controls}
      playsInline
      preload="auto"
      data-src={url}
      data-media="video"
      style={pictureStyle(o)}
      onClick={(e) => {
        const v = e.currentTarget;
        if (controls) e.stopPropagation();
        else if (v.paused && !v.ended && v.currentTime <= start + 0.05) {
          e.stopPropagation();
          void v.play().catch(() => undefined);
        }
      }}
    />
  );
}
