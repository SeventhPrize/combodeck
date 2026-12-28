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
      // The open menu is the anchor's last child: measure it so it never runs off the window's right edge.
      const pop = anchor.current?.lastElementChild;
      const width = pop instanceof HTMLElement && pop.matches('[role="menu"], [role="listbox"], [class*="pop"]') ? Math.max(240, pop.offsetWidth) : 240;
      setStyle({ position: 'fixed', top: r.bottom, left: Math.max(0, Math.min(r.left, window.innerWidth - width - 4)) });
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
