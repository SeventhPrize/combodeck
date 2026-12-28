/**
 * The Review tab's dialogs (decision 0050): turning on AI features, Compare and History.
 */
import { slideBeforeChange, type ChangeSet, type ChangeSlide, type Deck, type Slide } from '@combodeck/core';
import { SlideContent } from '@combodeck/render';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { FileVersion, HistoryEntry } from '../../../preload/index.ts';
import { AUTO_SUBMIT_WARNING, confirmAutoSubmit, historyActive, turnOn, useAi } from '../editor/ai.ts';
import { useReview } from '../editor/review.ts';
import { dispatch, notify, useEditor } from '../editor/store.ts';
import { useEscape } from './useEscape.ts';

export function ReviewDialogs(): ReactElement {
  const consent = useAi((s) => s.consent);
  const autoSubmitAsk = useAi((s) => s.autoSubmitAsk);
  const compare = useReview((s) => s.compare);
  const history = useReview((s) => s.historyDialog);
  return (
    <>
      {consent && <ConsentDialog />}
      {autoSubmitAsk && <AutoSubmitDialog />}
      {compare && <CompareDialog change={compare} />}
      {history && !compare && <HistoryDialog />}
    </>
  );
}

// --- Turn on AI features (§4) ----------------------------------------------------------------

function ConsentDialog(): ReactElement {
  const close = () => useAi.setState({ consent: false });
  useEscape(close);
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog ai-consent" role="dialog" aria-label="Turn on AI features for this deck?" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Turn on AI features for this deck?</h2>
        <p>
          AI features and connections are off for this slide deck. If you turn them on, AI assistants can read and edit the deck and the files in its folder, and their providers may receive that content. You can turn AI features off again in the Review tab. Use caution.
        </p>
        <p>
          Turning AI features off does not stop an AI assistant that already has access to your files: it can still read and edit this deck's files directly.
        </p>
        <p className="muted">
          <em>ComboDeck accepts no responsibility for any loss or damage caused by AI features or AI assistants. See the user guide.</em>
        </p>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="button" className="primary" autoFocus onClick={turnOn}>
            Turn On
          </button>
        </div>
      </div>
    </div>
  );
}

/** Auto-submit Prompts, the first time: the same form as the Turn On dialog. */
function AutoSubmitDialog(): ReactElement {
  const close = () => useAi.setState({ autoSubmitAsk: false });
  useEscape(close);
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog ai-consent" role="dialog" aria-label="Turn on Auto-submit Prompts?" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Turn on Auto-submit Prompts?</h2>
        <p>{AUTO_SUBMIT_WARNING}</p>
        <div className="dialog-buttons">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="button" className="primary" autoFocus onClick={confirmAutoSubmit}>
            Turn On
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Compare (§3) ------------------------------------------------------------------------------

const PX_PER_PT = 96 / 72;
/** The width of each picture in Compare: half the window, less the dialog's margins, at most 900 px. */
function useThumbWidth(): number {
  const pick = () => Math.max(240, Math.min(900, Math.floor((window.innerWidth * 0.96 - 130) / 2)));
  const [w, setW] = useState(pick);
  useEffect(() => {
    const on = () => setW(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function Thumb({ slide, deck }: { slide: Slide | null; deck: Deck }): ReactElement {
  const THUMB = useThumbWidth();
  const size = deck.slideSize;
  const scale = THUMB / (size.width * PX_PER_PT);
  const h = size.height * PX_PER_PT * scale;
  if (!slide) return <div className="compare-none" style={{ width: THUMB, height: h }}>No slide</div>;
  return (
    <div className="thumb-page compare-thumb" style={{ width: THUMB, height: h }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <SlideContent slide={slide} size={size} deck={deck} />
      </div>
    </div>
  );
}

function CompareDialog({ change }: { change: ChangeSet }): ReactElement {
  const deck = useEditor((s) => s.deck);
  const close = () => useReview.setState({ compare: null });
  useEscape(close);
  const inDeck = deck.changes?.some((c) => c.id === change.id) ?? false;
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog compare-dialog" role="dialog" aria-label="Compare" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Compare: {change.title}</h2>
        <p className="muted">On the left, as it was before the change. On the right, as it is now.{inDeck ? '' : ' This change is no longer waiting for review, so the parts of each slide it did not touch are shown as they are now.'}</p>
        <div className="compare-body">
          {change.slides.map((entry) => (
            <CompareSlide key={entry.id} entry={entry} deck={deck} />
          ))}
          {change.settings?.length ? <p>Deck settings changed: {change.settings.map((s) => s.key).join(', ')}.</p> : null}
          {change.order ? <p>The change moved slides.</p> : null}
          {change.files?.map((f) => (
            <CompareFile key={f.path} path={f.path} before={f.before} />
          ))}
        </div>
        <div className="dialog-buttons">
          <button type="button" className="primary" autoFocus onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function CompareSlide({ entry, deck }: { entry: ChangeSlide; deck: Deck }): ReactElement {
  const now = deck.slides.find((s) => s.id === entry.id) ?? null;
  const n = now ? deck.slides.indexOf(now) + 1 : null;
  return (
    <div className="compare-row">
      <div className="compare-name">{n ? `Slide ${n}` : 'A slide no longer in the deck'}</div>
      <div className="compare-pair">
        <figure>
          <Thumb slide={slideBeforeChange(deck, entry)} deck={deck} />
          <figcaption>Before</figcaption>
        </figure>
        <figure>
          <Thumb slide={now} deck={deck} />
          <figcaption>Now</figcaption>
        </figure>
      </div>
    </div>
  );
}

/** Lines of `a` and `b` as kept (' '), removed ('-') and added ('+'), or null when too long to compare. */
function lineDiff(a: string, b: string): [string, string][] | null {
  const x = a.split('\n');
  const y = b.split('\n');
  if (x.length * y.length > 4_000_000) return null;
  const n = x.length;
  const m = y.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: [string, string][] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      out.push([' ', x[i]!]);
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) out.push(['+', y[j++]!]);
    else out.push(['-', x[i++]!]);
  }
  return out;
}

/** Only the changed lines and three lines around each. */
function hunks(diff: [string, string][]): ([string, string] | null)[] {
  const keep = diff.map(([k]) => k !== ' ');
  const near = diff.map((_, i) => keep.slice(Math.max(0, i - 3), i + 4).some(Boolean));
  const out: ([string, string] | null)[] = [];
  diff.forEach((line, i) => {
    if (near[i]) out.push(line);
    else if (out.at(-1) !== null) out.push(null);
  });
  return out;
}

function CompareFile({ path, before }: { path: string; before: string | null }): ReactElement {
  const [old, setOld] = useState<FileVersion | null>(null);
  const [now, setNow] = useState<FileVersion | null>(null);
  useEffect(() => {
    void window.combodeck.history.read(path, before).then(setOld);
    void window.combodeck.history.read(path).then(setNow);
  }, [path, before]);
  const diff = useMemo(() => {
    if (old?.kind === 'text' || now?.kind === 'text') {
      const d = lineDiff(old?.kind === 'text' ? old.text : '', now?.kind === 'text' ? now.text : '');
      return d ? hunks(d) : null;
    }
    return undefined;
  }, [old, now]);
  const state = old?.kind === 'none' ? 'added' : now?.kind === 'none' ? 'deleted' : 'changed';
  return (
    <div className="compare-row">
      <div className="compare-name">
        <button type="button" className="link-button" title="Open the file" onClick={() => void window.combodeck.history.openFile(path)}>
          {path}
        </button>{' '}
        <span className="muted">({state})</span>
      </div>
      {(old?.kind === 'image' || now?.kind === 'image') && (
        <div className="compare-pair">
          <figure>{old?.kind === 'image' ? <img src={old.url} alt={`${path} before`} /> : <div className="compare-none">No file</div>}<figcaption>Before</figcaption></figure>
          <figure>{now?.kind === 'image' ? <img src={now.url} alt={`${path} now`} /> : <div className="compare-none">No file</div>}<figcaption>Now</figcaption></figure>
        </div>
      )}
      {diff === null && <p className="muted">The file is too long to compare here.</p>}
      {diff && (
        <pre className="file-diff">
          {diff.map((line, i) =>
            line === null ? (
              <div key={i} className="diff-gap">
                ⋯
              </div>
            ) : (
              <div key={i} className={line[0] === '+' ? 'diff-add' : line[0] === '-' ? 'diff-del' : ''}>
                {line[0]} {line[1]}
              </div>
            ),
          )}
        </pre>
      )}
    </div>
  );
}

// --- History (§8) ------------------------------------------------------------------------------

const WHO = { user: 'You', agent: 'AI assistant' } as const;

function bytesText(n: number): string {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}

function HistoryDialog(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const on = useAi((s) => s.history);
  const [list, setList] = useState<{ entries: HistoryEntry[]; bytes: number; cap: number; folder: string } | null>(null);
  const [n, reload] = useState(0);
  const close = () => useReview.setState({ historyDialog: false });
  useEscape(close);
  useEffect(() => {
    if (!useEditor.getState().dir) return;
    void window.combodeck.history.list().then(setList, () => setList({ entries: [], bytes: 0, cap: 0, folder: '' }));
  }, [n]);
  const open = (deck.changes ?? []).map((c) => ({ change: c, how: 'waiting' as const, closed: c.created }));
  const closed = (list?.entries ?? []).map((e) => ({ ...e, change: e.change as ChangeSet }));
  const all = [...open, ...closed].sort((a, b) => (a.closed < b.closed ? 1 : -1));
  const revert = async (change: ChangeSet) => {
    const r = dispatch<{ conflicts: string[] }>('change.revert', { record: change }, { label: 'Revert Change' });
    if (!r) return;
    const failed = change.files?.length ? await window.combodeck.history.restore(change.files) : [];
    if (historyActive()) await window.combodeck.history.archive(change, 'reverted');
    const left = [...r.conflicts, ...failed.map((f) => `${f} was not put back`)];
    notify(left.length ? `Reverted, except: ${left.join('; ')}` : 'Reverted the change.', left.length ? 'error' : 'info');
    reload((x) => x + 1);
  };
  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog history-dialog" role="dialog" aria-label="History" onPointerDown={(e) => e.stopPropagation()}>
        <h2>History</h2>
        <label className="check">
          <input type="checkbox" checked={on} onChange={(e) => useAi.setState({ history: e.target.checked })} /> Keep a history of changes (this setting applies to every deck)
        </label>
        <div className="history-list">
          {all.length === 0 && <p className="muted">No changes yet.</p>}
          {all.map(({ change, how, closed: at }, i) => (
            <div key={`${change.id}-${i}`} className="history-entry">
              <div className="comment-head">
                <span className={`comment-author ${change.author}`}>{WHO[change.author]}</span>
                <span className="muted">
                  {new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {how === 'waiting' ? 'Waiting for review' : how === 'kept' ? 'Kept' : how === 'applied' ? 'Applied directly' : 'Reverted'}
                </span>
              </div>
              <div className="comment-text">{change.title}</div>
              <div className="muted">
                {change.slides.length ? `${change.slides.length} slide${change.slides.length === 1 ? '' : 's'}` : 'No slides'}
                {change.files?.length ? `; files: ` : ''}
                {change.files?.map((f, k) => (
                  <span key={f.path}>
                    {k > 0 && ', '}
                    <button type="button" className="link-button" title="Open the file" onClick={() => void window.combodeck.history.openFile(f.path)}>
                      {f.path}
                    </button>
                  </span>
                ))}
              </div>
              <div className="comment-actions">
                <button type="button" onClick={() => useReview.setState({ compare: change })}>
                  Compare
                </button>
                {(how === 'kept' || how === 'applied') && (
                  <button type="button" onClick={() => void revert(change)}>
                    Revert
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="dialog-buttons">
          <span className="muted history-size">{list ? `History uses ${bytesText(list.bytes)}${list.cap ? ` of its ${bytesText(list.cap)} limit` : ''}. It is stored in the hidden folder .combodeck-history beside the deck.` : ''}</span>
          <button
            type="button"
            disabled={!list || (list.bytes === 0 && list.entries.length === 0)}
            onClick={() => {
              if (!window.confirm("Clear this deck's history? The saved copies of files and the list of kept and reverted changes are deleted. Changes waiting for review stay.")) return;
              void window.combodeck.history.clear().then(() => reload((x) => x + 1));
            }}
          >
            Clear History
          </button>
          <button type="button" className="primary" autoFocus onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

