/**
 * The Presenting guide, as slides (decision 0054): the slide show, the presenting tools, speaker
 * notes, presenter view, and exports. The page is `docs/guide/presenting.md`.
 */
import { guideKit } from '../guideKit.mjs';

export const title = 'Presenting in ComboDeck';
export const deckName = 'presenting.combodeck';

export function steps() {
  const k = guideKit();

  k.cover('Presenting', 'ComboDeck shows the deck full screen, with a pen, a laser pointer and speaker notes. It also exports the deck as a PDF, as handouts with notes, and as images. This guide shows how.');

  // ================================================================ 1 · Slide show
  const y = k.page('show', {
    heading: 'Start the slide show',
    text: '**Present** in the top-right corner of the window starts the slide show from the current slide. **F5** starts it from the first slide.',
    textHeight: 110,
    steps: [
      'Press **Shift+F5** to present from this slide.',
      'Press the right arrow, Space or Enter, or click, to go to the next slide. The left arrow goes back.',
      'Press Escape to end the show.',
    ],
    note: 'The show skips hidden slides. A slide and its child slides show one after the other, as build steps.',
  });
  k.example('show', 'show-1', y, '1. A slide shows its first point.', { height: 50 });
  k.childPage('show-2', 'show', {
    steps: [
      'This slide is a child of the slide before it, so it is a build step. In the show, its point appears below the first one.',
      'Press **Shift+F5** to present from this slide. The left arrow goes back to the first step.',
      'Press Escape to end the show.',
    ],
  });
  k.example('show-2', 'show-2-ex', y + 60, '2. The next step adds a second point.', { height: 50 });

  // ================================================================ 2 · Tools
  k.page('tools', {
    heading: 'Draw and point during the show',
    text: 'During the show, keys switch the mouse to a pen, a laser pointer or a highlight. The ink stays on the slide until the show ends.',
    textHeight: 110,
    steps: [
      'Press **Shift+F5** to present from this slide.',
      'Press **Ctrl+P** and drag to draw on the slide. Press **E** to erase the ink.',
      'Press **Ctrl+L** for a laser pointer, and move the mouse.',
      'Press **H** and drag a colored rectangle over part of the slide.',
      'Press **Ctrl+A** for the normal arrow, which goes to the next slide on a click. Press Escape to end the show.',
    ],
  });

  // ================================================================ 3 · Notes and presenter view
  k.page('notes', {
    heading: 'Speak from notes',
    text: 'Each slide has speaker notes, which the audience does not see. Presenter view shows you the notes, the next slide and a timer.',
    textHeight: 110,
    steps: [
      'Press **Ctrl+Shift+N** to show the notes under the slide. This slide already has notes. Add a sentence to them.',
      'Press **Alt+F5** to present this slide in presenter view.',
      'With a second screen, the audience sees the slide on it, and you see presenter view on yours.',
      'Press Escape to end the show.',
    ],
    note: 'Notes hold formatted text and equations, as text boxes do.',
  });
  k.run('slide.setNotes', { id: 'notes', notes: 'Say why the result matters before showing the numbers. The equation $E = mc^2$ shows in the notes as it does on a slide.' });

  // ================================================================ 4 · Export
  k.page('export', {
    heading: 'Export the deck',
    text: 'The **File** menu exports the deck as a PDF, as images, or as print sheets. A PDF opens on any computer, without ComboDeck.',
    textHeight: 110,
    steps: [
      'Click **File** and choose **Export PDF**. Choose **Every visible slide** and click **Export**.',
      'To export a handout, clear **Export child slides as separate pages**. Each slide then shows only its last build step.',
      'To print with notes, tick **Export speaker notes**. Each page then shows a slide with its notes.',
      'Click **File** and choose **Export Images** to save slides as PNG or JPG pictures.',
    ],
    note: 'Ctrl+P opens Export PDF.',
  });

  k.quickRef([
    ['Present from the first slide', 'Press F5.'],
    ['Present from the current slide', 'Press Shift+F5, or click **Present**.'],
    ['Present with notes and a timer', 'Press Alt+F5 (presenter view).'],
    ['Go to the next or previous slide', 'Press the right or left arrow, or click.'],
    ['Draw, point or highlight', 'Press Ctrl+P, Ctrl+L or H during the show.'],
    ['Erase the ink', 'Press E during the show.'],
    ['End the show', 'Press Escape.'],
    ['Show or hide the notes', 'Press Ctrl+Shift+N.'],
    ['Export a PDF', 'Press Ctrl+P, or choose **File › Export PDF**.'],
  ]);
  return k.steps;
}
