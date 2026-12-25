/**
 * Citations (decision 0014): inline labels, the automatic footer of the slides that cite, and the
 * references list. The host provides the bibliography and style through `CitationContext`; without
 * one, citations show their keys.
 */
import { citationScheme, citeLabel, deckCitations, referenceText, slideCitations, type Bibliography, type CitationScheme, type Deck, type ReferencesObject, type Slide } from '@combodeck/core';
import { createContext, useContext, type ReactElement } from 'react';
import { resolveColor, resolveFont, useTheme } from './theme.tsx';

export interface Citations {
  scheme: CitationScheme;
  /** Every key cited in the deck, first citation first. */
  cited: string[];
}

export const CitationContext = createContext<Citations | null>(null);

/** What `CitationContext` needs for a deck, its bibliography and a style name. */
export function deckCitationInfo(deck: Pick<Deck, 'slides'>, bib: Bibliography, style: string | undefined): Citations {
  return { scheme: citationScheme(deck, bib, style), cited: deckCitations(deck) };
}

export function CiteView({ keys }: { keys: string[] }): ReactElement {
  const c = useContext(CitationContext);
  const missing = c ? keys.some((k) => !c.scheme.bib[k]) : false;
  return (
    <span className={missing ? 'cd-cite missing' : 'cd-cite'} data-cite={keys.join(',')}>
      {c ? citeLabel(keys, c.scheme) : `[${keys.join(', ')}]`}
    </span>
  );
}

/** The short references of what a slide cites, along its bottom edge. */
export function CitationFooter({ deck, slide }: { deck: Pick<Deck, 'slides'>; slide: Slide }): ReactElement | null {
  const c = useContext(CitationContext);
  const theme = useTheme();
  if (!c || c.scheme.style !== 'author-year-footer') return null;
  const keys = slideCitations(deck, slide);
  if (!keys.length) return null;
  return (
    <div
      className="cd-cite-footer"
      style={{
        position: 'absolute',
        left: '24pt',
        right: '24pt',
        bottom: '6pt',
        fontFamily: resolveFont(theme, 'body'),
        fontSize: '8pt',
        lineHeight: 1.25,
        color: resolveColor(theme, 'text'),
        opacity: 0.7,
        pointerEvents: 'none',
      }}
    >
      {keys.map((k) => (
        <div key={k}>{referenceText(k, c.scheme)}</div>
      ))}
    </div>
  );
}

/** The references list: every key cited in the deck, numbered or by author. */
export function ReferencesView({ object: o }: { object: ReferencesObject }): ReactElement {
  const c = useContext(CitationContext);
  const theme = useTheme();
  const entries = c ? c.cited.map((k) => referenceText(k, c.scheme)) : [];
  if (c && c.scheme.style !== 'numeric') entries.sort((a, b) => a.localeCompare(b));
  return (
    <div
      className="cd-object cd-references"
      data-object-id={o.id}
      data-object-type="references"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${o.width}pt`,
        height: `${o.height}pt`,
        transform: `translate(${o.x}pt, ${o.y}pt)${o.rotation ? ` rotate(${o.rotation}deg)` : ''}`,
        transformOrigin: 'center center',
        overflow: 'hidden',
        fontFamily: resolveFont(theme, o.fontFamily),
        fontSize: `${o.fontSize}pt`,
        lineHeight: 1.3,
        color: resolveColor(theme, o.color),
        ...(o.opacity !== 1 ? { opacity: o.opacity } : {}),
      }}
    >
      {entries.length ? (
        entries.map((t, i) => (
          <p key={i} style={{ margin: '0 0 0.4em', paddingLeft: '1.5em', textIndent: '-1.5em' }}>
            {t}
          </p>
        ))
      ) : (
        <p style={{ margin: 0, opacity: 0.6 }}>References: nothing cited yet (type \cite{'{'}key{'}'} in a text box).</p>
      )}
    </div>
  );
}
