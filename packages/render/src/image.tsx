/**
 * Pictures: an `<img>` fitted to its box (contain, cover or fill; decision 0020).
 * Where the image comes from is the host's business: the app resolves bundle files and live
 * sources through `PictureContext`. A picture never draws as a blank box: with no image it shows
 * its file name.
 */
import type { ImageObject } from '@combodeck/core';
import { createContext, useContext, type CSSProperties, type ReactElement } from 'react';

export interface PictureSource {
  /** URL of the image to show (undefined: nothing loaded yet). */
  url?: string | undefined;
  /** Short badge text drawn on the picture (e.g. "Missing"); canvas only. */
  badge?: string | undefined;
  /** Hover text (provenance: path, modified time, hash). */
  title?: string | undefined;
}

export const PictureContext = createContext<(object: ImageObject) => PictureSource>(() => ({}));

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
  const { url, badge, title } = resolve(o);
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
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          data-src={url}
          style={pictureStyle(o)}
        />
      ) : (
        <div className="cd-picture-empty">{fileName(o)}</div>
      )}
      {badge && <span className="cd-picture-badge">{badge}</span>}
    </div>
  );
}

export const PICTURE_CSS = `
.cd-picture-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; border: 1px dashed #9aa0a6; color: #6a707a; font: 10pt 'Source Sans 3', sans-serif; background: #f6f7f8; overflow: hidden; text-align: center; }
.cd-picture-badge { position: absolute; top: 4px; left: 4px; padding: 1px 6px; border-radius: 3px; background: #b3261e; color: #fff; font: 600 9pt 'Source Sans 3', sans-serif; }
`;
