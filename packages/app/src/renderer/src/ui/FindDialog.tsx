/**
 * Find and Replace (decision 0034): a panel at the top right that leaves the slide in view. Next
 * and Previous go to each match's slide and select the object that holds it; Replace changes the
 * current match, Replace All every match in the chosen slides. Escape closes it.
 */
import { findMatches, slideSections, walkObjects, type Deck, type FindMatch } from '@combodeck/core';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { dispatch, notify, select, setCurrentSlide, useEditor } from '../editor/store.ts';

type Scope = 'slide' | 'section' | 'all';

export function FindDialog(): ReactElement | null {
  const open = useEditor((s) => s.findDialog);
  if (!open) return null;
  return <FindPanel replace={open.replace} />;
}

const close = () => useEditor.setState({ findDialog: null });

/** The slides a scope covers, from the current slide. */
function scopeSlides(deck: Deck, current: string | null, scope: Scope): string[] | undefined {
  if (scope === 'all') return undefined;
  if (!current) return [];
  if (scope === 'slide') return [current];
  const sections = slideSections(deck);
  const section = sections.of.get(current);
  return section === undefined ? deck.slides.filter((s) => sections.of.get(s.id) === undefined).map((s) => s.id) : deck.slides.filter((s) => sections.of.get(s.id) === section).map((s) => s.id);
}

/** The top-level object on `slide` that holds object `id`, so selecting it shows the match. */
function topLevel(deck: Deck, slide: string, id: string): string {
  const objects = deck.slides.find((s) => s.id === slide)?.objects ?? [];
  return objects.find((o) => o.id === id || (o.type === 'group' && [...walkObjects(o.children)].some((c) => c.id === id)))?.id ?? id;
}

function FindPanel({ replace }: { replace: boolean }): ReactElement {
  const deck = useEditor((s) => s.deck);
  const current = useEditor((s) => s.currentSlideId);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [notes, setNotes] = useState(true);
  const [scope, setScope] = useState<Scope>('all');
  const [index, setIndex] = useState(-1);
  // The scope is fixed when a search starts, so moving between slides does not change it.
  const [anchor, setAnchor] = useState(current);
  const input = useRef<HTMLInputElement>(null);
  const slides = scopeSlides(deck, anchor, scope);
  const options = { query, matchCase, wholeWord, notes, slides };
  const matches = useMemo(() => findMatches(deck, options), [deck, query, matchCase, wholeWord, notes, scope, anchor]);
  useEffect(() => input.current?.select(), [replace]);
  useEffect(() => setIndex(-1), [query, matchCase, wholeWord, notes, scope]);

  const show = (m: FindMatch) => {
    setCurrentSlide(m.slide);
    if (m.object) select([topLevel(useEditor.getState().deck, m.slide, m.object)]);
    else useEditor.setState({ showNotes: true, selection: [] });
  };
  const go = (d: 1 | -1) => {
    if (!matches.length) return;
    const i = index < 0 ? (d === 1 ? 0 : matches.length - 1) : (index + d + matches.length) % matches.length;
    setIndex(i);
    show(matches[i]!);
  };
  const replaceOne = () => {
    const m = matches[index];
    if (!m) return go(1);
    dispatch('text.replace', { ...options, replacement, target: { slide: m.slide, object: m.object, occurrence: m.occurrence } }, { label: 'Replace' });
    // The next match now has this one's place in the list.
    const after = findMatches(useEditor.getState().deck, options);
    if (!after.length) return setIndex(-1);
    const i = Math.min(index, after.length - 1);
    setIndex(i);
    show(after[i]!);
  };
  const replaceAll = () => {
    if (!query) return;
    const r = dispatch<{ replaced: number }>('text.replace', { ...options, replacement }, { label: 'Replace All' });
    setIndex(-1);
    notify(r?.replaced ? `Replaced ${r.replaced} ${r.replaced === 1 ? 'match' : 'matches'}.` : 'Nothing was replaced.');
  };

  const status = !query ? '' : matches.length === 0 ? 'No matches.' : index >= 0 ? `Match ${index + 1} of ${matches.length}` : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
  return (
    <div
      className="find-panel"
      role="dialog"
      aria-label={replace ? 'Find and Replace' : 'Find'}
      onKeyDown={(e) => {
        // Keys typed here stay here, away from the slide's shortcuts.
        e.stopPropagation();
        if (e.key === 'Escape') close();
        // Ctrl+F and Ctrl+H still switch between Find and Find and Replace from inside.
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (key === 'f' || key === 'h')) {
          e.preventDefault();
          useEditor.setState({ findDialog: { replace: key === 'h' } });
          input.current?.select();
        }
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text') {
          e.preventDefault();
          go(e.shiftKey ? -1 : 1);
        }
      }}
    >
      <div className="find-row">
        <input ref={input} type="text" aria-label="Find" placeholder="Find" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" title="Previous match (Shift+Enter)" aria-label="Previous match" disabled={!matches.length} onClick={() => go(-1)}>
          ↑
        </button>
        <button type="button" title="Next match (Enter)" aria-label="Next match" disabled={!matches.length} onClick={() => go(1)}>
          ↓
        </button>
        <button type="button" className="find-close" title="Close (Escape)" aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      {replace ? (
        <div className="find-row">
          <input type="text" aria-label="Replace with" placeholder="Replace with" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
          <button type="button" disabled={!matches.length} onClick={replaceOne}>
            Replace
          </button>
          <button type="button" disabled={!matches.length} onClick={replaceAll}>
            Replace All
          </button>
        </div>
      ) : (
        <button type="button" className="find-more" onClick={() => useEditor.setState({ findDialog: { replace: true } })}>
          Replace
        </button>
      )}
      <div className="find-options">
        <label className="field">
          <span>Look in</span>
          <select
            aria-label="Look in"
            value={scope}
            onChange={(e) => {
              setScope(e.target.value as Scope);
              setAnchor(useEditor.getState().currentSlideId);
            }}
          >
            <option value="all">Every slide</option>
            <option value="section">This section</option>
            <option value="slide">This slide</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case
        </label>
        <label className="check">
          <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole words only
        </label>
        <label className="check">
          <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Search speaker notes
        </label>
      </div>
      {status && (
        <div className="find-status muted" aria-live="polite">
          {status}
          {index >= 0 && matches[index] && <span className="find-context"> · {matches[index]!.context}</span>}
        </div>
      )}
    </div>
  );
}
