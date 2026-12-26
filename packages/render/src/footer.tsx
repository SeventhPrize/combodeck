/**
 * The deck's header and footer (decision 0035): drawn over every slide, in the theme's body font,
 * at fixed places — the header at the top right, the footer text at the bottom left, the section
 * name in the middle and the slide number at the bottom right. Not part of any slide's objects, so
 * nothing on a slide can move it by accident; a slide can leave it out (`footer: false`).
 */
import type { Deck, Footer, Slide } from '@combodeck/core';
import type { CSSProperties, ReactElement } from 'react';
import type { SlideInfo } from './context.tsx';
import { fieldText } from './text.tsx';
import { resolveColor, resolveFont, useTheme } from './theme.tsx';

/** Footer text with its fields filled in. */
export function footerText(text: string, info: SlideInfo | null): string {
  return text.replace(/\{(slideNumber|slideCount|title|section)\}/g, (_, kind: string) => fieldText(kind, info));
}

/** Whether `slide` shows the deck's footer. */
export function showsFooter(deck: Pick<Deck, 'slides'> & { footer?: Footer | undefined }, slide: Slide): boolean {
  const f = deck.footer;
  if (!f || slide.footer === false) return false;
  if (f.skipFirst && deck.slides.find((s) => !s.hidden)?.id === slide.id) return false;
  return Boolean(f.header || f.text || f.section || f.number);
}

/** The font size of the header and footer, in points, and their distance from the slide's edges. */
const SIZE = 11;
const INSET = 24;
const BOTTOM = 12;

export function SlideFooter({ footer, info }: { footer: Footer; info: SlideInfo | null }): ReactElement {
  const theme = useTheme();
  const base: CSSProperties = {
    position: 'absolute',
    fontFamily: resolveFont(theme, 'body'),
    fontSize: `${SIZE}pt`,
    lineHeight: 1.2,
    color: resolveColor(theme, 'text'),
    opacity: 0.6,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  };
  const number = info ? (footer.number === 'numberOfCount' ? `${info.number} / ${info.count}` : String(info.number)) : '#';
  return (
    <div className="cd-footer" aria-hidden>
      {footer.header && <div style={{ ...base, top: `${BOTTOM}pt`, right: `${INSET}pt` }}>{footerText(footer.header, info)}</div>}
      {footer.text && <div style={{ ...base, bottom: `${BOTTOM}pt`, left: `${INSET}pt`, maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{footerText(footer.text, info)}</div>}
      {footer.section && info?.section && <div style={{ ...base, bottom: `${BOTTOM}pt`, left: '30%', right: '30%', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis' }}>{info.section}</div>}
      {footer.number && <div style={{ ...base, bottom: `${BOTTOM}pt`, right: `${INSET}pt` }}>{number}</div>}
    </div>
  );
}

/** How far the citation footer moves up to clear the deck's footer, in points. */
export const FOOTER_CLEARANCE = BOTTOM + SIZE * 1.2 + 4;
