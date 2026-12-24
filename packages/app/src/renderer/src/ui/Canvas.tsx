/**
 * The slide canvas: one slide at the current zoom, with selection. Zoom is a single CSS
 * `transform: scale()` on the slide (decision 0001); the viewport owns scrolling and panning.
 */
import { boundsContain, boundsFromPoints, boxBounds, boxCorners, type Point, type SlideObject } from '@combodeck/core';
import { SlideContent } from '@combodeck/render';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { select, setZoom, useEditor } from '../editor/store.ts';

/** CSS px per point. */
const PX_PER_PT = 96 / 72;
/** Gap around the slide, in px. */
const PAD = 40;
/** A press that moves less than this (px) is a click, not a drag. */
const CLICK_SLOP = 3;

type Gesture =
  | { kind: 'press'; id: string; start: Point; moved: boolean }
  | { kind: 'marquee'; start: Point; additive: boolean; base: string[]; moved: boolean }
  | { kind: 'pan'; x: number; y: number; left: number; top: number };

function SelectionOverlay({
  objects,
  selection,
  marquee,
  size,
}: {
  objects: readonly SlideObject[];
  selection: readonly string[];
  marquee: { a: Point; b: Point } | null;
  size: { width: number; height: number };
}): ReactElement {
  const selected = new Set(selection);
  return (
    <svg
      className="selection-overlay"
      viewBox={`0 0 ${size.width} ${size.height}`}
      width="100%"
      height="100%"
      overflow="visible"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
    >
      {objects
        .filter((o) => selected.has(o.id))
        .map((o) => (
          <polygon
            key={o.id}
            data-selected-id={o.id}
            points={boxCorners(o)
              .map((p) => `${p.x},${p.y}`)
              .join(' ')}
            fill="none"
            stroke="#2b6f77"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      {marquee && (
        <rect
          className="marquee"
          x={Math.min(marquee.a.x, marquee.b.x)}
          y={Math.min(marquee.a.y, marquee.b.y)}
          width={Math.abs(marquee.b.x - marquee.a.x)}
          height={Math.abs(marquee.b.y - marquee.a.y)}
          fill="rgba(43, 111, 119, 0.08)"
          stroke="#2b6f77"
          strokeWidth={1}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

export function Canvas(): ReactElement {
  const size = useEditor((s) => s.deck.slideSize);
  const slide = useEditor((s) => s.deck.slides.find((x) => x.id === s.currentSlideId));
  const selection = useEditor((s) => s.selection);
  const zoom = useEditor((s) => s.zoom);
  const fit = useEditor((s) => s.fit);
  const viewport = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const zoomAnchor = useRef<{ slide: Point; client: Point } | null>(null);
  const [marquee, setMarquee] = useState<{ a: Point; b: Point } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);

  const widthPx = size.width * PX_PER_PT * zoom;
  const heightPx = size.height * PX_PER_PT * zoom;

  // Fit zoom follows the window size.
  const applyFit = useCallback(() => {
    const el = viewport.current;
    if (!el || !useEditor.getState().fit) return;
    const z = Math.min(
      (el.clientWidth - 2 * PAD) / (size.width * PX_PER_PT),
      (el.clientHeight - 2 * PAD) / (size.height * PX_PER_PT),
    );
    if (z > 0 && Math.abs(z - useEditor.getState().zoom) > 1e-4) setZoom(z, true);
  }, [size.width, size.height]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(applyFit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [applyFit]);
  useEffect(() => {
    if (fit) applyFit();
  }, [fit, applyFit]);

  // Keep the point under the cursor fixed while Ctrl+wheel zooming.
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const el = viewport.current;
    const pg = page.current;
    if (!anchor || !el || !pg) return;
    zoomAnchor.current = null;
    const r = pg.getBoundingClientRect();
    el.scrollLeft += r.left + anchor.slide.x * PX_PER_PT * zoom - anchor.client.x;
    el.scrollTop += r.top + anchor.slide.y * PX_PER_PT * zoom - anchor.client.y;
  }, [zoom]);

  const toSlide = useCallback(
    (clientX: number, clientY: number): Point => {
      const r = page.current!.getBoundingClientRect();
      return { x: (clientX - r.left) / (PX_PER_PT * zoom), y: (clientY - r.top) / (PX_PER_PT * zoom) };
    },
    [zoom],
  );

  // Ctrl+wheel zooms; plain wheel scrolls. Needs a non-passive listener to prevent page zoom.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { zoom: z } = useEditor.getState();
      const next = Math.min(8, Math.max(0.1, z * Math.exp(-e.deltaY * 0.0015)));
      zoomAnchor.current = { slide: toSlide(e.clientX, e.clientY), client: { x: e.clientX, y: e.clientY } };
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [toSlide]);

  // Hold Space to pan with the left button.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) {
        setSpaceDown(true);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = viewport.current!;
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      gesture.current = { kind: 'pan', x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || !slide) return;
    el.focus();
    const additive = e.shiftKey || e.ctrlKey;
    const hit = (e.target as HTMLElement).closest<HTMLElement>('.cd-object')?.dataset['objectId'];
    if (hit) {
      if (additive) select(selection.includes(hit) ? selection.filter((id) => id !== hit) : [...selection, hit]);
      else if (!selection.includes(hit)) select([hit]);
      else {
        // Clicking one of several selected objects selects just it on release, unless it drags.
        gesture.current = { kind: 'press', id: hit, start: toSlide(e.clientX, e.clientY), moved: false };
        el.setPointerCapture(e.pointerId);
      }
      return; // dragging objects arrives with M2
    }
    const start = toSlide(e.clientX, e.clientY);
    gesture.current = { kind: 'marquee', start, additive, base: additive ? selection : [], moved: false };
    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pan') {
      viewport.current!.scrollLeft = g.left - (e.clientX - g.x);
      viewport.current!.scrollTop = g.top - (e.clientY - g.y);
      return;
    }
    const p = toSlide(e.clientX, e.clientY);
    const movedPx = Math.hypot(p.x - g.start.x, p.y - g.start.y) * PX_PER_PT * zoom;
    if (!g.moved && movedPx < CLICK_SLOP) return;
    g.moved = true;
    if (g.kind === 'press') return;
    setMarquee({ a: g.start, b: p });
    const box = boundsFromPoints(g.start, p);
    const inside = (slide?.objects ?? []).filter((o) => boundsContain(box, boxBounds(o))).map((o) => o.id);
    select([...new Set([...g.base, ...inside])]);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    viewport.current?.releasePointerCapture(e.pointerId);
    setMarquee(null);
    if (g?.kind === 'marquee' && !g.moved && !g.additive) select([]);
    if (g?.kind === 'press' && !g.moved) select([g.id]);
  };

  return (
    <main
      ref={viewport}
      className={spaceDown ? 'canvas panning' : 'canvas'}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="canvas-sizer" style={{ width: widthPx + 2 * PAD, height: heightPx + 2 * PAD, padding: PAD }}>
        {slide ? (
          <div
            ref={page}
            className="canvas-page"
            data-testid="slide-canvas"
            data-slide-id={slide.id}
            style={{ width: widthPx, height: heightPx }}
          >
            <div style={{ transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
              <SlideContent slide={slide} size={size}>
                <SelectionOverlay objects={slide.objects} selection={selection} marquee={marquee} size={size} />
              </SlideContent>
            </div>
          </div>
        ) : (
          <div className="canvas-empty">No slides. Use New Slide on the Home tab.</div>
        )}
      </div>
    </main>
  );
}

