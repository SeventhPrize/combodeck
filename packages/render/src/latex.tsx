/**
 * LaTeX boxes (SCOPE §6.3, decision 0014): the last good render (an SVG) scaled to the box. The
 * host resolves the render through `LatexContext`; with none yet the box shows its source, never
 * a blank box.
 */
import type { LatexObject } from '@combodeck/core';
import { createContext, useContext, type ReactElement } from 'react';
import type { PictureSource } from './image.tsx';

export const LatexContext = createContext<(object: LatexObject) => PictureSource>(() => ({}));

export function LatexView({ object: o }: { object: LatexObject }): ReactElement {
  const resolve = useContext(LatexContext);
  const { url, badge, title } = resolve(o);
  return (
    <div
      className="cd-object cd-latex"
      data-object-id={o.id}
      data-object-type="latex"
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
      }}
    >
      {url ? (
        <img src={url} alt={o.source} draggable={false} data-src={url} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />
      ) : (
        <pre className="cd-latex-source">{o.source}</pre>
      )}
      {badge && <span className="cd-picture-badge">{badge}</span>}
    </div>
  );
}

export const LATEX_CSS = `
.cd-latex-source { position: absolute; inset: 0; margin: 0; padding: 4px 6px; overflow: hidden; border: 1px dashed #9aa0a6; background: #f6f7f8; color: #4a5059; font: 9pt ui-monospace, Consolas, monospace; white-space: pre-wrap; }
`;
