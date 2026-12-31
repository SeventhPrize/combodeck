import { describe, expect, it } from 'vitest';
import { authorNames, citationScheme, citeLabel, deckCitations, parseBib, referenceText, slideCitations, texToText } from './bib.ts';
import { docFromPlainText, plainText } from './richtext.ts';
import { createRegistry } from './builtins.ts';
import { createDeck } from './schema.ts';

const BIB = String.raw`
@string{neurips = "Advances in Neural Information Processing Systems"}
% a comment line
@article{smith2020,
  author = {Smith, John and Lee, Ana and Wu, Bo},
  title = {{Deep} Learning for {G}{\"o}del Numbers},
  journal = {Journal of {ML}},
  year = 2020,
  pages = {1--10},
}
@inproceedings{lee19,
  author = "Ana Lee and Jos{\'e} van der Berg",
  title = "A Note",
  booktitle = neurips # " 32",
  year = {2019}
}
@comment{ignored @article{x, title={no}} }
@misc{solo, author = {Ada Lovelace}, title = {Notes}, year = {1843}}
`;

describe('bibliography', () => {
  it('parses entries, strings, concatenation and TeX accents', () => {
    const bib = parseBib(BIB);
    expect(Object.keys(bib)).toEqual(['smith2020', 'lee19', 'solo']);
    expect(bib['smith2020']).toMatchObject({ type: 'article', fields: { title: 'Deep Learning for Gödel Numbers', journal: 'Journal of ML', year: '2020', pages: '1\u201310' } });
    expect(bib['lee19']!.fields['booktitle']).toBe('Advances in Neural Information Processing Systems 32');
    expect(authorNames(bib['lee19']!)).toEqual(['Lee', 'van der Berg']);
    expect(texToText('Erd{\\H o}s~and \\c{C}ela---\\ss')).toBe('Erdős\u00a0and Çela\u2014ß');
    expect(texToText('The {\\TeX}book and \\LaTeX{} itself')).toBe('The TeXbook and LaTeX itself');
  });

  it('formats citations in both styles', () => {
    const deck = createDeck();
    const bib = parseBib(BIB);
    const ay = { ...citationScheme(deck, bib, undefined) };
    expect(citeLabel(['smith2020', 'lee19'], ay)).toBe('(Smith et al., 2020; Lee & van der Berg, 2019)');
    expect(citeLabel(['nope'], ay)).toBe('(nope?)');
    expect(referenceText('solo', ay)).toBe('Lovelace (1843). Notes.');
    expect(referenceText('smith2020', ay)).toBe('Smith et al. (2020). Deep Learning for Gödel Numbers. Journal of ML.');
  });

  it('turns \\cite{…} in text into citation nodes and numbers them by first citation', () => {
    const doc = docFromPlainText('As shown \\cite{lee19, smith2020} and \\citep{solo}.');
    expect(doc.content![0]!.content!.map((n) => n.type)).toEqual(['text', 'cite', 'text', 'cite', 'text']);
    expect(plainText(doc)).toBe('As shown \\cite{lee19,smith2020} and \\cite{solo}.');
    const reg = createRegistry();
    let deck = createDeck();
    const first = deck.slides[0]!.id;
    deck = reg.run(deck, 'object.add', { slide: first, object: { type: 'text', x: 0, y: 0, width: 100, height: 20, content: 'see \\cite{solo}' } }).deck;
    deck = reg.run(deck, 'slide.add', { id: 's2' }).deck;
    deck = reg.run(deck, 'object.add', { slide: 's2', object: { type: 'text', x: 0, y: 0, width: 100, height: 20, content: 'and \\cite{smith2020,solo}' } }).deck;
    expect(slideCitations(deck, deck.slides[1]!)).toEqual(['smith2020', 'solo']);
    expect(deckCitations(deck)).toEqual(['solo', 'smith2020']);
    const num = citationScheme(deck, parseBib(BIB), 'numeric');
    expect(citeLabel(['smith2020', 'solo'], num)).toBe('[2, 1]');
    expect(referenceText('smith2020', num)).toBe('[2] Smith, Lee, Wu. Deep Learning for Gödel Numbers. Journal of ML, 2020.');
  });
});
