/**
 * The page the hidden export window loads (`?print=1`): every slide, one per printed page, at
 * exact size. It renders the same components as the canvas, so the PDF matches the screen.
 */
import { DeckSchema, collectMath, walkObjects, type Deck } from '@combodeck/core';
import { MathContext, SlideContent } from '@combodeck/render';
import { useEffect, useState, type ReactElement } from 'react';
import { MathSvg } from './text/MathSvg.tsx';
import { prerender, setMacros } from './text/mathjax.ts';

/** Render every equation of the deck first, so the slides show them on first paint. */
async function prepare(deck: Deck): Promise<void> {
  setMacros(deck.macros);
  const math: { latex: string; display: boolean }[] = [];
  for (const slide of deck.slides) {
    for (const o of walkObjects(slide.objects)) if (o.type === 'text') collectMath(o.content, math);
  }
  await prerender(math);
}

export function PrintRoot(): ReactElement | null {
  const [deck, setDeck] = useState<Deck | null>(null);

  useEffect(() => {
    void window.combodeck.print.deck().then(async (json) => {
      if (!json) return;
      const parsed = DeckSchema.parse(JSON.parse(json));
      await prepare(parsed);
      setDeck(parsed);
    });
  }, []);

  useEffect(() => {
    if (!deck) return;
    // Wait for layout and fonts, then let main print.
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => window.combodeck.print.ready())),
    );
  }, [deck]);

  if (!deck) return null;
  const { width, height } = deck.slideSize;
  return (
    <MathContext value={MathSvg}>
      <style>{`
        @page { size: ${width}pt ${height}pt; margin: 0; }
        html, body, #root { margin: 0; padding: 0; background: #fff; height: auto; }
        .print-page { width: ${width}pt; height: ${height}pt; overflow: hidden; break-after: page; }
        .print-page:last-child { break-after: auto; }
      `}</style>
      {deck.slides.map((slide) => (
        <div className="print-page" key={slide.id}>
          <SlideContent slide={slide} size={deck.slideSize} />
        </div>
      ))}
    </MathContext>
  );
}
