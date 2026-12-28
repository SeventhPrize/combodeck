/**
 * Citations (decision 0014): inline labels, the automatic footer of the slides that cite, and the
 * references list. The host provides the bibliography and style through `CitationContext`; without
 * one, citations show their keys.
 */
import { bibEntry, citationScheme, citeLabel, deckCitations, footerCitations, referencesHtml, slideCitations, type Bibliography, type CitationScheme, type CiteNotes, type Deck, type ReferencesObject, type Slide } from '@combodeck/core';
import { createContext, useContext, type ReactElement } from 'react';
import { resolveColor, resolveFont, useTheme } from './theme.tsx';

export interface Citations {
  scheme: CitationScheme;
  /** Every key cited in the deck, first citation first. */
  cited: string[];
}

export const CitationContext = createContext<Citations | null>(null);

/**
 * What `CitationContext` needs for a deck, its bibliography and the project's style name. The
 * deck's own `citeStyle` (M24) wins over the project's.
 */
export function deckCitationInfo(deck: Pick<Deck, 'slides'> & Partial<Pick<Deck, 'citeStyle'>>, bib: Bibliography, style: string | undefined): Citations {
  const cited = deckCitations(deck);
  const name = deck.citeStyle ?? style;
  const key = cited.join('\u0000');
  // Most edits cite nothing new: the same object comes back, so the style is not rebuilt and the
  // context's readers do not render again (M27).
  if (lastInfo && lastInfo.bib === bib && lastInfo.style === name && lastInfo.key === key) return lastInfo.info;
  const info = { scheme: citationScheme(deck, bib, name), cited };
  lastInfo = { bib, style: name, key, info };
  return info;
}

let lastInfo: { bib: Bibliography; style: string | undefined; key: string; info: Citations } | null = null;

export function CiteView({ keys, notes = {} }: { keys: string[]; notes?: CiteNotes }): ReactElement {
  const c = useContext(CitationContext);
  const missing = c ? keys.some((k) => !bibEntry(c.scheme.bib, k)) : false;
  return (
    <span className={missing ? 'cd-cite missing' : 'cd-cite'} data-cite={keys.join(',')}>
      {c ? citeLabel(keys, c.scheme, notes) : `[${keys.join(', ')}${notes.locator ? `, ${notes.locator}` : ''}]`}
    </span>
  );
}

/** The short references of what a slide cites, along its bottom edge. */
export function CitationFooter({ deck, slide, lift = 0 }: { deck: Pick<Deck, 'slides'>; slide: Slide; /** Points to rise by, clearing the deck's footer. */ lift?: number }): ReactElement | null {
  const c = useContext(CitationContext);
  const theme = useTheme();
  if (!c || !footerCitations(c.scheme)) return null;
  const keys = slideCitations(deck, slide);
  if (!keys.length) return null;
  return (
    <div
      className="cd-cite-footer"
      style={{
        position: 'absolute',
        left: '24pt',
        right: '24pt',
        bottom: `${6 + lift}pt`,
        fontFamily: resolveFont(theme, 'body'),
        fontSize: '8pt',
        lineHeight: 1.25,
        color: resolveColor(theme, 'text'),
        opacity: 0.7,
        pointerEvents: 'none',
      }}
    >
      {referencesHtml(c.scheme, c.cited, keys).map((r) => (
        <div key={r.key} dangerouslySetInnerHTML={{ __html: r.html }} />
      ))}
    </div>
  );
}

/** The references list: every key cited in the deck, numbered or by author. */
export function ReferencesView({ object: o }: { object: ReferencesObject }): ReactElement {
  const c = useContext(CitationContext);
  const theme = useTheme();
  // HTML from the style (italics kept); citeproc and `referencesHtml` escape the entries' text.
  const entries = c ? referencesHtml(c.scheme, c.cited) : [];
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
        entries.map((r) => <p key={r.key} style={{ margin: '0 0 0.4em', paddingLeft: '1.5em', textIndent: '-1.5em' }} dangerouslySetInnerHTML={{ __html: r.html }} />)
      ) : (
        <p style={{ margin: 0, opacity: 0.6 }}>References: nothing cited yet (type \cite{'{'}key{'}'} in a text box).</p>
      )}
    </div>
  );
}
