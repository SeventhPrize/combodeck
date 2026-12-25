/**
 * Presentation mode (SCOPE §6.1): the deck full screen, one slide at a time, scaled to fit on
 * black. Next: →, ↓, Space, Enter, Page Down, N, click. Previous: ←, ↑, Backspace, Page Up, P.
 * Home / End jump; Esc leaves. Live pictures keep refreshing while presenting. Videos and GIFs
 * play (decision 0026).
 */
import { visibleSlides } from '@combodeck/core';
import { PlayMediaContext, SlideContent } from '@combodeck/render';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { stopPresenting, useEditor } from '../editor/store.ts';

const PX_PER_PT = 96 / 72;

const NEXT = new Set(['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown', 'n', 'N']);
const PREV = new Set(['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp', 'p', 'P']);

export function Presenter(): ReactElement | null {
  const presenting = useEditor((s) => s.presenting);
  if (!presenting) return null;
  return <Show start={presenting.index} />;
}

function Show({ start }: { start: number }): ReactElement {
  const deck = useEditor((s) => s.deck);
  const [index, setIndex] = useState(start);
  const [view, setView] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [hud, setHud] = useState(true);
  const [idle, setIdle] = useState(false);
  const hudTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Hidden slides (masters) are not presented; child slides step through as builds (decision 0012).
  const shown = useMemo(() => visibleSlides(deck), [deck]);
  const count = shown.length;
  const ended = index >= count;
  const slide = shown[Math.min(index, count - 1)];

  const showHud = () => {
    setHud(true);
    clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHud(false), 1500);
  };
  const go = (i: number) => {
    setIndex(Math.max(0, Math.min(count, i))); // `count` is the end screen
    showHud();
  };

  useEffect(() => {
    void window.combodeck.window.setFullScreen(true);
    showHud();
    const onKey = (e: KeyboardEvent) => {
      // Presentation keys only; nothing reaches the editor's key handling.
      e.stopPropagation();
      if (e.key === 'Escape') stopPresenting();
      else if (NEXT.has(e.key)) setIndex((i) => Math.min(count, i + 1));
      else if (PREV.has(e.key)) setIndex((i) => Math.max(0, i - 1));
      else if (e.key === 'Home') setIndex(0);
      else if (e.key === 'End') setIndex(count - 1);
      else return;
      e.preventDefault();
      showHud();
    };
    const onResize = () => setView({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      clearTimeout(hudTimer.current);
      clearTimeout(idleTimer.current);
      void window.combodeck.window.setFullScreen(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per show
  }, []);

  // Slides deleted while presenting (e.g. by a script): stay in range.
  useLayoutEffect(() => {
    if (index > count) setIndex(count);
  }, [index, count]);

  const size = deck.slideSize;
  const scale = Math.min(view.width / (size.width * PX_PER_PT), view.height / (size.height * PX_PER_PT));
  return (
    <div
      className={idle ? 'presenter idle' : 'presenter'}
      role="dialog"
      aria-label="Slide show"
      data-testid="presenter"
      data-index={index}
      onClick={() => go(index + 1)}
      onContextMenu={(e) => {
        e.preventDefault();
        go(index - 1);
      }}
      onMouseMove={() => {
        setIdle(false);
        clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setIdle(true), 2000);
      }}
    >
      {ended || !slide ? (
        <div className="presenter-end">End of slide show. Click or press Esc to exit.</div>
      ) : (
        <div
          className="presenter-slide"
          style={{ width: size.width * PX_PER_PT * scale, height: size.height * PX_PER_PT * scale }}
        >
          <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
            <PlayMediaContext value={true}>
              <SlideContent slide={slide} size={size} deck={deck} />
            </PlayMediaContext>
          </div>
        </div>
      )}
      <div className={hud ? 'presenter-counter visible' : 'presenter-counter'} data-testid="presenter-counter">
        {Math.min(index + 1, count)} / {count}
      </div>
    </div>
  );
}
