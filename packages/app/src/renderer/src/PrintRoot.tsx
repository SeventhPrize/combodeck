/**
 * The page the hidden export window loads (`?print=1`): every slide, one per printed page, at
 * exact size. It renders the same components as the canvas, so the PDF matches the screen.
 */
import { DeckSchema, type Deck } from '@combodeck/core';
import { SlideContent } from '@combodeck/render';
import { useEffect, useState, type ReactElement } from 'react';

export function PrintRoot(): ReactElement | null {
  const [deck, setDeck] = useState<Deck | null>(null);

  useEffect(() => {
    void window.combodeck.print.deck().then((json) => {
      if (json) setDeck(DeckSchema.parse(JSON.parse(json)));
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
    <>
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
    </>
  );
}
