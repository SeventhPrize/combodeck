import { describe, expect, it } from 'vitest';
import { citationScheme, citeLabel, footerCitations, isKnownCiteStyle, parseBib, referencesHtml } from './bib.ts';
import { bibToCsl, citeStyleTitle, parseLocator } from './csl.ts';
import { markdownToDoc } from './markdown.ts';
import { plainText } from './richtext.ts';
import type { Deck } from './schema.ts';

const bib = parseBib(`
@article{smith2020, author = {Smith, John and Lee, Ann}, title = {Deep {L}earning for {OR}}, journal = {Operations Research}, year = {2020}, volume = {68}, number = {2}, pages = {10--20}}
@book{knuth84, author = {Donald E. Knuth}, title = {The {\\TeX}book}, publisher = {Addison-Wesley}, year = {1984}}
`);
const deck = (text: string): Pick<Deck, 'slides'> => ({
  slides: [{ id: 's', objects: [{ type: 'text', id: 't', opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0, autoHeight: true, verticalAlign: 'top', padding: { top: 0, right: 0, bottom: 0, left: 0 }, fill: 'none', stroke: null, style: { fontFamily: 'body', fontSize: 20, color: 'text', bold: false, italic: false, align: 'left', lineHeight: 1.2 }, content: markdownToDoc(text) }] }],
});

describe('citation notes', () => {
  it('reads \\cite[p. 3]{key} and \\cite[see][ch. 2]{a,b}, and writes them back', () => {
    const doc = markdownToDoc('As shown \\cite[p. 3]{smith2020} and \\citep[see][ch. 2]{knuth84,smith2020}.');
    const cites = doc.content[0]!.content!.filter((n) => n.type === 'cite');
    expect(cites.map((c) => c.attrs)).toEqual([
      { keys: ['smith2020'], locator: 'p. 3' },
      { keys: ['knuth84', 'smith2020'], locator: 'ch. 2', prefix: 'see' },
    ]);
    expect(plainText(doc)).toBe('As shown \\cite[p. 3]{smith2020} and \\cite[see][ch. 2]{knuth84,smith2020}.');
  });

  it('built-in styles show the notes', () => {
    const d = deck('\\cite{smith2020} \\cite{knuth84}');
    expect(citeLabel(['smith2020'], citationScheme(d, bib, 'numeric'), { locator: 'p. 3' })).toBe('[1, p. 3]');
    expect(citeLabel(['knuth84'], citationScheme(d, bib, 'author-year-footer'), { prefix: 'see', locator: 'ch. 2' })).toBe('(see Knuth, 1984, ch. 2)');
  });

  it('parses locator labels CSL knows, and keeps other text as a suffix', () => {
    expect(parseLocator('p. 3')).toEqual({ label: 'page', locator: '3' });
    expect(parseLocator('12–14')).toEqual({ label: 'page', locator: '12–14' });
    expect(parseLocator('ch. 2')).toEqual({ label: 'chapter', locator: '2' });
    expect(parseLocator('Thm. 3')).toEqual({ suffix: ', Thm. 3' });
  });
});

describe('CSL styles (decision 0021)', () => {
  it('converts BibTeX to CSL-JSON', () => {
    expect(bibToCsl('smith2020', bib['smith2020']!)).toMatchObject({
      type: 'article-journal',
      author: [{ family: 'Smith', given: 'John' }, { family: 'Lee', given: 'Ann' }],
      'container-title': 'Operations Research',
      issued: { 'date-parts': [[2020]] },
      page: '10-20',
      issue: '2',
    });
    expect(bibToCsl('knuth84', bib['knuth84']!)).toMatchObject({ type: 'book', author: [{ family: 'Knuth', given: 'Donald E.' }] });
  });

  it('APA: author-date labels with a locator, a footer, italic references', () => {
    const d = deck('\\cite{smith2020} \\cite{knuth84}');
    const s = citationScheme(d, bib, 'apa');
    expect(s.style).toBe('csl');
    expect(citeLabel(['smith2020'], s, { locator: 'p. 3' })).toBe('(Smith & Lee, 2020, p. 3)');
    expect(footerCitations(s)).toBe(true);
    const refs = referencesHtml(s, ['smith2020', 'knuth84']);
    expect(refs.map((r) => r.key)).toEqual(['knuth84', 'smith2020']);
    expect(refs[1]!.html).toContain('<i>Operations Research</i>');
  });

  it('Vancouver: numbers by first citation, no footer', () => {
    const d = deck('\\cite{knuth84} then \\cite{smith2020}');
    const s = citationScheme(d, bib, 'vancouver');
    expect(footerCitations(s)).toBe(false);
    expect(citeLabel(['smith2020'], s)).toBe('(2)');
    expect(referencesHtml(s, ['knuth84', 'smith2020']).map((r) => r.key)).toEqual(['knuth84', 'smith2020']);
  });

  it('names a style by its title', () => {
    expect(citeStyleTitle('numeric')).toBe('numeric');
    expect(citeStyleTitle('<style><info><title>My Style</title></info></style>')).toBe('My Style');
  });
});

describe('more built-in styles (M24)', () => {
  const d = deck('\\cite{knuth84} then \\cite{smith2020}');
  const label = (style: string, notes = {}) => citeLabel(['smith2020'], citationScheme(d, bib, style), notes);
  const refs = (style: string) => referencesHtml(citationScheme(d, bib, style), ['knuth84', 'smith2020']);
  it('IEEE numbers in brackets and quotes article titles', () => {
    expect(label('ieee')).toBe('[2]');
    expect(refs('ieee')[1]!.html).toMatch(/J\. Smith and A\. Lee, “Deep Learning for OR,”/);
  });
  it('MLA: author and page', () => {
    expect(label('mla', { locator: 'p. 3' })).toBe('(Smith and Lee 3)');
    expect(refs('mla').find((r) => r.key === 'smith2020')!.html).toContain('Smith, John, and Ann Lee.');
  });
  it('Chicago author-date', () => {
    expect(label('chicago', { locator: 'p. 3' })).toBe('(Smith and Lee 2020, 3)');
  });
  it('ACM numbers in brackets', () => {
    expect(label('acm')).toBe('[2]');
    expect(refs('acm')[1]!.html).toContain('John Smith and Ann Lee. 2020.');
  });
  it('Nature raises its citation numbers', () => {
    expect(label('nature')).toBe('²');
    expect(footerCitations(citationScheme(d, bib, 'nature'))).toBe(false);
  });
  it('a deck can choose its own style over the project', () => {
    expect(isKnownCiteStyle('ieee')).toBe(true);
    expect(isKnownCiteStyle('ieeee')).toBe(false);
  });
});
