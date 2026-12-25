import type { Slide, SlideSize } from '@combodeck/core';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { ObjectView } from './objects.tsx';

export interface SlideContentProps {
  slide: Slide;
  size: SlideSize;
  /** Rendered on top of the objects, in slide coordinates (selection, handles). */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/**
 * One slide at 100%: a white page of `size` points with its objects in z-order. Callers zoom it
 * with a single CSS `transform: scale()` on a wrapper (decision 0001).
 */
export function SlideContent({ slide, size, children, className, style }: SlideContentProps): ReactElement {
  return (
    <div
      className={className ? `cd-slide ${className}` : 'cd-slide'}
      data-slide-id={slide.id}
      style={{
        position: 'relative',
        width: `${size.width}pt`,
        height: `${size.height}pt`,
        background: '#ffffff',
        overflow: 'hidden',
        ...style,
      }}
    >
      {slide.objects.map((o) => (
        <ObjectView key={o.id} object={o} size={size} />
      ))}
      {children}
    </div>
  );
}
