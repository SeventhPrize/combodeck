/**
 * The page the hidden export window loads (`?print=1`): the job's slides (default: the visible
 * ones, decision 0012), one per printed page, at exact size, each flattened with what it inherits. It renders the same components as the canvas, so the PDF matches the screen.
 */
import { DEFAULT_THEME, DeckSchema, SheetSchema, collectMath, equationLabels, equationTeX, objectMath, parseTheme, resolveColor, sheetLayout, slideObjects, slideTheme, visibleSlides, walkObjects, type Bibliography, type Deck, type Sheet, type Slide, type Theme } from '@combodeck/core';
import { CitationContext, LatexContext, MathContext, PictureContext, RichContent, SlideContent, ThemeContext, deckCitationInfo, type Citations, type PictureSource } from '@combodeck/render';
import { bundleUrl } from './picture/pictures.ts';
import { captureFrame, pictureMediaKind } from './picture/media.ts';
import { useEffect, useState, type ReactElement } from 'react';
import { MathSvg } from './text/MathSvg.tsx';
import { prerender, setMacros } from './text/mathjax.ts';
import { ensureFullMath } from './latex/fullMath.tsx';
import { cutFiles, type CutRequest } from './text/cutFiles.ts';
import { fitSlideText } from './text/fitText.ts';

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

/**
 * Videos and GIFs print the frame they chose (decision 0026): each frame is taken here, keyed by
 * `frameKey`. A frame that cannot be taken leaves the file's URL (a GIF then prints its first frame).
 */
async function mediaFrames(deck: Deck, slides: readonly Slide[], live: Record<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const slide of slides) {
    for (const o of walkObjects(slideObjects(deck, slide))) {
      if (o.type !== 'image') continue;
      const kind = pictureMediaKind(o);
      const url = o.src ? bundleUrl(o.src) : live[o.id];
      if (!kind || !url || frameKey(url, o.media?.frame) in out) continue;
      try {
        out[frameKey(url, o.media?.frame)] = URL.createObjectURL(await captureFrame(url, kind, o.media?.frame ?? 0));
      } catch (e) {
        console.error(`frame of ${o.id}:`, e);
      }
    }
  }
  return out;
}

const frameKey = (url: string, frame: number | undefined) => `${url}|${frame ?? 0}`;

/** Fit the text of every printed slide (`.print-page`, or a sheet's `.print-cell`), in page order. */
function fitPages(deck: Deck, pages: readonly Slide[]): void {
  const cells = [...document.querySelectorAll<HTMLElement>('.print-cell')];
  const roots = cells.length ? cells : [...document.querySelectorAll<HTMLElement>('.print-page')];
  roots.forEach((root, i) => {
    const slide = pages[i];
    if (slide) fitSlideText(root, deck, slide);
  });
}

export function PrintRoot(): ReactElement | null {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [pages, setPages] = useState<Slide[]>([]);
  const [live, setLive] = useState<Record<string, string>>({});
  const [frames, setFrames] = useState<Record<string, string>>({});
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);
  const [citations, setCitations] = useState<Citations | null>(null);
  const [notes, setNotes] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [transparent, setTransparent] = useState(false);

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
      setFrames(await mediaFrames(parsed, wanted, job.live));
      const t = job.theme ? parseTheme(job.theme) : null;
      if (t?.ok) setTheme(t.theme);
      const c = job.citations ? (JSON.parse(job.citations) as { references: Bibliography; citeStyle: string }) : null;
      setCitations(deckCitationInfo(parsed, c?.references ?? {}, c?.citeStyle));
      setNotes(job.notes === true);
      setTransparent(job.transparent === true);
      setSheet(job.sheet ? SheetSchema.parse(JSON.parse(job.sheet)) : null);
      setDeck(parsed);
    });
  }, []);

  useEffect(() => {
    if (!deck) return;
    // Laser-cut export (decision 0028): main asks the page for the files once it is ready.
    window.__combodeckCut = (req: CutRequest) => cutFiles(deck, pages, theme, req, [...document.querySelectorAll('.print-page')]);
    // Wait for layout, fonts and pictures; fit the fitted text to its boxes (the stored scale is
    // stale on a slide the editor has not shown); then let main print.
    const pictures = [...document.images].map((img) => img.decode().catch(() => undefined));
    void Promise.all([document.fonts.ready, ...pictures]).then(() =>
      requestAnimationFrame(() => {
        fitPages(deck, pages);
        requestAnimationFrame(() => window.combodeck.print.ready());
      }),
    );
  }, [deck]);

  if (!deck) return null;
  if (sheet) return wrap(<SheetPages deck={deck} pages={pages} sheet={sheet} theme={theme} />);
  const { width, height: slideHeight } = deck.slideSize;
  // Notes pages (decision 0022): the slide on top, its notes below, on a page twice as tall.
  const height = notes ? slideHeight * 2 : slideHeight;
  const notesSize = Math.max(9, slideHeight / 30);
  return wrap(
    <>
      <style>{`
        @page { size: ${width}pt ${height}pt; margin: 0; }
        html, body, #root { margin: 0; padding: 0; background: ${transparent ? 'transparent' : '#fff'}; height: auto; }
        ${transparent ? '.print-page .cd-slide { background: transparent !important; }' : ''}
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
    </>,
  );

  function wrap(content: ReactElement): ReactElement {
    return (
    <ThemeContext value={theme}>
    <MathContext value={MathSvg}>
    <PictureContext
      value={(o): PictureSource => {
        const url = o.src ? bundleUrl(o.src) : live[o.id];
        return { url: (url && frames[frameKey(url, o.media?.frame)]) ?? url };
      }}
    >
    <LatexContext value={(o): PictureSource => ({ url: live[o.id] })}>
    <CitationContext value={citations}>{content}</CitationContext>
    </LatexContext>
    </PictureContext>
    </MathContext>
    </ThemeContext>
    );
  }
}

/**
 * Print sheets (decision 0024): the slides N-up on paper at their exact size. Each cell is the slide
 * plus its bleed, on the slide background; the slide draws past its own edges into the bleed.
 */
function SheetPages({ deck, pages, sheet, theme }: { deck: Deck; pages: readonly Slide[]; sheet: Sheet; theme: Theme }): ReactElement {
  const size = deck.slideSize;
  const layout = sheetLayout(size, sheet);
  const { paper, perPage, cells, marks } = layout;
  const b = sheet.bleed;
  const sheets: Slide[][] = [];
  for (let i = 0; i < pages.length; i += perPage) sheets.push(pages.slice(i, i + perPage));
  return (
    <>
      <style>{`
        @page { size: ${paper.width}pt ${paper.height}pt; margin: 0; }
        html, body, #root { margin: 0; padding: 0; background: #fff; height: auto; }
        .print-page { position: relative; width: ${paper.width}pt; height: ${paper.height}pt; overflow: hidden; break-after: page; }
        .print-page:last-child { break-after: auto; }
        .print-cell { position: absolute; width: ${size.width + 2 * b}pt; height: ${size.height + 2 * b}pt; overflow: hidden; }
        .print-marks { position: absolute; inset: 0; width: ${paper.width}pt; height: ${paper.height}pt; pointer-events: none; }
      `}</style>
      {sheets.map((group, n) => (
        <div className="print-page print-sheet" key={n}>
          {group.map((slide, i) => (
            <div className="print-cell" key={slide.id} style={{ left: `${cells[i]!.x - b}pt`, top: `${cells[i]!.y - b}pt`, background: resolveColor(slideTheme(theme, deck, slide), 'background') }}>
              <SlideContent slide={slide} size={size} deck={deck} style={{ position: 'absolute', left: `${b}pt`, top: `${b}pt`, overflow: b > 0 ? 'visible' : 'hidden' }} />
            </div>
          ))}
          {marks.length > 0 && (
            <svg className="print-marks" viewBox={`0 0 ${paper.width} ${paper.height}`}>
              {marks.map(([x1, y1, x2, y2], i) => (
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={sheet.markColor} strokeWidth={0.25} />
              ))}
            </svg>
          )}
        </div>
      ))}
    </>
  );
}
