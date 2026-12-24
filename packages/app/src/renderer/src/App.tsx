import { useState } from 'react';
import { createDeck, fromPt, type Deck, type Slide } from '@combodeck/core';

const RIBBON_TABS = ['Home', 'Insert', 'Design'] as const;
type RibbonTab = (typeof RIBBON_TABS)[number];

function formatLength(pt: number, deck: Deck): string {
  const value = fromPt(pt, deck.units);
  return `${Number(value.toFixed(3))} ${deck.units}`;
}

function SlideView({ deck, slide }: { deck: Deck; slide: Slide }) {
  const { width, height } = deck.slideSize;
  return (
    <svg
      className="slide"
      data-testid="slide-canvas"
      data-slide-id={slide.id}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Slide"
    >
      <rect x={0} y={0} width={width} height={height} fill="#ffffff" />
    </svg>
  );
}

export function App() {
  const [deck] = useState<Deck>(() => createDeck());
  const [tab, setTab] = useState<RibbonTab>('Home');
  const [currentIndex, setCurrentIndex] = useState(0);
  const current = deck.slides[currentIndex];
  const { versions } = window.combodeck;

  return (
    <div className="app">
      <header className="ribbon">
        <div className="ribbon-tabs" role="tablist">
          <span className="brand">ComboDeck</span>
          {RIBBON_TABS.map((name) => (
            <button
              key={name}
              role="tab"
              aria-selected={tab === name}
              className={tab === name ? 'tab active' : 'tab'}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="ribbon-body">
          <span className="placeholder">{tab} commands arrive with milestones M1–M3.</span>
        </div>
      </header>

      <aside className="sidebar" aria-label="Slides">
        {deck.slides.map((slide, index) => (
          <button
            key={slide.id}
            className={index === currentIndex ? 'thumb active' : 'thumb'}
            onClick={() => setCurrentIndex(index)}
          >
            <span className="thumb-number">{index + 1}</span>
            <span
              className="thumb-page"
              style={{ aspectRatio: `${deck.slideSize.width} / ${deck.slideSize.height}` }}
            />
          </button>
        ))}
      </aside>

      <main className="canvas">{current && <SlideView deck={deck} slide={current} />}</main>

      <aside className="properties" aria-label="Properties">
        <h2>Slide</h2>
        <dl>
          <dt>Width</dt>
          <dd>{formatLength(deck.slideSize.width, deck)}</dd>
          <dt>Height</dt>
          <dd>{formatLength(deck.slideSize.height, deck)}</dd>
          <dt>Units</dt>
          <dd>{deck.units}</dd>
        </dl>
      </aside>

      <footer className="status">
        <span>
          Slide {currentIndex + 1} of {deck.slides.length}
        </span>
        <span>
          Electron {versions.electron} · Chromium {versions.chrome} · Node {versions.node}
        </span>
      </footer>
    </div>
  );
}
