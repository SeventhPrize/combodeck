import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SlideObjectSchema, parseBib, type ReferencesObject, type Slide } from '@combodeck/core';
import { CitationContext, ReferencesView, deckCitationInfo } from './cite.tsx';
import { SlideContent } from './slide.tsx';

const bib = parseBib(`@article{knuth84, author={Donald E. Knuth}, title={Literate Programming}, journal={The Computer Journal}, year=1984}
@book{lamport94, author={Leslie Lamport}, title={{LaTeX}: A Document Preparation System}, publisher={Addison-Wesley}, year=1994}`);

const text = (id: string, keys: string[]) => SlideObjectSchema.parse({
  type: 'text', id, x: 0, y: 0, width: 200, height: 40,
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'See ' }, { type: 'cite', attrs: { keys } }] }] },
});
const s1 = { id: 's1', objects: [text('t1', ['lamport94', 'knuth84'])] } as unknown as Slide;
const s2 = { id: 's2', objects: [text('t2', ['knuth84'])] } as unknown as Slide;
const deck = { title: 'T', slides: [s1, s2] };
const size = { width: 720, height: 405 };

describe('citations', () => {
  it('renders labels and a per-slide footer in author-year style', () => {
    const html = renderToStaticMarkup(
      <CitationContext value={deckCitationInfo(deck, bib, undefined)}>
        <SlideContent slide={s1} size={size} deck={deck} />
      </CitationContext>,
    );
    expect(html).toContain('Lamport, 1994; Knuth, 1984');
    expect(html).toContain('cd-cite-footer');
    expect(html).toContain('Literate Programming');
  });

  it('numbers by first citation and drops the footer in numeric style', () => {
    const info = deckCitationInfo(deck, bib, 'numeric');
    const html = renderToStaticMarkup(
      <CitationContext value={info}>
        <SlideContent slide={s2} size={size} deck={deck} />
      </CitationContext>,
    );
    expect(html).toContain('[2]');
    expect(html).not.toContain('cd-cite-footer');
    const refs = renderToStaticMarkup(
      <CitationContext value={info}>
        <ReferencesView object={SlideObjectSchema.parse({ type: 'references', id: 'r', x: 0, y: 0, width: 400, height: 200 }) as ReferencesObject} />
      </CitationContext>,
    );
    expect(refs.indexOf('[1]')).toBeLessThan(refs.indexOf('[2]'));
    expect(refs).toContain('Lamport');
  });

  it('shows keys without a bibliography', () => {
    const html = renderToStaticMarkup(<SlideContent slide={s1} size={size} />);
    expect(html).toContain('[lamport94, knuth84]');
  });
});
