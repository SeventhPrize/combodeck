/**
 * The Review and AI guide, as slides (decision 0054): comments, Track Changes, History, and asking
 * an AI assistant. AI features refuse to turn on in a practice copy, so the AI slide starts with
 * File › Save As. The page is `docs/guide/review.md`.
 */
import { guideKit } from '../guideKit.mjs';

export const title = 'Review and AI in ComboDeck';
export const deckName = 'review.combodeck';

export function steps() {
  const k = guideKit();

  k.cover('Review and AI', 'The **Review** tab holds comments, tracked changes and the AI features. Comments and change cards are for the people, and the AI assistants, who work on a deck. They never show in the slide show or the exports.');

  // ================================================================ 1 · Comments
  let y = k.page('comment', {
    heading: 'Comment on a slide',
    text: 'A comment is pinned to objects, to a point, or to an area of the slide. The **Comments** tab of the pane on the right lists them.',
    textHeight: 90,
    steps: [
      'Select the example text box and click **New Comment** on the **Review** tab.',
      'Type a comment in the **Comments** tab and press **Ctrl+Enter**.',
      'Click **Reply** on the comment, type an answer, and press **Ctrl+Enter**.',
      'Click **Resolve**. The comment moves to **Resolved** at the bottom of the tab.',
    ],
    note: 'With nothing selected, **New Comment** lets you click a point or drag an area of the slide.',
  });
  k.example('comment', 'comment-ex', y, 'Our method is faster on every dataset.', { height: 60 });

  // ================================================================ 2 · Track Changes
  y = k.page('track', {
    heading: 'Track your changes',
    text: 'With **Track Changes** on, your edits gather into one change card, which you can keep, revert or compare later.',
    textHeight: 90,
    steps: [
      'Click **Track Changes** on the **Review** tab.',
      'Change the text of the example box, and move the box.',
      'Click **Track Changes** again. A change card appears in the **Comments** tab.',
      'Click **Compare** on the card to see the slide before and after. Click **Revert** to put back what the change did, or **Keep** to accept it.',
    ],
    note: '**History** on the **Review** tab keeps the changes you kept or reverted, to compare or revert them later.',
  });
  k.example('track', 'track-ex', y, 'The first draft of a sentence.', { height: 60 });

  // ================================================================ 3 · AI
  k.page('ai', {
    heading: 'Ask an AI assistant',
    text: 'ComboDeck works with an AI assistant that you have installed and signed in to, such as Claude Code, Codex CLI or Gemini CLI. The assistant reads and edits the deck while AI features are on.',
    textHeight: 130,
    steps: [
      'This deck is a practice copy, which is deleted when its window closes, so AI features cannot be turned on for it. First save it with **File › Save As** in a folder of your own.',
      'On the **Review** tab, click **Turn On AI Features**, read the dialog, and confirm.',
      'Click **AI Settings** and choose your assistant.',
      'Click **Slide** next to **Ask AI About**. In the **Comments** tab, type a question, such as "How could this slide be clearer?", and click **Ask AI**. The assistant starts in the **Terminal** tab.',
      'Press Enter in the **Terminal** tab to send the prompt. The answer arrives as a reply to your comment.',
    ],
    note: 'What an assistant reads may be sent to its provider. Think about this before turning AI features on for unpublished work.',
  });

  // ================================================================ 4 · AI Edits
  k.page('edits', {
    heading: 'Choose how an assistant edits',
    text: '**AI Edits** on the **Review** tab sets how every AI assistant changes the deck. ComboDeck enforces the setting.',
    textHeight: 90,
    steps: [
      '**As Change Cards**: the assistant\'s edits gather into a change card, which you keep, revert or compare, as with Track Changes.',
      '**Directly**: the edits apply at once, with no card. Ctrl+Z undoes them.',
      '**Suggest Only**: the assistant answers in comments and does not edit the slides.',
    ],
    head: 'The three settings',
    note: 'An assistant\'s work shows in purple: the Terminal tab while it works, and the Comments tab when it replies.',
  });

  k.quickRef([
    ['Comment on objects or an area', 'Click **New Comment** on the **Review** tab.'],
    ['Post a comment or a reply', 'Press Ctrl+Enter.'],
    ['Mark a comment as dealt with', 'Click **Resolve** on it.'],
    ['Record your edits as a change', 'Click **Track Changes**, edit, and click it again.'],
    ['See a change before and after', 'Click **Compare** on its change card.'],
    ['Undo a change later', 'Click **Revert** on its card, or find it in **History**.'],
    ['Turn on AI features', 'Save the deck, then click **Turn On AI Features** on the **Review** tab.'],
    ['Ask the AI assistant', 'Click **Slide**, **Selection** or **Comment** next to **Ask AI About**.'],
  ]);
  return k.steps;
}
