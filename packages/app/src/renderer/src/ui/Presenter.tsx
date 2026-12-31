/**
 * Presentation mode (SCOPE §6.1, M26, decision 0031). The deck full screen, one slide at a time,
 * scaled to fit on black. Next: →, ↓, Space, Enter, Page Down, N, click. Previous: ←, ↑, Backspace,
 * Page Up, P. Esc leaves. The presenting tools: pen (Ctrl+P), laser pointer (Ctrl+L), a highlight
 * rectangle dragged with the mouse (H), the normal arrow (Ctrl+A) and erase all ink (E). Ink lives
 * for the show only, per slide.
 *
 * Presenter view (Alt+F5) shows the presenter the current slide, the next one, the notes (math
 * included) and a timer. With a second screen, the audience window shows the slide there: it is a
 * second browser window drawn by this same React tree through a portal, so the slides, the ink and
 * the laser stay in step without any copying.
 */
import { visibleSlides, type RichNode, type Slide, type SlideSize } from '@combodeck/core';
import { PlayMediaContext, RichContent, SlideContent } from '@combodeck/render';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { stopPresenting, useEditor } from '../editor/store.ts';
import { fitSlideText } from '../text/fitText.ts';

const PX_PER_PT = 96 / 72;

const NEXT = new Set(['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown', 'n', 'N']);
const PREV = new Set(['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp', 'p', 'P']);

export type ShowTool = 'arrow' | 'pen' | 'laser' | 'highlight';
type Point = { x: number; y: number };
/** A pen stroke or a highlight rectangle, in slide points. */
export type Ink = { kind: 'pen'; points: Point[] } | { kind: 'box'; x: number; y: number; width: number; height: number };

const PEN = '#e03131';
const HIGHLIGHT_FILL = 'rgba(255, 214, 10, 0.28)';
const HIGHLIGHT_EDGE = '#f2b705';

export function Presenter(): ReactElement | null {
  const presenting = useEditor((s) => s.presenting);
  if (!presenting) return null;
  return <Show start={presenting.index} presenterView={presenting.presenterView} />;
}

/** The show's state, shared by the audience view(s) and presenter view. */
interface ShowState {
  deck: ReturnType<typeof useEditor.getState>['deck'];
  shown: Slide[];
  index: number;
  count: number;
  tool: ShowTool;
  ink: readonly Ink[];
  draft: Ink | null;
  laser: Point | null;
  setLaser(p: Point | null): void;
  startInk(p: Point): void;
  moveInk(p: Point): void;
  endInk(): void;
  /** Erase all ink on the current slide. */
  erase(): void;
  go(i: number): void;
}

function Show({ start, presenterView }: { start: number; presenterView: boolean }): ReactElement {
  const deck = useEditor((s) => s.deck);
  const [index, setIndex] = useState(start);
  const [tool, setTool] = useState<ShowTool>('arrow');
  const [inks, setInks] = useState<ReadonlyMap<string, readonly Ink[]>>(new Map());
  const [draft, setDraft] = useState<Ink | null>(null);
  const [laser, setLaser] = useState<Point | null>(null);
  const [hud, setHud] = useState(true);
  const hudTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drag = useRef<Point | null>(null);
  // Hidden slides (masters) are not presented; child slides step through as builds (decision 0012).
  const shown = useMemo(() => visibleSlides(deck), [deck]);
  const count = shown.length;
  const slide = index < count ? shown[index] : undefined;
  const audience = useAudienceWindow(presenterView);

  const showHud = () => {
    setHud(true);
    clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHud(false), 1500);
  };
  const go = (i: number) => {
    setIndex(Math.max(0, Math.min(count, i))); // `count` is the end screen
    setDraft(null);
    showHud();
  };
  useLayoutEffect(() => {
    if (index > count) setIndex(count);
  }, [index, count]);

  const addInk = (ink: Ink) => {
    if (!slide) return;
    setInks((m) => new Map(m).set(slide.id, [...(m.get(slide.id) ?? []), ink]));
  };
  const state: ShowState = {
    deck,
    shown,
    index,
    count,
    tool,
    ink: (slide && inks.get(slide.id)) ?? [],
    draft,
    laser,
    setLaser,
    go,
    erase() {
      if (slide) setInks((m) => new Map(m).set(slide.id, []));
    },
    startInk(p) {
      drag.current = p;
      setDraft(tool === 'pen' ? { kind: 'pen', points: [p] } : { kind: 'box', x: p.x, y: p.y, width: 0, height: 0 });
    },
    moveInk(p) {
      const a = drag.current;
      if (!a) return;
      setDraft((d) =>
        !d ? d : d.kind === 'pen' ? { ...d, points: [...d.points, p] } : { kind: 'box', x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), width: Math.abs(p.x - a.x), height: Math.abs(p.y - a.y) },
      );
    },
    endInk() {
      drag.current = null;
      setDraft((d) => {
        if (d && (d.kind === 'pen' ? d.points.length > 1 : d.width > 2 && d.height > 2)) addInk(d);
        return null;
      });
    },
  };

  // Keys: next, previous, the tools, erase and Escape; nothing reaches the editor.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e: KeyboardEvent) => {
    e.stopPropagation();
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') stopPresenting();
    else if (ctrl && (e.key === 'p' || e.key === 'P')) setTool((t) => (t === 'pen' ? 'arrow' : 'pen'));
    else if (ctrl && (e.key === 'l' || e.key === 'L')) setTool((t) => (t === 'laser' ? 'arrow' : 'laser'));
    else if (ctrl && (e.key === 'a' || e.key === 'A')) setTool('arrow');
    else if (ctrl || e.altKey) return;
    else if (e.key === 'h' || e.key === 'H') setTool((t) => (t === 'highlight' ? 'arrow' : 'highlight'));
    else if (e.key === 'e' || e.key === 'E') state.erase();
    else if (NEXT.has(e.key)) go(index + 1);
    else if (PREV.has(e.key)) go(index - 1);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey, true);
    audience?.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      audience?.removeEventListener('keydown', onKey, true);
    };
  }, [audience]);

  useEffect(() => {
    void window.combodeck.window.setFullScreen(true);
    showHud();
    return () => {
      clearTimeout(hudTimer.current);
      void window.combodeck.window.setFullScreen(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per show
  }, []);
  useEffect(() => setLaser(null), [tool, index]);

  const counter = (
    <div className={hud ? 'presenter-counter visible' : 'presenter-counter'} data-testid="presenter-counter">
      {Math.min(index + 1, count)} / {count}
    </div>
  );
  return (
    <>
      {presenterView ? (
        <PresenterView state={state} setTool={setTool} />
      ) : (
        <AudienceView state={state} win={window} testId="presenter">
          {counter}
        </AudienceView>
      )}
      {audience &&
        createPortal(
          <AudienceView state={state} win={audience} testId="audience">
            {null}
          </AudienceView>,
          audience.document.body,
        )}
    </>
  );
}

/** The slide full window on black, with the ink, for the audience (or the presenter without presenter view). */
function AudienceView({ state, win, testId, children }: { state: ShowState; win: Window; testId: string; children: ReactElement | null }): ReactElement {
  const view = useWindowSize(win);
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(idleTimer.current), []);
  const { deck, index, count, tool } = state;
  const slide = index < count ? state.shown[index] : undefined;
  const size = deck.slideSize;
  const scale = Math.min(view.width / (size.width * PX_PER_PT), view.height / (size.height * PX_PER_PT));
  return (
    <div
      className={['presenter', idle || tool === 'laser' ? 'idle' : '', tool !== 'arrow' ? `tool-${tool}` : ''].join(' ').trim()}
      role="dialog"
      aria-label="Slide show"
      data-testid={testId}
      data-index={index}
      data-tool={tool}
      onClick={() => tool === 'arrow' && state.go(index + 1)}
      onContextMenu={(e) => {
        e.preventDefault();
        state.go(index - 1);
      }}
      onMouseMove={() => {
        setIdle(false);
        clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(() => setIdle(true), 2000);
      }}
    >
      {!slide ? <div className="presenter-end">End of slide show. Click or press Esc to exit.</div> : <SlideWithInk state={state} slide={slide} size={size} scale={scale} interactive />}
      {children}
    </div>
  );
}

/** One slide scaled to `scale`, with the show's ink and laser over it; `interactive` takes the mouse for the tools. */
function SlideWithInk({ state, slide, size, scale, interactive = false, ink = true }: { state: ShowState; slide: Slide; size: SlideSize; scale: number; interactive?: boolean; ink?: boolean }): ReactElement {
  const k = PX_PER_PT * scale;
  const toSlide = (e: ReactPointerEvent<SVGSVGElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };
  const drawing = interactive && (state.tool === 'pen' || state.tool === 'highlight');
  // Fitted text: the stored scale is stale on a slide the editor has not shown, so fit it here.
  const content = useRef<HTMLDivElement>(null);
  const deck = state.deck;
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    fitSlideText(el, deck, slide);
    // Fonts arriving late change the text's size.
    let live = true;
    void document.fonts.ready.then(() => live && fitSlideText(el, deck, slide));
    return () => {
      live = false;
    };
  }, [deck, slide, scale]);
  return (
    <div className="presenter-slide" style={{ width: size.width * k, height: size.height * k, position: 'relative' }}>
      <div ref={content} style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <PlayMediaContext value={true}>
          <SlideContent slide={slide} size={size} deck={state.deck} />
        </PlayMediaContext>
      </div>
      {ink && (
        <svg
          className="show-ink"
          data-testid="show-ink"
          width={size.width * k}
          height={size.height * k}
          viewBox={`0 0 ${size.width} ${size.height}`}
          style={{ position: 'absolute', left: 0, top: 0, pointerEvents: interactive && state.tool !== 'arrow' ? 'auto' : 'none' }}
          onPointerDown={(e) => {
            if (!drawing) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            state.startInk(toSlide(e));
          }}
          onPointerMove={(e) => {
            if (state.tool === 'laser' && interactive) state.setLaser(toSlide(e));
            else if (drawing) state.moveInk(toSlide(e));
          }}
          onPointerUp={() => drawing && state.endInk()}
          onPointerLeave={() => state.tool === 'laser' && interactive && state.setLaser(null)}
          onClick={(e) => e.stopPropagation()}
        >
          {[...state.ink, ...(state.draft ? [state.draft] : [])].map((d, i) => <InkMark key={i} ink={d} />)}
          {state.laser && state.tool === 'laser' && (
            <g data-testid="laser">
              <circle cx={state.laser.x} cy={state.laser.y} r={9 / k} fill="rgba(255, 40, 40, 0.35)" />
              <circle cx={state.laser.x} cy={state.laser.y} r={4 / k} fill="#ff2424" />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

function InkMark({ ink }: { ink: Ink }): ReactElement {
  if (ink.kind === 'box') {
    return <rect x={ink.x} y={ink.y} width={ink.width} height={ink.height} fill={HIGHLIGHT_FILL} stroke={HIGHLIGHT_EDGE} strokeWidth={2} vectorEffect="non-scaling-stroke" data-ink="box" />;
  }
  return <polyline points={ink.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={PEN} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" data-ink="pen" />;
}

const TOOL_BUTTONS: { tool: ShowTool; label: string; keys: string }[] = [
  { tool: 'arrow', label: 'Arrow', keys: 'Ctrl+A' },
  { tool: 'pen', label: 'Pen', keys: 'Ctrl+P' },
  { tool: 'laser', label: 'Laser', keys: 'Ctrl+L' },
  { tool: 'highlight', label: 'Highlight', keys: 'H' },
];

/** What the presenter sees in presenter view: the slide, the next slide, the notes and a timer. */
function PresenterView({ state, setTool }: { state: ShowState; setTool: (t: ShowTool) => void }): ReactElement {
  const view = useWindowSize(window);
  const { deck, index, count, shown } = state;
  const slide = index < count ? shown[index] : undefined;
  const next = shown[index + 1];
  const size = deck.slideSize;
  const elapsed = useElapsed();
  const mainW = view.width * 0.62;
  const mainH = view.height - 120;
  const scale = Math.min(mainW / (size.width * PX_PER_PT), mainH / (size.height * PX_PER_PT));
  const nextScale = (view.width * 0.3) / (size.width * PX_PER_PT);
  const notes = slide?.notes as RichNode | undefined;
  return (
    <div className="presenter-view" role="dialog" aria-label="Presenter view" data-testid="presenter-view" data-index={index} data-tool={state.tool}>
      <div className="pv-bar">
        <span className="pv-timer" data-testid="pv-timer" title="Time since the show started">
          {elapsed}
        </span>
        <span className="pv-count">
          Slide {Math.min(index + 1, count)} of {count}
        </span>
        <span className="pv-tools" role="group" aria-label="Presenting tools">
          <button type="button" onClick={() => state.go(index - 1)} title="Previous slide (←)">
            ◀ Previous
          </button>
          <button type="button" onClick={() => state.go(index + 1)} title="Next slide (→)">
            Next ▶
          </button>
          {TOOL_BUTTONS.map((b) => (
            <button key={b.tool} type="button" aria-pressed={state.tool === b.tool} onClick={() => setTool(b.tool)} title={`${b.label} (${b.keys})`}>
              {b.label}
            </button>
          ))}
          <button type="button" title="Erase all ink on this slide (E)" onClick={() => state.erase()} disabled={state.ink.length === 0}>
            Erase ink
          </button>
          <button type="button" onClick={() => stopPresenting()} title="End the slide show (Esc)">
            End show
          </button>
        </span>
      </div>
      <div className="pv-body">
        <div className="pv-current">{slide ? <SlideWithInk state={state} slide={slide} size={size} scale={scale} interactive /> : <div className="presenter-end">End of slide show.</div>}</div>
        <div className="pv-side">
          <div className="pv-label">Next</div>
          {next ? <SlideWithInk state={{ ...state, ink: [], draft: null, laser: null }} slide={next} size={size} scale={nextScale} ink={false} /> : <div className="pv-none">{slide ? 'The end of the show.' : ''}</div>}
          <div className="pv-label">Notes</div>
          <div className="pv-notes" data-testid="pv-notes">
            {notes ? <RichContent doc={notes} /> : <p className="pv-none">This slide has no notes.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Minutes and seconds since the show started. */
function useElapsed(): string {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor((now - startedAt) / 1000);
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
}

function useWindowSize(win: Window): { width: number; height: number } {
  const [size, setSize] = useState({ width: win.innerWidth, height: win.innerHeight });
  useEffect(() => {
    const on = () => setSize({ width: win.innerWidth, height: win.innerHeight });
    on();
    win.addEventListener('resize', on);
    return () => win.removeEventListener('resize', on);
  }, [win]);
  return size;
}

/**
 * The audience window of presenter view, when a second screen can take it: a blank window of this
 * renderer's origin with the app's styles copied in. Closed when the show ends.
 */
function useAudienceWindow(presenterView: boolean): Window | null {
  const [win, setWin] = useState<Window | null>(null);
  useEffect(() => {
    if (!presenterView) return;
    let opened: Window | null = null;
    let cancelled = false;
    void window.combodeck.window.audienceScreen().then((ok) => {
      if (!ok || cancelled) return;
      opened = window.open('', 'combodeck-audience');
      if (!opened) return;
      const doc = opened.document;
      doc.title = 'ComboDeck audience';
      const base = doc.createElement('base');
      base.href = window.location.href;
      doc.head.append(base);
      for (const el of document.head.querySelectorAll('style, link[rel="stylesheet"]')) doc.head.append(el.cloneNode(true));
      doc.body.style.margin = '0';
      doc.body.style.background = '#000';
      setWin(opened);
    });
    return () => {
      cancelled = true;
      opened?.close();
      setWin(null);
    };
  }, [presenterView]);
  // Closing the audience window ends nothing: the presenter keeps presenter view.
  useEffect(() => {
    if (!win) return;
    const t = setInterval(() => win.closed && setWin(null), 1000);
    return () => clearInterval(t);
  }, [win]);
  return win;
}
