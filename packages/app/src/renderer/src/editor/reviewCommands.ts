/**
 * The Review tab's commands (decision 0050): comments, Ask AI, change sets and the AI switch. Their enabled checks read the review and AI state too; the ribbon re-renders when
 * either changes.
 */
import { deckComments } from '@combodeck/core';
import type { AppCommand } from './appCommands.ts';
import { requestTurnOn, turnOff, useAi } from './ai.ts';
import {
  cancelPlacing,
  currentChange,
  hasComments,
  keepAll,
  keepChange,
  newComment,
  openChanges,
  openPanel,
  revertAll,
  revertOne,
  startDraft,
  stepChange,
  stepComment,
  toggleTracking,
  useReview,
} from './review.ts';
import { stopEditing, useEditor, type EditorState } from './store.ts';

const review = () => useReview.getState();
const aiOn = () => useAi.getState().on;
const hasSlide = (s: EditorState) => s.currentSlideId !== null;
const hasComment = (s: EditorState) => hasComments(s.deck);
const hasChanges = (s: EditorState) => openChanges(s.deck).length > 0;
const theChange = (s: EditorState) => currentChange(s.deck, review().selectedChange);

/** The comment Ask AI about Comment asks about: the selected one, if it still exists. */
function selectedComment(s: EditorState): { slide: string; comment: string } | null {
  const id = review().selectedComment;
  if (!id) return null;
  for (const { slide, comment } of deckComments(s.deck)) if (comment.id === id) return { slide: slide.id, comment: comment.id };
  return null;
}

/** The AI commands: greyed out while AI features are off (decision 0050 §1). */
export const AI_COMMANDS = new Set(['review.askSlide', 'review.askSelection', 'review.askComment']);

export const REVIEW_APP_COMMANDS: readonly AppCommand[] = [
  // Pressed again while placing a comment, New Comment cancels it, as Escape does.
  { id: 'review.newComment', title: 'New Comment', run: () => (review().placing && !review().placing?.redraw && !review().placing?.ask ? cancelPlacing() : newComment()), enabled: hasSlide },
  { id: 'review.previousComment', title: 'Previous Comment', run: () => stepComment(-1), enabled: hasComment },
  { id: 'review.nextComment', title: 'Next Comment', run: () => stepComment(1), enabled: hasComment },
  {
    id: 'review.showComments',
    title: 'Show Comments',
    run: () => {
      const show = !useReview.getState().showComments;
      useReview.setState({ showComments: show });
      // Turning the markers on also shows where the threads are.
      if (show) openPanel('comments');
    },
  },
  { id: 'review.commentsPanel', title: 'Comments', run: () => openPanel('comments') },
  {
    id: 'review.askSlide',
    title: 'Ask AI about Slide',
    run: () => {
      const slide = useEditor.getState().currentSlideId;
      if (slide) startDraft({ kind: 'new', slide, ask: 'slide' });
    },
    enabled: (s) => aiOn() && hasSlide(s),
  },
  { id: 'review.askSelection', title: 'Ask AI about Selection', run: () => newComment('selection'), enabled: (s) => aiOn() && s.selection.length > 0 },
  {
    id: 'review.askComment',
    title: 'Ask AI about Comment',
    run: () => {
      const c = selectedComment(useEditor.getState());
      if (c) startDraft({ kind: 'reply', ...c, ask: 'comment' });
    },
    enabled: (s) => aiOn() && selectedComment(s) !== null,
  },
  { id: 'review.trackChanges', title: 'Track Changes', run: toggleTracking },
  {
    id: 'review.keep',
    title: 'Keep Change',
    run: () => {
      const c = theChange(useEditor.getState());
      if (c) keepChange(c.id);
    },
    enabled: (s) => theChange(s) !== undefined,
  },
  {
    id: 'review.revert',
    title: 'Revert Change',
    run: async () => {
      const c = theChange(useEditor.getState());
      if (c) await revertOne(c.id);
    },
    enabled: (s) => theChange(s) !== undefined,
  },
  {
    id: 'review.compare',
    title: 'Compare',
    run: () => {
      stopEditing();
      const c = theChange(useEditor.getState());
      if (c) useReview.setState({ compare: c });
    },
    enabled: (s) => theChange(s) !== undefined,
  },
  { id: 'review.previousChange', title: 'Previous Change', run: () => stepChange(-1), enabled: hasChanges },
  { id: 'review.nextChange', title: 'Next Change', run: () => stepChange(1), enabled: hasChanges },
  { id: 'review.keepAll', title: 'Keep All Changes', run: keepAll, enabled: hasChanges },
  { id: 'review.revertAll', title: 'Revert All Changes', run: revertAll, enabled: hasChanges },
  { id: 'review.history', title: 'History', run: () => useReview.setState({ historyDialog: true }), enabled: (s) => s.dir !== null },
  { id: 'review.toggleAi', title: 'Turn On AI Features', run: () => (aiOn() ? turnOff() : requestTurnOn()) },
];
