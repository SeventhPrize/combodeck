import type { Slide, SlideObject, SlideSize } from '@combodeck/core';
import { Fragment, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { ObjectView } from './objects.tsx';
import { resolveColor, themeCssVars, useTheme } from './theme.tsx';

export interface SlideContentProps {
  slide: Slide;
  size: SlideSize;
  /** Rendered on top of the objects, in slide coordinates (selection, handles). */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Draw some objects differently (the app swaps in an editor for the text box being edited). */
  renderObject?: (object: SlideObject) => ReactNode | undefined;
}

/**
 * One slide at 100%: a page in the theme's background colour of `size` points with its objects in z-order. Callers zoom it
 * with a single CSS `transform: scale()` on a wrapper (decision 0001).
 */
export function SlideContent({ slide, size, children, className, style, renderObject }: SlideContentProps): ReactElement {
  const theme = useTheme();
  return (
    <div
      className={className ? `cd-slide ${className}` : 'cd-slide'}
      data-slide-id={slide.id}
      style={{
        position: 'relative',
        width: `${size.width}pt`,
        height: `${size.height}pt`,
        background: resolveColor(theme, 'background'),
        ...themeCssVars(theme),
        overflow: 'hidden',
        ...style,
      }}
    >
      {slide.objects.map((o) => {
        const custom = renderObject?.(o);
        return custom !== undefined ? <Fragment key={o.id}>{custom}</Fragment> : <ObjectView key={o.id} object={o} size={size} />;
      })}
      {children}
    </div>
  );
}
