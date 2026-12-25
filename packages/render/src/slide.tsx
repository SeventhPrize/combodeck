import { blockNumbers, equationLabels, fillObject, inheritedObjects, valueLookup, slideSections, type Sections, slideNumbers, type Deck, type Slide, type SlideObject, type SlideSize, type SymbolDef } from '@combodeck/core';
import { Fragment, useMemo, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { RenderModeContext, SlideInfoContext, useSlideInfo, type RenderMode, type SlideInfo } from './context.tsx';
import { ObjectView } from './objects.tsx';
import { CitationFooter } from './cite.tsx';
import { resolveColor, themeCssVars, useTheme } from './theme.tsx';

export interface SlideContentProps {
  slide: Slide;
  size: SlideSize;
  /**
   * The deck the slide belongs to. When given, the objects the slide inherits from its parent chain
   * are drawn beneath its own (in a `.cd-inherited` layer) and fields show its number (decision 0012).
   */
  deck?: Pick<Deck, 'slides' | 'title' | 'symbols'> & { values?: Deck['values'] };
  /** `edit` shows placeholder prompts; default `output`. */
  mode?: RenderMode;
  /** Rendered on top of the objects, in slide coordinates (selection, handles). */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Draw some objects differently (the app swaps in an editor for the text box being edited). Own objects only. */
  renderObject?: (object: SlideObject) => ReactNode | undefined;
}

/** Slide numbers by slide id, computed once per deck. */
const numbersCache = new WeakMap<object, Map<string, { number: number; count: number }>>();
const blocksCache = new WeakMap<object, Map<string, string>>();
const sectionsCache = new WeakMap<object, Sections>();
const symbolsCache = new WeakMap<object, Map<string, SymbolDef>>();
const NO_SYMBOLS: ReadonlyMap<string, SymbolDef> = new Map();

/** The deck's symbols by id (decision 0023). */
function symbolMap(symbols: readonly SymbolDef[] | undefined): ReadonlyMap<string, SymbolDef> {
  if (!symbols) return NO_SYMBOLS;
  let map = symbolsCache.get(symbols);
  if (!map) {
    map = new Map(symbols.map((s) => [s.id, s]));
    symbolsCache.set(symbols, map);
  }
  return map;
}

/** What fields on `slide` show. */
export function slideInfo(deck: Pick<Deck, 'slides' | 'title' | 'symbols'>, slide: Slide): SlideInfo {
  let numbers = numbersCache.get(deck.slides);
  if (!numbers) {
    numbers = slideNumbers(deck);
    numbersCache.set(deck.slides, numbers);
  }
  let blocks = blocksCache.get(deck.slides);
  if (!blocks) {
    blocks = blockNumbers(deck);
    blocksCache.set(deck.slides, blocks);
  }
  let sections = sectionsCache.get(deck.slides);
  if (!sections) {
    sections = slideSections(deck);
    sectionsCache.set(deck.slides, sections);
  }
  const n = numbers.get(slide.id) ?? { number: 1, count: 1, step: 1 };
  const at = sections.of.get(slide.id);
  return {
    ...n,
    title: deck.title,
    blocks,
    equations: equationLabels(deck),
    sections: sections.titles,
    symbols: symbolMap(deck.symbols),
    ...(at !== undefined ? { sectionIndex: at, section: sections.titles[at]! } : {}),
  };
}

/**
 * One slide at 100%: a page in the theme's background colour of `size` points with its objects in z-order (inherited
 * ones first). Callers zoom it with a single CSS `transform: scale()` on a wrapper (decision 0001).
 */
export function SlideContent({ slide, size, deck, mode, children, className, style, renderObject }: SlideContentProps): ReactElement {
  const theme = useTheme();
  const outerInfo = useSlideInfo();
  const values = deck?.values;
  // Live values (decision 0025) are filled in for display; the editor gets the objects as written.
  const shown = useMemo(() => {
    const look = values ? valueLookup(values) : null;
    return (o: SlideObject): SlideObject | null => (look ? fillObject(o, look) : o);
  }, [values]);
  const inherited = useMemo(() => (deck ? inheritedObjects(deck, slide).map(shown).filter((o): o is SlideObject => o !== null) : []), [deck, slide, shown]);
  const info = deck ? slideInfo(deck, slide) : outerInfo;
  const page = (
    <div
      className={className ? `cd-slide ${className}` : 'cd-slide'}
      data-slide-id={slide.id}
      style={{
        position: 'relative',
        width: `${size.width}pt`,
        height: `${size.height}pt`,
        background: resolveColor(theme, 'background'),
        ...themeCssVars(theme),
        overflow: 'hidden',
        ...style,
      }}
    >
      {inherited.length > 0 && (
        <div className="cd-inherited" style={{ display: 'contents' }}>
          {inherited.filter((o) => !o.hidden).map((o) => (
            <ObjectView key={o.id} object={o} size={size} />
          ))}
        </div>
      )}
      {slide.objects.map((o) => {
        // Hidden objects are drawn nowhere (decision 0016).
        if (o.hidden) return null;
        const custom = renderObject?.(o);
        if (custom !== undefined) return <Fragment key={o.id}>{custom}</Fragment>;
        const filled = shown(o);
        return filled ? <ObjectView key={o.id} object={filled} size={size} /> : null;
      })}
      <CitationFooter deck={deck ?? { slides: [slide] }} slide={slide} />
      {children}
    </div>
  );
  const withInfo = info === outerInfo ? page : <SlideInfoContext value={info}>{page}</SlideInfoContext>;
  return mode ? <RenderModeContext value={mode}>{withInfo}</RenderModeContext> : withInfo;
}
