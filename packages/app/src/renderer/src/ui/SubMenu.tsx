/**
 * A menu item that opens a submenu beside it (decision 0041), used by the canvas's right-click menu
 * and by Help ▾ (decision 0054).
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react';

/** The items of `menu` itself (not of its submenus) that can be pressed. */
export const items = (menu: Element) => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')].filter((b) => b.parentElement?.closest('[role="menu"]') === menu);

/** A menu item that opens a submenu beside it, on hover, click or the Right arrow key. */
export function Sub({ label, open, setOpen, children }: { label: string; open: boolean; setOpen: (open: boolean) => void; children: ReactNode }): ReactElement {
  const pop = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [flip, setFlip] = useState({ left: false, up: 0 });
  useEffect(() => {
    if (!open) return;
    const r = pop.current?.getBoundingClientRect();
    if (!r) return;
    setFlip({ left: r.right > window.innerWidth - 4, up: Math.max(0, r.bottom - (window.innerHeight - 4)) });
  }, [open]);
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowRight' && e.target === trigger.current) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(true);
      requestAnimationFrame(() => pop.current && items(pop.current)[0]?.focus());
    } else if (e.key === 'ArrowLeft' && e.target !== trigger.current) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  };
  return (
    <div className="menu-sub" onMouseEnter={() => setOpen(true)} onKeyDown={onKey}>
      <button
        ref={trigger}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className="menu-item"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span className="menu-label">{label}</span>
        <span className="menu-keys" aria-hidden="true">
          ›
        </span>
      </button>
      {open && (
        <div
          ref={pop}
          className="block-menu-pop object-submenu"
          role="menu"
          aria-label={label}
          style={flip.left ? { right: '100%', left: 'auto', top: -5 - flip.up } : { top: -5 - flip.up }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

