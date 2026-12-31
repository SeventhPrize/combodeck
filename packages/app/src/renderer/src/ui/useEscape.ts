import { useEffect, useRef } from 'react';

/**
 * Escape closes the dialog that calls this, wherever the focus is (decision 0034). It listens on the
 * document as the key bubbles up, so a popover inside the dialog (a color picker, a menu) that
 * handles Escape first closes only itself, and the canvas's own Escape (clearing the selection)
 * never sees the key.
 */
export function useEscape(close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
}
