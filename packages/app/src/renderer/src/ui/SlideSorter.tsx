import { ancestors, buildDepth, type Deck, type Slide, type SlideSize } from '@combodeck/core';
import { SlideContent, slideInfo } from '@combodeck/render';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement, type RefObject } from 'react';
import { runAppCommand, slideListCommand } from '../editor/appCommands.ts';
import { dispatch, setCurrentSlide, useEditor } from '../editor/store.ts';
import { useLayout } from './layoutPrefs.ts';
import { SlideMenu, type SlideMenuAt } from './SlideMenu.tsx';

/** Room the slide number and the padding take beside a thumbnail, CSS px. */
const THUMB_GUTTER_PX = 44;
/** CSS px per point. */
const PX_PER_PT = 96 / 72;

type ThumbDeck = Pick<Deck, 'slides' | 'title'>;
interface ThumbProps {
  slide: Slide;
  size: SlideSize;
  deck: ThumbDeck;
  /** CSS px; indented children are drawn narrower so the column keeps its width. */
  width: number;
}

/** A thumbnail redraws only when its slide, an ancestor it inherits from, or its number changes. */
/** A deck's equation numbers as one string, once per deck state (it is compared for every thumbnail). */
const eqKeys = new WeakMap<object, string>();
function equationsKey(m: ReadonlyMap<string, string> | undefined): string {
  if (!m) return '';
  let k = eqKeys.get(m);
  if (k === undefined) eqKeys.set(m, (k = [...m].join(';')));
  return k;
}

function sameThumb(a: ThumbProps, b: ThumbProps): boolean {
  if (a.slide !== b.slide || a.size !== b.size || a.width !== b.width) return false;
  const ca = ancestors(a.deck, a.slide);
  const cb = ancestors(b.deck, b.slide);
  if (ca.length !== cb.length || ca.some((s, i) => s !== cb[i])) return false;
  const ia = slideInfo(a.deck, a.slide);
  const ib = slideInfo(b.deck, b.slide);
  const key = (i: typeof ia) => `${i.sectionIndex ?? ''}|${(i.sections ?? []).join('\u0000')}|${equationsKey(i.equations)}`;
  return ia.number === ib.number && ia.count === ib.count && ia.step === ib.step && ia.title === ib.title && key(ia) === key(ib);
}

/**
 * Whether `ref` is within one slide-list height of the visible part of the list. Thumbnails draw
 * their slide only then: a long deck's slides (each with its equations as SVG) would otherwise
 * keep tens of thousands of elements in the page, and every slide change restyles them all (M27,
 * decision 0033).
 */
function useNearView(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), { root: el.closest('.sidebar'), rootMargin: '100% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return near;
}

const Thumbnail = memo(function Thumbnail({ slide, size, deck, width }: ThumbProps): ReactElement {
  const scale = width / (size.width * PX_PER_PT);
  const page = useRef<HTMLDivElement>(null);
  const near = useNearView(page);
  return (
    <div className="thumb-page" ref={page} style={{ width, height: size.height * PX_PER_PT * scale }}>
      {near && (
        <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <SlideContent slide={slide} size={size} deck={deck} />
        </div>
      )}
    </div>
  );
}, sameThumb);

/** Children are indented under their parent (at most this many levels). */
const MAX_INDENT = 3;
const INDENT_PX = 10;

export function SlideSorter(): ReactElement {
  const slides = useEditor((s) => s.deck.slides);
  const title = useEditor((s) => s.deck.title);
  const deck = useMemo(() => ({ slides, title }), [slides, title]);
  /** Build steps are indented under their parent; slides inheriting from a hidden slide are not (M24). */
  const indentOf = (slide: Slide) => Math.min(buildDepth(deck, slide), MAX_INDENT) * INDENT_PX;
  const size = useEditor((s) => s.deck.slideSize);
  const current = useEditor((s) => s.currentSlideId);
  /** Thumbnails fill the slide list, which the user can widen (M24). */
  const thumbWidth = useLayout((s) => s.sidebar) - THUMB_GUTTER_PX;
  const [dragging, setDragging] = useState<string | null>(null);
  /** The position (1-based) in the slide list of a build step's parent, or null (none, or hidden). */
  const parentNumber = (slide: Slide): number | null => {
    const i = slide.parent === undefined ? -1 : slides.findIndex((s) => s.id === slide.parent);
    return i < 0 || slides[i]!.hidden ? null : i + 1;
  };
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [menu, setMenu] = useState<SlideMenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  // While the slide list has the keyboard, the focus follows the current slide (arrow keys, Escape).
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list || !current || !list.contains(document.activeElement)) return;
    list.querySelector<HTMLElement>(`[data-slide-id="${current}"]`)?.focus();
  }, [current]);

  const onDragOver = (e: DragEvent, index: number) => {
    if (!dragging) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDropAt(e.clientY < r.top + r.height / 2 ? index : index + 1);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (dragging && dropAt !== null) {
      const from = slides.findIndex((s) => s.id === dragging);
      const index = dropAt > from ? dropAt - 1 : dropAt;
      if (index !== from) dispatch('slide.move', { ids: [dragging], index });
    }
    setDragging(null);
    setDropAt(null);
  };

  return (
    <aside
      ref={listRef}
      className="sidebar"
      aria-label="Slides"
      onDrop={onDrop}
      onDragOver={(e) => dragging && e.preventDefault()}
      onKeyDown={(e) => {
        // The slide list's keys (M24, M25): Tab nests the current slide under the slide before it,
        // Shift+Tab lifts it a level, Ctrl+↑/↓ moves it, Delete deletes it.
        const id = slideListCommand(e.nativeEvent);
        if (!id) return;
        e.preventDefault();
        runAppCommand(id);
      }}
    >
      {slides.map((slide, index) => (
        <div key={slide.id} style={{ paddingLeft: indentOf(slide) }}>
          {slide.section !== undefined && (
            <div className={slide.hidden ? 'section-header hidden-section' : 'section-header'} title={slide.hidden ? 'This slide is hidden, so its section does not count.' : `Section: ${slide.section}`}>
              {slide.section}
            </div>
          )}
          {dropAt === index && <div className="drop-line" />}
          <button
            type="button"
            className={['thumb', slide.id === current ? 'active' : '', slide.hidden ? 'hidden-slide' : '', slide.parent !== undefined ? 'child' : ''].join(' ').replace(/\s+/g, ' ').trim()}
            title={slide.hidden ? 'This slide is hidden: it is not presented or exported. Other slides can still inherit from it.' : undefined}
            data-slide-id={slide.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              setDragging(slide.id);
            }}
            onDragEnd={() => {
              setDragging(null);
              setDropAt(null);
            }}
            onDragOver={(e) => onDragOver(e, index)}
            onClick={() => setCurrentSlide(slide.id)}
            onFocus={() => setCurrentSlide(slide.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setCurrentSlide(slide.id);
              setMenu({ slideId: slide.id, x: e.clientX, y: e.clientY });
            }}
            onKeyDown={(e) => {
              // Enter goes into the slide: the canvas takes the keyboard, so Tab steps through its objects.
              if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
              e.preventDefault();
              e.stopPropagation();
              setCurrentSlide(slide.id);
              document.querySelector<HTMLElement>('main.canvas')?.focus();
            }}
          >
            <span className="thumb-number">
              {index + 1}
              {parentNumber(slide) !== null && (
                <span className="thumb-parent" title={`This slide inherits from slide ${parentNumber(slide)}.`}>
                  ↳{parentNumber(slide)}
                </span>
              )}
            </span>
            {slide.hidden && <span className="thumb-badge">Hidden</span>}
            <Thumbnail slide={slide} size={size} deck={deck} width={thumbWidth - indentOf(slide)} />
          </button>
          {dropAt === slides.length && index === slides.length - 1 && <div className="drop-line" />}
        </div>
      ))}
      {menu && <SlideMenu at={menu} close={closeMenu} />}
      {slides.length === 0 && (
        <button type="button" className="add-first" onClick={() => runAppCommand('slide.new')}>
          Click to add a slide
        </button>
      )}
    </aside>
  );
}
