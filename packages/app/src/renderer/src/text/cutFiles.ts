/**
 * Laser-cut files (decision 0028) from the print page: each slide's text is converted to outlines
 * from the drawn text (decision 0027), then `core` writes the drawing as SVG or DXF. The app's
 * Export Cut File and the CLI's `export --cut` both come here, so they give the same files.
 */
import { createRegistry, cutDrawing, cutDxf, cutSvg, plainText, slideObjects, slideTheme, walkObjects, type CutOptions, type Deck, type Slide, type SlideObject, type TextBox, type Theme } from '@combodeck/core';
import { measureTextOutlines } from './outlines.ts';

export interface CutRequest extends CutOptions {
  format: 'svg' | 'dxf';
}

export interface CutFile {
  slide: string;
  text: string;
  /** What could not be cut, in words ("the picture \"p\""). */
  skipped: string[];
}

const KIND: Partial<Record<SlideObject['type'], string>> = {
  text: 'the text box',
  image: 'the picture',
  table: 'the table',
  latex: 'the LaTeX box',
  references: 'the references',
  code: 'the code box',
  symbol: 'the symbol instance',
};

/** Cut files for `pages` of `deck`, drawn on the print page as `pageEls` (one `.print-page` each). */
export async function cutFiles(deck: Deck, pages: readonly Slide[], theme: Theme, req: CutRequest, pageEls: readonly Element[]): Promise<CutFile[]> {
  const registry = createRegistry();
  const out: CutFile[] = [];
  for (const [i, slide] of pages.entries()) {
    const pageEl = pageEls[i];
    if (!pageEl) continue;
    const slideEl = pageEl.querySelector('.cd-slide') ?? pageEl;
    // The slide on its own, with what it inherits, so its text can be replaced.
    const { parent: _parent, hide: _hide, ...own } = slide;
    let flat: Deck = { ...deck, slides: [{ ...own, objects: slideObjects(deck, slide) }] };
    const texts = [...walkObjects(flat.slides[0]!.objects)].filter((o): o is TextBox => o.type === 'text' && !o.hidden && plainText(o.content).trim() !== '');
    let letters = 0;
    for (const o of texts) {
      const el = pageEl.querySelector(`.cd-textbox[data-object-id="${CSS.escape(o.id)}"]`);
      if (!(el instanceof HTMLElement)) continue;
      const { outlines, skipped } = await measureTextOutlines(o, el, slideEl, deck.slideSize.width);
      letters += skipped;
      if (outlines.length) flat = registry.run(flat, 'text.toOutlines', { slide: slide.id, id: o.id, outlines }).deck;
    }
    const drawing = cutDrawing(flat, flat.slides[0]!, slideTheme(theme, deck, slide));
    const skipped = drawing.skipped.map((s) => `${KIND[s.type] ?? `the ${s.type}`} "${s.id}"`);
    if (letters) skipped.push(`${letters} ${letters === 1 ? 'letter' : 'letters'} in a font that is not one of ComboDeck's`);
    out.push({ slide: slide.id, text: req.format === 'dxf' ? cutDxf(drawing) : cutSvg(drawing, req, deck.title), skipped });
  }
  return out;
}
