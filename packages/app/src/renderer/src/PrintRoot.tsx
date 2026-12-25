/**
 * The page the hidden export window loads (`?print=1`): the job's slides (default: the visible
 * ones, decision 0012), one per printed page, at exact size, each flattened with what it inherits. It renders the same components as the canvas, so the PDF matches the screen.
 */
import { DEFAULT_THEME, DeckSchema, collectMath, equationLabels, equationTeX, objectMath, parseTheme, slideObjects, visibleSlides, walkObjects, type Bibliography, type Deck, type Slide, type Theme } from '@combodeck/core';
import { CitationContext, LatexContext, MathContext, PictureContext, RichContent, SlideContent, ThemeContext, deckCitationInfo, type Citations, type PictureSource } from '@combodeck/render';
import { bundleUrl } from './picture/pictures.ts';
import { useEffect, useState, type ReactElement } from 'react';
import { MathSvg } from './text/MathSvg.tsx';
import { prerender, setMacros } from './text/mathjax.ts';
import { ensureFullMath } from './latex/fullMath.tsx';

/** Render every equation of the deck first, so the slides show them on first paint. */
async function prepare(deck: Deck, slides: readonly Slide[]): Promise<void> {
  setMacros(deck.macros);
  const math: { latex: string; display: boolean; full?: boolean }[] = [];
  for (const slide of slides) {
    for (const o of walkObjects(slideObjects(deck, slide))) {
      objectMath(o, math);
    }
    // Notes pages show the notes' equations too (decision 0022).
    if (slide.notes) collectMath(slide.notes, math);
  }
  // What the slides draw: labels as numbers, references resolved (decision 0021).
  const labels = equationLabels(deck);
  for (const m of math) m.latex = equationTeX(m.latex, m.display, labels);
  // Full-LaTeX equations show MathJax until their render arrives: wait for both.
  await Promise.all([prerender(math), ...math.filter((m) => m.full && m.latex).map((m) => ensureFullMath(m.latex, m.display))]);
}

export function PrintRoot(): ReactElement | null {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [pages, setPages] = useState<Slide[]>([]);
  const [live, setLive] = useState<Record<string, string>>({});
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);
  const [citations, setCitations] = useState<Citations | null>(null);
  const [notes, setNotes] = useState(false);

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
      const c = job.citations ? (JSON.parse(job.citations) as { references: Bibliography; citeStyle: string }) : null;
      setCitations(deckCitationInfo(parsed, c?.references ?? {}, c?.citeStyle));
      setNotes(job.notes === true);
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
  const { width, height: slideHeight } = deck.slideSize;
  // Notes pages (decision 0022): the slide on top, its notes below, on a page twice as tall.
  const height = notes ? slideHeight * 2 : slideHeight;
  const notesSize = Math.max(9, slideHeight / 30);
  return (
    <ThemeContext value={theme}>
    <MathContext value={MathSvg}>
    <PictureContext value={(o): PictureSource => ({ url: o.src ? bundleUrl(o.src) : live[o.id] })}>
    <LatexContext value={(o): PictureSource => ({ url: live[o.id] })}>
    <CitationContext value={citations}>
      <style>{`
        @page { size: ${width}pt ${height}pt; margin: 0; }
        html, body, #root { margin: 0; padding: 0; background: #fff; height: auto; }
        .print-page { width: ${width}pt; height: ${height}pt; overflow: hidden; break-after: page; }
        .print-page:last-child { break-after: auto; }
        .print-notes { box-sizing: border-box; height: ${slideHeight}pt; padding: ${notesSize * 2}pt ${notesSize * 3}pt; border-top: 0.75pt solid #999; font-family: 'Source Sans 3', sans-serif; font-size: ${notesSize}pt; line-height: 1.35; color: #1f2328; overflow: hidden; }
        .print-notes p { margin: 0 0 0.3em; }
      `}</style>
      {pages.map((slide) => (
        <div className="print-page" key={slide.id}>
          <SlideContent slide={slide} size={deck.slideSize} deck={deck} />
          {notes && (
            <div className="print-notes cd-text auto" data-slide-id={slide.id}>
              {slide.notes && <RichContent doc={slide.notes} />}
            </div>
          )}
        </div>
      ))}
    </CitationContext>
    </LatexContext>
    </PictureContext>
    </MathContext>
    </ThemeContext>
  );
}
