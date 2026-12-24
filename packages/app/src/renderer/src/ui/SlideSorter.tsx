import type { Slide, SlideSize } from '@combodeck/core';
import { SlideContent } from '@combodeck/render';
import { memo, useState, type DragEvent, type ReactElement } from 'react';
import { runAppCommand } from '../editor/appCommands.ts';
import { dispatch, setCurrentSlide, useEditor } from '../editor/store.ts';

const THUMB_WIDTH_PX = 132;
/** CSS px per point. */
const PX_PER_PT = 96 / 72;

const Thumbnail = memo(function Thumbnail({ slide, size }: { slide: Slide; size: SlideSize }): ReactElement {
  const scale = THUMB_WIDTH_PX / (size.width * PX_PER_PT);
  return (
    <div className="thumb-page" style={{ width: THUMB_WIDTH_PX, height: size.height * PX_PER_PT * scale }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <SlideContent slide={slide} size={size} />
      </div>
    </div>
  );
});

export function SlideSorter(): ReactElement {
  const slides = useEditor((s) => s.deck.slides);
  const size = useEditor((s) => s.deck.slideSize);
  const current = useEditor((s) => s.currentSlideId);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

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
    <aside className="sidebar" aria-label="Slides" onDrop={onDrop} onDragOver={(e) => dragging && e.preventDefault()}>
      {slides.map((slide, index) => (
        <div key={slide.id}>
          {dropAt === index && <div className="drop-line" />}
          <button
            type="button"
            className={slide.id === current ? 'thumb active' : 'thumb'}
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
          >
            <span className="thumb-number">{index + 1}</span>
            <Thumbnail slide={slide} size={size} />
          </button>
          {dropAt === slides.length && index === slides.length - 1 && <div className="drop-line" />}
        </div>
      ))}
      {slides.length === 0 && (
        <button type="button" className="add-first" onClick={() => runAppCommand('slide.new')}>
          Click to add a slide
        </button>
      )}
    </aside>
  );
}
