/**
 * The Review tab tutorial (decision 0050): a slide per feature (comments, moving a comment, Track
 * Changes, History, turning on AI features, Ask AI, AI Edits, a second AI assistant), each with
 * things to try, numbered steps and a feedback box, for learning the features and judging how they
 * look. `pnpm sandbox review` builds it in ~/combodeck-sandbox/phase-review.
 *
 * The folder beside the deck holds a figure (`figure.svg`) and a table (`results.csv`), both shown
 * live, so an AI assistant has files to change and you can watch Compare and Revert handle them.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const title = 'ComboDeck Review tutorial';
export const deckName = 'review.combodeck';

const STEPS = { x: 600, y: 20, width: 340, height: 360 };
const FEEDBACK = { x: 600, y: 392, width: 340, height: 128 };

/** The command script that fills the deck. */
export function steps() {
  const s = [];
  const add = (slide, object) => s.push({ command: 'object.add', args: { slide, object } });
  let last;
  const slide = (id) => {
    s.push({ command: 'slide.add', args: { id, ...(last ? { after: last } : {}) } });
    last = id;
  };
  const heading = (id, text) =>
    add(id, { type: 'text', id: `${id}-title`, x: 36, y: 24, width: 540, height: 40, style: { fontSize: 24, bold: true, fontFamily: 'heading', color: 'accent1' }, content: text });
  const stepsBox = (id, list) =>
    add(id, {
      type: 'text',
      id: `${id}-steps`,
      name: 'Steps',
      ...STEPS,
      autoHeight: false,
      autofit: 'shrink',
      fill: 'light',
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 13, lineHeight: 1.3 },
      content: list.join('\n\n'),
    });
  const feedback = (id, box = FEEDBACK) =>
    add(id, {
      type: 'text',
      id: `${id}-ufb`,
      name: 'Your feedback',
      ...box,
      autoHeight: false,
      autofit: 'shrink',
      stroke: { color: 'accent2', width: 1.5, dash: 'dash', cap: 'butt', join: 'miter' },
      padding: { top: 10, right: 12, bottom: 10, left: 12 },
      style: { fontSize: 13, color: 'accent2' },
      placeholder: 'Your feedback on this slide: click here and type.',
      content: '',
    });
  const text = (slideId, id, x, y, width, content, style = {}) =>
    add(slideId, { type: 'text', id, x, y, width, height: 30, style: { fontSize: 15, ...style }, content });
  const note = (slideId, id, x, y, width, content) => text(slideId, id, x, y, width, content, { fontSize: 12, color: 'muted' });
  const page = (id, head, list) => {
    slide(id);
    heading(id, head);
    stepsBox(id, list);
    feedback(id);
  };
  const card = (slideId, id, x, y, label, fill = 'light', color = 'text') =>
    add(slideId, {
      type: 'rect',
      id,
      name: label,
      x,
      y,
      width: 160,
      height: 90,
      cornerRadius: 8,
      fill,
      text: { content: label, style: { fontSize: 16, align: 'center', color }, verticalAlign: 'middle' },
    });
  const bars = (slideId, prefix, x, y) => {
    const heights = [70, 110, 150];
    heights.forEach((h, i) =>
      add(slideId, { type: 'rect', id: `${prefix}-bar${i + 1}`, name: `Bar ${i + 1}`, x: x + i * 70, y: y + 150 - h, width: 50, height: h, fill: '#9aa5b1' }),
    );
    add(slideId, { type: 'line', id: `${prefix}-axis`, name: 'Axis', x1: x - 10, y1: y + 150, x2: x + 200, y2: y + 150, stroke: { color: 'text', width: 1.5 } });
  };

  // ================================================================ 0 · Start
  slide('welcome');
  heading('welcome', 'The Review tab, step by step');
  text(
    'welcome',
    'welcome-text',
    36,
    84,
    540,
    [
      'The **Review** tab has three groups:',
      '',
      '- **Comments**: notes pinned to a point, a rectangle or objects on a slide.',
      '- **AI**: ask your AI assistant about a slide, a selection or a comment, and choose how it may change the deck.',
      '- **Changes**: gather edits into change cards to keep, revert or compare, and look back in **History**.',
      '',
      'Each slide has things to try, numbered steps on the right and a dashed box for your feedback. Slides R1 to R4 need no AI. R6 and R7 need an AI assistant that runs in a terminal (`claude`, `codex` or `gemini` on the PATH); the Claude desktop app is not one. R8 works with any assistant, including Claude in the ComboDeck chat. Real AI use is charged by its provider as usual.',
      '',
      'This is a copy made for testing; change anything. To start again, close the app and run `pnpm sandbox review --reset`.',
    ].join('\n'),
  );
  feedback('welcome', { x: 600, y: 20, width: 340, height: 500 });

  // ================================================================ 1 · Comments
  page('r-comments', 'R1 · Comments', [
    '**R1.1** Open the **Review** tab. The card **Quarterly summary** already has a comment: its yellow marker sits at the card\'s top right. Click the marker. The Comments tab opens and the comment is selected.',
    '**R1.2** With nothing selected, click **New Comment**. A hint appears at the top of the slide. Click on the empty area below the cards: the comment box opens in the Comments tab. Type a comment and press **Comment**.',
    '**R1.3** Click **New Comment** again and drag a rectangle around the three cards. The dashed outline has no fill, so you can see what you are marking. Type, then press Tab to reach **Comment** and press Enter.',
    '**R1.4** Select the oval and click **New Comment**: the comment is pinned to the oval. Press **Cancel** this time, or Escape.',
    '**R1.5** Use **Previous** and **Next** to step through the comments. Click **Show Comments** to hide the markers; click it again: the markers return and the Comments tab opens. The **Comments** button opens the tab too; the number on the tab counts the open comments. Scroll the panel: its tabs stay at the top.',
    '**R1.6** On a comment card, press **Reply**: the reply box opens under the comment. Post a reply, then press **Delete** on it (in the reply\'s own header).',
    '**R1.7** Press **Resolve** on a comment. It turns gray, moves to **Resolved** at the bottom, and its marker leaves the slide. Press **Reopen** to bring it back.',
  ]);
  card('r-comments', 'c-card1', 40, 100, 'Quarterly summary');
  card('r-comments', 'c-card2', 220, 100, 'Next steps', 'accent1', '#ffffff');
  card('r-comments', 'c-card3', 400, 100, 'Open questions');
  add('r-comments', { type: 'ellipse', id: 'c-oval', name: 'Oval', x: 230, y: 240, width: 140, height: 90, fill: 'accent5' });
  note('r-comments', 'c-note', 40, 470, 520, 'Comments are notes for you and your collaborators: they never show in the slide show or in exports.');

  // ================================================================ 2 · Moving a comment
  page('r-move', 'R2 · Moving a comment', [
    '**R2.1** The comment **This box should surround the chart.** sits in the wrong place: its dashed box is over empty space. Press **Edit** on it in the Comments tab.',
    '**R2.2** The box now has four corner handles. Drag inside the box to move it over the chart. Drag a corner to resize it.',
    '**R2.3** Press **Redraw Area** and drag a new rectangle on the slide instead. The edit box stays open.',
    '**R2.4** Change the text too, then press **Save**. Press Ctrl+Z once: the text and the place go back together.',
    '**R2.5** Edit the point comment (the marker beside the title). A dot appears: drag it, then **Save**.',
  ]);
  bars('r-move', 'mv', 300, 150);
  text('r-move', 'mv-label', 290, 320, 240, 'A chart to comment on', { fontSize: 13, color: 'muted', align: 'center' });

  // ================================================================ 3 · Track Changes
  page('r-track', 'R3 · Track Changes', [
    '**R3.1** Click **Track Changes** (it stays pressed). Change the text **Our method is fast.**, recolor the square, and move the star.',
    '**R3.2** Click **Track Changes** again to turn it off. A card **Your changes** appears in the Comments tab under **Changes waiting for review**, and the changed objects are outlined in purple.',
    '**R3.3** Press **Compare** on the card. The window shows the slide before and now, side by side, large.',
    '**R3.4** Press **Revert**. The three objects go back as they were.',
    '**R3.5** Track a second change: turn Track Changes on, edit something, turn it off. This time press **Keep**: the edits stay and the card goes.',
    '**R3.6** Make two more cards. Try **Previous** and **Next** in the Changes group, then **All** › **Keep All**.',
  ]);
  text('r-track', 'tr-text', 40, 110, 300, 'Our method is fast.', { fontSize: 22 });
  add('r-track', { type: 'rect', id: 'tr-square', name: 'Square', x: 60, y: 190, width: 120, height: 120, fill: 'accent1' });
  add('r-track', { type: 'shape', id: 'tr-star', name: 'Star', kind: 'star', sides: 5, inner: 0.45, x: 300, y: 190, width: 130, height: 124, fill: 'accent5' });

  // ================================================================ 4 · History
  page('r-history', 'R4 · History', [
    '**R4.1** Click **History**. It lists the changes from R3, newest first: who made each, when, and whether it was kept or reverted. Cards still waiting are listed too.',
    '**R4.2** Press **Compare** on a kept change. Parts of the slide that change did not touch are shown as they are now.',
    '**R4.3** Press **Revert** on a kept change: it is undone even though you kept it.',
    '**R4.4** Read the line at the bottom: how much of its 100 MB limit History uses, and the hidden folder it is stored in. The checkbox turns History off for every deck.',
    '**R4.5** In your file manager, open the sandbox folder (~/combodeck-sandbox/phase-review): the folder **.combodeck-history** is beside the deck. **Clear History** deletes it.',
  ]);
  text(
    'r-history',
    'hi-text',
    40,
    100,
    520,
    [
      'History keeps every change you kept or reverted, yours and your AI assistant\'s.',
      '',
      '- An edited slide stores only the objects that changed, compressed.',
      '- A record is written when a change is kept or reverted, never while you edit.',
      '- Before an AI assistant\'s turn, the files in the deck\'s folder are copied too, so its file changes can be compared and put back.',
    ].join('\n'),
    { fontSize: 16 },
  );

  // ================================================================ 5 · Turning on AI features
  page('r-ai-on', 'R5 · Turning on AI features', [
    '**R5.1** With AI features off, the **Ask AI About** buttons, **AI Edits** and **AI Settings** are gray. Hover over one: the tooltip says to turn on AI features.',
    '**R5.2** Click **Turn On AI Features**. Read the dialog: what it allows, that turning AI off does not stop an assistant with file access, and the note on responsibility. Press **Turn On**.',
    '**R5.3** A **Terminal** tab appears in the right panel. The assistant starts there the first time you ask it something.',
    '**R5.4** Open **AI Settings**. Pick your AI assistant (Claude Code, Codex CLI, Gemini CLI or a custom command) and the slide pictures it gets. If none is installed, R6 shows which command ComboDeck looked for; skip to R8.',
    '**R5.5** Tick **Auto-submit Prompts**. The first time, a dialog like the Turn On one explains the risk, with **Cancel** and **Turn On**.',
    '**R5.6** Click **Turn Off AI Features**, then turn them on again. The choice is remembered for this deck only.',
  ]);
  text(
    'r-ai-on',
    'on-text',
    40,
    100,
    520,
    [
      'ComboDeck works with an AI assistant you have already installed and signed in to. It never installs one, signs in, or reads credentials.',
      '',
      'While AI features are on, AI assistants on this computer can connect to the open deck. Whatever they read may be sent to their providers.',
    ].join('\n'),
    { fontSize: 16 },
  );

  // ================================================================ 6 · Ask AI
  page('r-ask', 'R6 · Ask AI', [
    '**R6.1** Select the three bars and click **Ask AI About › Selection**. Type: *Make these bars the theme\'s first accent color.* Press **Ask AI**.',
    '**R6.2** The Terminal tab opens, the assistant starts, and the prompt is pasted. Read it, click in the terminal and press Enter. While the assistant works, the **Terminal** tab is purple.',
    '**R6.3** Switch to the Format tab while it works. When it replies, a purple notice names the slide, and the **Comments** tab and its count turn purple; both tabs pulse when it finishes. Open Comments: press **Compare** on the card, then **Keep** or **Revert**.',
    '**R6.4** Click **Ask AI About › Slide** and ask: *Is the text on this slide big enough?* The answer arrives as a reply.',
    '**R6.5** Select the comment **Is this title clear enough?** (it already has an AI reply, in purple) and click **Ask AI About › Comment** to ask a follow-up.',
  ]);
  text('r-ask', 'ask-heading', 40, 90, 400, 'Results', { fontSize: 22, bold: true });
  bars('r-ask', 'ask', 80, 150);
  text('r-ask', 'ask-text', 330, 170, 240, '- Ours is best\n- Ridge is close\n- Baseline lags', { fontSize: 14 });

  // ================================================================ 7 · AI Edits
  page('r-modes', 'R7 · How AI assistants change the deck', [
    '**R7.1** The button **AI Edits: Change Cards** names the mode in use. Hover over it, then open it: every edit by an AI assistant becomes a card under Comments for you to review.',
    '**R7.2** Click **Ask AI About › Slide** and ask: *In figure.svg, make the Ours bar orange.* The figure on this slide is that file. The card lists **figure.svg**; **Compare** shows the old and new picture; **Revert** puts the file back.',
    '**R7.3** Choose **Directly**, then ask: *Add a row Lasso, 0.80, 2.1 to results.csv.* The table updates with no card. Deck edits made directly still undo with Ctrl+Z, and a notice names the slide; file edits do not undo.',
    '**R7.4** Choose **Suggest Only**, then ask: *Make the title bigger.* The assistant may not edit: it answers with a suggestion in the comment.',
    '**R7.5** Set **AI Edits** back to **As Change Cards**; the button says **AI Edits: Change Cards** again.',
  ]);
  add('r-modes', { type: 'image', id: 'md-figure', name: 'figure.svg', x: 36, y: 90, width: 270, height: 169, live: { path: '../figure.svg' } });
  add('r-modes', { type: 'table', id: 'md-table', name: 'results.csv', x: 320, y: 100, width: 260, live: { path: '../results.csv' } });
  note('r-modes', 'md-note', 40, 300, 520, 'The figure shows figure.svg and the table shows results.csv, both in the folder beside the deck. They update when the files change.');

  // ================================================================ 8 · A second AI assistant
  page('r-outside', 'R8 · A second AI assistant (optional)', [
    '**R8.1** With AI features on, any AI assistant on this computer can connect to the open deck, not only the one in the Terminal tab.',
    '**R8.2** Try it with Claude in the ComboDeck chat: ask it to *make the box on slide R8 orange through ComboDeck\'s connection*. Its edit arrives as a card from the AI assistant, as in R6.',
    '**R8.3** Turn AI features off and ask again: it can no longer reach the open deck. (It could still edit the deck\'s files directly; this deck is a folder, so ComboDeck would merge such edits as they are saved.)',
    '**R8.4** Turn AI features back on before you finish.',
  ]);
  add('r-outside', {
    type: 'rect',
    id: 'out-box',
    name: 'Box',
    x: 140,
    y: 160,
    width: 300,
    height: 160,
    cornerRadius: 10,
    fill: 'light',
    text: { content: 'Make me orange', style: { fontSize: 20, align: 'center' }, verticalAlign: 'middle' },
  });

  // ================================================================ End
  slide('end');
  heading('end', 'Overall');
  text(
    'end',
    'end-text',
    36,
    84,
    540,
    [
      'Before you finish, think about the Review tab as a whole:',
      '',
      '- Do the three groups (Comments, AI, Changes) read well, and are the buttons where you expect them?',
      '- Is **Ask AI About** with Slide, Selection and Comment clear?',
      '- Do the purple tabs, the count and the notices tell you when the AI assistant has done something?',
      '- **File › Open Recent** lists the decks you opened last. Does it work as you expect?',
      '- Are the three **AI Edits** modes the right choices, with the right names?',
      '- Do the change cards, Compare and History give you enough confidence to let an assistant edit?',
      '',
      'When you are done, close the app and tell me in chat. I will read the feedback on every slide.',
    ].join('\n'),
  );
  feedback('end', { x: 600, y: 20, width: 340, height: 500 });

  return s;
}

/** Comments placed after the script, with fixed ids and authors (one answered by the AI assistant). */
export async function finish({ deck }) {
  const when = new Date().toISOString();
  const seed = async (slideId, comments) => {
    const file = join(deck, 'slides', `${slideId}.json`);
    const slide = JSON.parse(await readFile(file, 'utf8'));
    slide.comments = comments.map((c) => ({ author: 'user', created: when, ...c }));
    await writeFile(file, `${JSON.stringify(slide, null, 2)}\n`);
  };
  await seed('r-comments', [{ id: 'comment-seed-r1', text: 'Is the summary card too plain next to the blue one?', objects: ['c-card1'] }]);
  await seed('r-move', [
    { id: 'comment-seed-r2a', text: 'This box should surround the chart.', rect: { x: 60, y: 330, width: 170, height: 110 } },
    { id: 'comment-seed-r2b', text: 'Should the title say what the chart shows?', at: { x: 470, y: 50 } },
  ]);
  await seed('r-ask', [
    {
      id: 'comment-seed-r6',
      text: 'Is this title clear enough?',
      objects: ['ask-heading'],
      replies: [{ id: 'reply-seed-r6', author: 'agent', created: when, text: 'It is clear, but "Results at a glance" would tell the audience more. I have not changed it.' }],
    },
  ]);
}
