/**
 * Ribbon dropdowns. The ribbon body scrolls sideways (`overflow-x: auto`), which also clips anything
 * that hangs below it, so a dropdown is placed with `position: fixed` under its button instead of
 * `position: absolute` inside the ribbon.
 */
import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** Where a dropdown opened from `anchor` sits: under it, left-aligned, kept inside the window. */
export function useDropdownStyle(anchor: RefObject<HTMLElement | null>, open: boolean): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      setStyle({ position: 'fixed', top: r.bottom, left: Math.max(0, Math.min(r.left, window.innerWidth - 240)) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, open]);
  return style;
}
