/**
 * The slide list's right-click menu (panel review): what Home › Slides does, except New Slide, for
 * the slide clicked, and Rename, which names the slide where it is (decision 0039).
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { dispatch, useEditor } from '../editor/store.ts';
import { CmdItem } from './Ribbon.tsx';

export interface SlideMenuAt {
  slideId: string;
  x: number;
  y: number;
}

export function SlideMenu({ at, close }: { at: SlideMenuAt; close: () => void }): ReactElement {
  const slide = useEditor((s) => s.deck.slides.find((x) => x.id === at.slideId));
  const [renaming, setRenaming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: at.x, top: at.y });
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [close]);
  // Keep the menu inside the window.
  useEffect(() => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    setPlace({ left: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), top: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
  }, [at, renaming]);
  const rename = (name: string) => {
    if (slide && name.trim() !== (slide.name ?? '')) dispatch('slide.rename', { id: slide.id, name: name.trim() || null }, { label: 'Rename Slide' });
    close();
  };
  return (
    <div ref={root} className="block-menu-pop slide-menu" role="menu" aria-label="Slide" style={{ position: 'fixed', ...place }}>
      {renaming ? (
        <input
          className="slide-rename"
          aria-label="Slide name"
          autoFocus
          defaultValue={slide?.name ?? ''}
          placeholder="Name this slide"
          onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') rename((e.target as HTMLInputElement).value);
            if (e.key === 'Escape') close();
          }}
        />
      ) : (
        <button type="button" role="menuitem" className="menu-item" onMouseDown={(e) => e.preventDefault()} onClick={() => setRenaming(true)}>
          <span className="menu-label">Rename</span>
        </button>
      )}
      <hr />
      <CmdItem id="slide.duplicate" close={close} />
      <CmdItem id="slide.saveLayout" close={close} />
      <CmdItem id="slide.delete" close={close} />
      <CmdItem id="slide.toggleHidden" label={slide?.hidden ? 'Show Slide' : 'Hide Slide'} close={close} />
      <hr />
      <CmdItem id="slide.newChild" close={close} />
      <CmdItem id="slide.detach" close={close} />
      <CmdItem id="slide.promote" close={close} />
      <CmdItem id="slide.demote" close={close} />
    </div>
  );
}
