/**
 * The page the hidden export window loads (`?print=1`): the job's slides (default: the visible
 * ones, decision 0012), one per printed page, at exact size, each flattened with what it inherits. It renders the same components as the canvas, so the PDF matches the screen.
 */
import { DEFAULT_THEME, DeckSchema, collectMath, parseTheme, slideObjects, textFields, visibleSlides, walkObjects, type Deck, type Slide, type Theme } from '@combodeck/core';
import { MathContext, PictureContext, SlideContent, ThemeContext, type PictureSource } from '@combodeck/render';
import { bundleUrl } from './picture/pictures.ts';
import { useEffect, useState, type ReactElement } from 'react';
import { MathSvg } from './text/MathSvg.tsx';
import { prerender, setMacros } from './text/mathjax.ts';

/** Render every equation of the deck first, so the slides show them on first paint. */
async function prepare(deck: Deck, slides: readonly Slide[]): Promise<void> {
  setMacros(deck.macros);
  const math: { latex: string; display: boolean }[] = [];
  for (const slide of slides) {
    for (const o of walkObjects(slideObjects(deck, slide))) {
      const fields = textFields(o);
      if (fields) collectMath(fields.content, math);
    }
  }
  await prerender(math);
}

export function PrintRoot(): ReactElement | null {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [pages, setPages] = useState<Slide[]>([]);
  const [live, setLive] = useState<Record<string, string>>({});
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

  useEffect(() => {
    void window.combodeck.print.deck().then(async (job) => {
      if (!job) return;
      const parsed = DeckSchema.parse(JSON.parse(job.deck));
      const wanted = job.slides
        ? job.slides.map((id) => parsed.slides.find((s) => s.id === id)).filter((s): s is Slide => s !== undefined)
        : visibleSlides(parsed);
      await prepare(parsed, wanted);
      setPages(wanted);
      setLive(job.live);
      const t = job.theme ? parseTheme(job.theme) : null;
      if (t?.ok) setTheme(t.theme);
      setDeck(parsed);
    });
  }, []);

  useEffect(() => {
    if (!deck) return;
    // Wait for layout, fonts and pictures, then let main print.
    const pictures = [...document.images].map((img) => img.decode().catch(() => undefined));
    void Promise.all([document.fonts.ready, ...pictures]).then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => window.combodeck.print.ready())),
    );
  }, [deck]);

  if (!deck) return null;
  const { width, height } = deck.slideSize;
  return (
    <ThemeContext value={theme}>
    <MathContext value={MathSvg}>
    <PictureContext value={(o): PictureSource => ({ url: o.src ? bundleUrl(o.src) : live[o.id] })}>
      <style>{`
        @page { size: ${width}pt ${height}pt; margin: 0; }
        html, body, #root { margin: 0; padding: 0; background: #fff; height: auto; }
        .print-page { width: ${width}pt; height: ${height}pt; overflow: hidden; break-after: page; }
        .print-page:last-child { break-after: auto; }
      `}</style>
      {pages.map((slide) => (
        <div className="print-page" key={slide.id}>
          <SlideContent slide={slide} size={deck.slideSize} deck={deck} />
        </div>
      ))}
    </PictureContext>
    </MathContext>
    </ThemeContext>
  );
}
