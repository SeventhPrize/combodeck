/**
 * The Comments tab of the right panel (decision 0050 §2–§3): a new comment being typed, the change
 * sets waiting for review (Keep, Revert, Compare), the open comment threads by slide, and the
 * resolved ones at the bottom. A reply or an edit is typed inside its comment's card.
 */
import { commentArea, type ChangeSet, type Comment, type Deck, type Slide } from '@combodeck/core';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { sendAsk, useAi } from '../editor/ai.ts';
import {
  cancelDraft,
  deleteComment,
  draftAnchor,
  keepChange,
  postDraft,
  redrawDraft,
  resolveComment,
  revertOne,
  selectChange,
  selectComment,
  startDraft,
  useReview,
  type AskKind,
  type CommentDraft,
} from '../editor/review.ts';
import { useEditor } from '../editor/store.ts';

export const AI_OFF_TIP = 'Turn on AI features to use this button.';

const WHO = { user: 'You', agent: 'AI assistant' } as const;

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** What a comment is pinned to, in words. */
function anchorText(slide: Slide, c: Pick<Comment, 'objects' | 'at' | 'rect'>): string {
  if (c.objects?.length) {
    const names = c.objects.map((id) => slide.objects.find((o) => o.id === id)?.name ?? id);
    return c.objects.length === 1 ? `About the object ${names[0]}` : `About ${c.objects.length} objects: ${names.join(', ')}`;
  }
  if (c.rect) return 'About a rectangle on the slide';
  if (c.at) return 'About a point on the slide';
  return 'About the whole slide';
}

const slideName = (deck: Deck, id: string): string => {
  const i = deck.slides.findIndex((s) => s.id === id);
  return i >= 0 ? `Slide ${i + 1}` : 'A deleted slide';
};

export function CommentsPanel(): ReactElement {
  const deck = useEditor((s) => s.deck);
  const draft = useReview((s) => s.draft);
  const placing = useReview((s) => s.placing);
  const changes = deck.changes ?? [];
  const open = deck.slides.filter((s) => s.comments?.some((c) => !c.resolved));
  const resolved = deck.slides.filter((s) => s.comments?.some((c) => c.resolved));
  return (
    <div className="comments-pane" data-testid="comments-pane">
      {placing && (
        <p className="comments-hint" role="status">
          Click on the slide to place the comment, or drag a rectangle around the area it is about. Press Escape to cancel.
        </p>
      )}
      {draft?.kind === 'new' && <DraftBox key={draftKey(draft)} draft={draft} deck={deck} />}
      {changes.length > 0 && (
        <section className="review-section" aria-label="Changes waiting for review">
          <h3>Changes waiting for review</h3>
          {changes.map((c) => (
            <ChangeCard key={c.id} change={c} deck={deck} />
          ))}
        </section>
      )}
      <section className="review-section" aria-label="Comments">
        <h3>Comments</h3>
        {open.length === 0 ? (
          <p className="muted">
            {resolved.length ? 'Every comment is resolved.' : 'No comments yet.'} To add one, select objects on the slide, or nothing, and use New Comment on the Review tab.
          </p>
        ) : (
          open.map((slide) => <SlideComments key={slide.id} deck={deck} slide={slide} resolved={false} draft={draft} />)
        )}
      </section>
      {resolved.length > 0 && (
        <section className="review-section resolved-section" aria-label="Resolved comments">
          <h3>Resolved</h3>
          {resolved.map((slide) => (
            <SlideComments key={slide.id} deck={deck} slide={slide} resolved draft={draft} />
          ))}
        </section>
      )}
    </div>
  );
}

function SlideComments({ deck, slide, resolved, draft }: { deck: Deck; slide: Slide; resolved: boolean; draft: CommentDraft | null }): ReactElement {
  return (
    <div className="comment-slide">
      <div className="comment-slide-name">{slideName(deck, slide.id)}</div>
      {slide.comments!
        .filter((c) => (c.resolved ?? false) === resolved)
        .map((c) => (
          <CommentCard key={c.id} slide={slide} comment={c} draft={draft && draft.kind !== 'new' && draft.comment === c.id ? draft : null} deck={deck} />
        ))}
    </div>
  );
}

const draftKey = (d: CommentDraft): string => (d.kind === 'new' ? `new-${d.slide}` : `${d.kind}-${d.comment}-${d.kind === 'edit' ? (d.reply ?? '') : ''}`);

function DraftBox({ draft, deck }: { draft: CommentDraft; deck: Deck }): ReactElement {
  const [text, setText] = useState(draft.kind === 'edit' ? draft.text : '');
  const aiOn = useAi((s) => s.on);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  const slide = deck.slides.find((s) => s.id === draft.slide);
  const ask = draft.kind !== 'edit' ? draft.ask : undefined;
  const heading =
    draft.kind === 'edit'
      ? 'Edit the comment'
      : draft.kind === 'reply'
        ? ask
          ? 'Ask the AI assistant about this comment'
          : 'Reply to the comment'
        : ask === 'slide'
          ? `Ask the AI assistant about ${slideName(deck, draft.slide).toLowerCase()}`
          : ask === 'selection'
            ? 'Ask the AI assistant about the selected objects'
            : `New comment on ${slideName(deck, draft.slide).toLowerCase()}`;
  const anchor = useReview((s) => draftAnchor(s.draft));
  const redrawing = useReview((s) => s.placing?.redraw === true);
  const about = anchor && slide ? anchorText(slide, anchor) : null;
  const draggable = anchor?.rect ? ' Drag the box on the slide to move it, or drag a corner to resize it.' : anchor?.at ? ' Drag the dot on the slide to move it.' : '';
  const submit = () => {
    const posted = postDraft(text);
    if (posted?.ask) void sendAsk(posted.comment, posted.ask);
  };
  return (
    <form
      className="comment-draft"
      aria-label={heading}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="comment-draft-title">{heading}</div>
      {about && (
        <div className="comment-draft-anchor">
          <span className="muted comment-anchor">{redrawing ? 'Click on the slide, or drag a rectangle there.' : about + '.' + draggable}</span>
          <button type="button" onClick={redrawDraft} disabled={redrawing} title="Pick a new point or rectangle on the slide for this comment">
            Redraw Area
          </button>
        </div>
      )}
      <textarea
        ref={box}
        aria-label="Comment text"
        rows={4}
        value={text}
        placeholder={ask ? 'Type your question for the AI assistant.' : 'Type your comment.'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancelDraft();
          }
        }}
      />
      <div className="comment-draft-buttons">
        <button type="submit" className="primary" disabled={!text.trim() || (ask !== undefined && !aiOn)} title={ask && !aiOn ? AI_OFF_TIP : 'Ctrl+Enter'}>
          {ask ? 'Ask AI' : draft.kind === 'edit' ? 'Save' : draft.kind === 'reply' ? 'Reply' : 'Comment'}
        </button>
        <button type="button" onClick={cancelDraft}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function CommentCard({ slide, comment, draft, deck }: { slide: Slide; comment: Comment; draft: CommentDraft | null; deck: Deck }): ReactElement {
  const selected = useReview((s) => s.selectedComment === comment.id);
  const aiOn = useAi((s) => s.on);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const ask = (kind: AskKind) => startDraft({ kind: 'reply', slide: slide.id, comment: comment.id, ask: kind });
  return (
    <div
      ref={ref}
      className={['comment-card', selected ? 'selected' : '', comment.resolved ? 'resolved' : ''].join(' ').trim()}
      data-comment-id={comment.id}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, form')) return;
        selectComment(comment.id);
      }}
    >
      <div className="comment-head">
        <span className={`comment-author ${comment.author}`}>{WHO[comment.author]}</span>
        <span className="muted">{when(comment.created)}</span>
        {comment.resolved && <span className="comment-resolved-tag">Resolved</span>}
      </div>
      <div className="comment-text">{comment.text}</div>
      <div className="muted comment-anchor">{anchorText(slide, comment)}{commentArea(slide, comment) === null && comment.objects?.length ? ' (no longer on the slide)' : ''}</div>
      {comment.replies?.map((r) => (
        <div key={r.id} className="comment-reply" data-reply-id={r.id}>
          <div className="comment-head">
            <span className={`comment-author ${r.author}`}>{WHO[r.author]}</span>
            <span className="muted reply-time">{when(r.created)}</span>
            {selected && (
              <span className="reply-actions">
                {r.author === 'user' && (
                  <button type="button" title="Edit this reply" onClick={() => startDraft({ kind: 'edit', slide: slide.id, comment: comment.id, reply: r.id, text: r.text })}>
                    Edit
                  </button>
                )}
                <button type="button" title="Delete this reply" onClick={() => deleteComment(slide.id, comment.id, r.id)}>
                  Delete
                </button>
              </span>
            )}
          </div>
          <div className="comment-text">{r.text}</div>
        </div>
      ))}
      {draft && <DraftBox key={draftKey(draft)} draft={draft} deck={deck} />}
      {selected && !draft && (
        <div className="comment-actions">
          <button type="button" onClick={() => startDraft({ kind: 'reply', slide: slide.id, comment: comment.id })}>
            Reply
          </button>
          <button type="button" disabled={!aiOn} title={aiOn ? 'Ask the AI assistant a question about this comment' : AI_OFF_TIP} onClick={() => ask('comment')}>
            Ask AI
          </button>
          {comment.author === 'user' && (
            <button type="button" onClick={() => startDraft({ kind: 'edit', slide: slide.id, comment: comment.id, text: comment.text })}>
              Edit
            </button>
          )}
          <button
            type="button"
            title={comment.resolved ? 'Open the comment again' : 'Mark the comment as dealt with: it is grayed out and moves to Resolved'}
            onClick={() => resolveComment(slide.id, comment.id, !comment.resolved)}
          >
            {comment.resolved ? 'Reopen' : 'Resolve'}
          </button>
          <button type="button" onClick={() => deleteComment(slide.id, comment.id)}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function ChangeCard({ change, deck }: { change: ChangeSet; deck: Deck }): ReactElement {
  const selected = useReview((s) => s.selectedChange === change.id);
  const aiOn = useAi((s) => s.on);
  const slides = [...new Set(change.slides.map((s) => slideName(deck, s.id)))];
  const settings = change.settings?.map((s) => s.key) ?? [];
  const asked = change.comment && deck.slides.some((s) => s.comments?.some((c) => c.id === change.comment)) ? change.comment : undefined;
  const askSlide = asked ? deck.slides.find((s) => s.comments?.some((c) => c.id === asked))?.id : undefined;
  return (
    <div
      className={['comment-card change-card', change.author, selected ? 'selected' : ''].join(' ').trim()}
      data-change-id={change.id}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        selectChange(change.id);
      }}
    >
      <div className="comment-head">
        <span className={`comment-author ${change.author}`}>{WHO[change.author]}</span>
        <span className="muted">{when(change.created)}</span>
      </div>
      <div className="comment-text">{change.title}</div>
      <ul className="change-parts muted">
        {slides.length > 0 && <li>Changed: {slides.join(', ')}</li>}
        {change.order && <li>Moved slides</li>}
        {settings.length > 0 && <li>Deck settings: {settings.join(', ')}</li>}
        {change.files?.length ? <li>Files: {change.files.map((f) => f.path).join(', ')}</li> : null}
      </ul>
      <div className="comment-actions">
        <button type="button" onClick={() => keepChange(change.id)} title="Keep the change: its edits stay">
          Keep
        </button>
        <button type="button" onClick={() => void revertOne(change.id)} title="Put back what the change changed">
          Revert
        </button>
        <button type="button" onClick={() => useReview.setState({ compare: change })} title="Show the slides before the change and now">
          Compare
        </button>
        {change.author === 'agent' && asked && askSlide && (
          <button type="button" disabled={!aiOn} title={aiOn ? 'Ask the AI assistant a follow-up question in the same thread' : AI_OFF_TIP} onClick={() => startDraft({ kind: 'reply', slide: askSlide, comment: asked, ask: 'comment' })}>
            Reply
          </button>
        )}
      </div>
    </div>
  );
}
