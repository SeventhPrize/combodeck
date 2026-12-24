import type { Rect, SlideObject } from '@combodeck/core';
import type { CSSProperties, ReactElement } from 'react';

/**
 * Each object is its own absolutely positioned element, sized in CSS `pt` so one document point is
 * one CSS point, and rotated about its center (decision 0001). Text and shapes can then interleave
 * in z-order.
 */
export function boxStyle(o: SlideObject): CSSProperties {
  return {
    position: 'absolute',
    left: `${o.x}pt`,
    top: `${o.y}pt`,
    width: `${o.width}pt`,
    height: `${o.height}pt`,
    ...(o.rotation ? { transform: `rotate(${o.rotation}deg)` } : {}),
  };
}

function RectView({ o }: { o: Rect }): ReactElement {
  // The SVG's user unit is the point; the stroke is centered on the box edge and may overflow it.
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${o.width} ${o.height}`}
      preserveAspectRatio="none"
      overflow="visible"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <rect
        x={0}
        y={0}
        width={o.width}
        height={o.height}
        fill={o.fill}
        {...(o.stroke ? { stroke: o.stroke.color, strokeWidth: o.stroke.width } : {})}
      />
    </svg>
  );
}

export function ObjectView({ object }: { object: SlideObject }): ReactElement {
  return (
    <div className="cd-object" data-object-id={object.id} data-object-type={object.type} style={boxStyle(object)}>
      {object.type === 'rect' && <RectView o={object} />}
    </div>
  );
}
