/**
 * Comments on the slide (decision 0050 §2): a marker per comment, the dashed box of a rectangle
 * comment, the objects of the selected comment or change outlined, and New Comment's click (a
 * point) or drag (a rectangle). Drawn in the editor only, never in the show or in exports.
 */
import { changedObjectIds, commentArea, objectBounds, unionBounds, walkObjects, type Area, type Deck, type Slide } from '@combodeck/core';
import { useRef, useState, type MouseEvent, type PointerEvent, type ReactElement } from 'react';
import { cancelPlacing, draftAnchor, moveDraft, placeComment, selectComment, useReview, type Anchor } from '../editor/review.ts';
import { useEscape } from './useEscape.ts';

const PX_PER_PT = 96 / 72;
/** Below this drag, in screen px, New Comment makes a point comment. */
const CLICK_PX = 5;

interface Props {
  deck: Deck;
  slide: Slide;
  zoom: number;
  width: number;
  height: number;
}

function objectsArea(slide: Slide, ids: readonly string[]): Area | null {
  const wanted = new Set(ids);
  const found = [...walkObjects(slide.objects)].filter((o) => wanted.has(o.id));
  if (!found.length) return null;
  const b = unionBounds(found.map(objectBounds));
  return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
}

export function CommentsOverlay({ deck, slide, zoom, width, height }: Props): ReactElement | null {
  const show = useReview((s) => s.showComments);
  const placing = useReview((s) => s.placing);
  const selected = useReview((s) => s.selectedComment);
  const selectedChange = useReview((s) => s.selectedChange);
  const draft = useReview((s) => s.draft);
  const k = PX_PER_PT * zoom;
  // A resolved comment has no marker, except while it is selected, to show where it was.
  const comments = show ? (slide.comments ?? []).filter((c) => !c.resolved || c.id === selected) : [];
  const change = selectedChange ? deck.changes?.find((c) => c.id === selectedChange) : undefined;
  const changeEntry = change?.slides.find((s) => s.id === slide.id);
  const changeArea = changeEntry ? objectsArea(slide, changedObjectIds(changeEntry)) : null;
  // The comment being written or edited: its place can be dragged on the slide.
  const anchor = draft?.slide === slide.id ? draftAnchor(draft) : null;
  const editing = draft?.kind === 'edit' && !draft.reply ? draft.comment : null;
  const draftArea = anchor ? commentArea(slide, anchor) : null;
  if (!comments.length && !placing && !changeArea && !draftArea) return null;
  const box = (a: Area, className: string, key: string) => (
    <rect key={key} className={className} x={a.x * k} y={a.y * k} width={Math.max(1, a.width * k)} height={Math.max(1, a.height * k)} />
  );
  let wholeSlide = 0;
  return (
    <>
      <svg className="comments-overlay" width={width} height={height} aria-hidden>
        {comments.map((c) => {
          if (c.id === editing) return null;
          if (c.rect) return box(c.rect, c.id === selected ? 'comment-rect selected' : 'comment-rect', c.id);
          if (c.id === selected && c.objects?.length) {
            const a = objectsArea(slide, c.objects);
            return a ? box(a, 'comment-rect selected', c.id) : null;
          }
          return null;
        })}
        {changeArea && change && box(changeArea, `change-rect ${change.author}`, 'change')}
        {draftArea && !anchor?.rect && !anchor?.at && box(draftArea, 'comment-rect selected', 'draft')}
      </svg>
      {comments.map((c, i) => {
        if (c.id === editing) return null;
        const area = commentArea(slide, c);
        let x: number;
        let y: number;
        if (c.at) ({ x, y } = c.at);
        else if (area) {
          x = area.x + area.width;
          y = area.y;
        } else {
          x = deck.slideSize.width - 6 - 22 * wholeSlide++;
          y = 6;
        }
        const replies = c.replies?.length ?? 0;
        const answered = c.replies?.some((r) => r.author === 'agent');
        return (
          <button
            key={c.id}
            type="button"
            className={['comment-marker', c.author, answered ? 'answered' : '', c.resolved ? 'resolved' : '', c.id === selected ? 'selected' : ''].join(' ').trim()}
            style={{ left: Math.min(width - 10, Math.max(10, x * k)), top: Math.min(height - 10, Math.max(10, y * k)) }}
            title={c.text}
            aria-label={`Comment ${i + 1}: ${c.text}`}
            data-comment-marker={c.id}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => selectComment(c.id)}
          >
            {replies > 0 ? replies + 1 : ''}
          </button>
        );
      })}
      {anchor && !placing && (anchor.rect || anchor.at) && <AreaEditor anchor={anchor} k={k} size={deck.slideSize} />}
      {placing && <Placer zoom={zoom} width={width} height={height} size={deck.slideSize} />}
    </>
  );
}

/** New Comment's tool: a click places a point comment, a drag a rectangle comment. */
function Placer({ zoom, width, height, size }: { zoom: number; width: number; height: number; size: { width: number; height: number } }): ReactElement {
  const k = PX_PER_PT * zoom;
  const start = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [drag, setDrag] = useState<Area | null>(null);
  useEscape(cancelPlacing);
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(size.width, Math.max(0, (e.clientX - r.left) / k)),
      y: Math.min(size.height, Math.max(0, (e.clientY - r.top) / k)),
    };
  };
  const areaTo = (s: { x: number; y: number }, p: { x: number; y: number }): Area => {
    return { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), width: Math.abs(p.x - s.x), height: Math.abs(p.y - s.y) };
  };
  return (
    <div
      className="comment-placer"
      style={{ width, height }}
      data-testid="comment-placer"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { ...at(e), cx: e.clientX, cy: e.clientY };
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        if (start.current) setDrag(areaTo(start.current, at(e)));
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        const s = start.current;
        start.current = null;
        setDrag(null);
        if (!s) return;
        const p = at(e);
        if (Math.hypot(e.clientX - s.cx, e.clientY - s.cy) < CLICK_PX) placeComment({ at: { x: s.x, y: s.y } });
        else placeComment({ rect: areaTo(s, p) });
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {drag && (
        <svg width={width} height={height} aria-hidden>
          <rect className="comment-rect selected" x={drag.x * k} y={drag.y * k} width={drag.width * k} height={drag.height * k} />
        </svg>
      )}
    </div>
  );
}

type Grip = 'move' | 'nw' | 'ne' | 'sw' | 'se';
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The place of the comment being written or edited: drag a rectangle or its corners, or a point. */
function AreaEditor({ anchor, k, size }: { anchor: Anchor; k: number; size: { width: number; height: number } }): ReactElement {
  const drag = useRef<{ grip: Grip; sx: number; sy: number } | null>(null);
  const latest = useRef<Anchor | null>(null);
  const [live, setLive] = useState<Anchor | null>(null);
  const shown = live ?? anchor;
  const moved = (grip: Grip, dx: number, dy: number): Anchor => {
    if (anchor.at) return { at: { x: clamp(anchor.at.x + dx, 0, size.width), y: clamp(anchor.at.y + dy, 0, size.height) } };
    const r = anchor.rect!;
    if (grip === 'move') return { rect: { ...r, x: clamp(r.x + dx, 0, size.width - r.width), y: clamp(r.y + dy, 0, size.height - r.height) } };
    let [x1, y1, x2, y2] = [r.x, r.y, r.x + r.width, r.y + r.height];
    if (grip === 'nw' || grip === 'sw') x1 += dx;
    else x2 += dx;
    if (grip === 'nw' || grip === 'ne') y1 += dy;
    else y2 += dy;
    [x1, x2] = [clamp(Math.min(x1, x2), 0, size.width), clamp(Math.max(x1, x2), 0, size.width)];
    [y1, y2] = [clamp(Math.min(y1, y2), 0, size.height), clamp(Math.max(y1, y2), 0, size.height)];
    return { rect: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } };
  };
  const handlers = (grip: Grip) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { grip, sx: e.clientX, sy: e.clientY };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d) return;
      e.stopPropagation();
      latest.current = moved(d.grip, (e.clientX - d.sx) / k, (e.clientY - d.sy) / k);
      setLive(latest.current);
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (!drag.current) return;
      e.stopPropagation();
      drag.current = null;
      if (latest.current) moveDraft(latest.current);
      latest.current = null;
      setLive(null);
    },
    onDoubleClick: (e: MouseEvent<HTMLDivElement>) => e.stopPropagation(),
  });
  if (shown.at) {
    return (
      <div
        className="comment-edit-point"
        style={{ left: shown.at.x * k, top: shown.at.y * k }}
        title="Drag to move the comment."
        data-testid="comment-area-point"
        {...handlers('move')}
      />
    );
  }
  const r = shown.rect!;
  return (
    <div
      className="comment-edit-rect"
      style={{ left: r.x * k, top: r.y * k, width: r.width * k, height: r.height * k }}
      title="Drag to move the area the comment is about, or drag a corner to resize it."
      data-testid="comment-area-rect"
      {...handlers('move')}
    >
      {(['nw', 'ne', 'sw', 'se'] as const).map((g) => (
        <div key={g} className={`comment-edit-grip ${g}`} data-grip={g} {...handlers(g)} />
      ))}
    </div>
  );
}
