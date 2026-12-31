/**
 * The Layouts and Themes guide, as slides (decision 0054): slide layouts, the deck's own layouts,
 * child slides and builds, masters, themes, and the header, footer and sections. The page is
 * `docs/guide/layouts.md`.
 */
import { guideKit, LEFT } from '../guideKit.mjs';

export const title = 'Layouts and Themes in ComboDeck';
export const deckName = 'layouts.combodeck';

export function steps() {
  const k = guideKit();

  k.cover('Layouts and Themes', 'Layouts give new slides a starting set of text boxes. Child slides build on a slide, step by step, and a theme sets the colors and fonts of the whole deck. This guide shows how to use them.');
  k.run('slide.setSection', { id: 'cover', section: 'Introduction' });

  // ================================================================ 1 · New Slide
  k.page('new', {
    heading: 'Start a slide from a layout',
    text: '**New Slide** ▾ on the **Home** tab lists the layouts. A layout puts empty text boxes on the new slide, each with a gray prompt that goes away when you type.',
    textHeight: 110,
    steps: [
      'Click **New Slide** ▾ on the **Home** tab and choose **Title and Two Columns**.',
      'Click the prompt **Title** on the new slide and type a title.',
      'Press **Ctrl+T** to add a blank slide after the current one.',
      'Press Delete in the slide list to remove the slides you added.',
    ],
    note: 'The boxes of a layout are the slide\'s own text boxes, so you can move, resize or delete them.',
  });
  k.run('slide.setSection', { id: 'new', section: 'Layouts' });

  // ================================================================ 2 · Save a layout
  let y = k.page('save', {
    heading: 'Save a slide as a layout',
    text: 'A slide you like can become a layout of the deck, for new slides to start from.',
    textHeight: 70,
    steps: [
      'Click **New Slide** ▾ and choose **Save Slide as Layout**.',
      'Type `Example` as the name. Tick **Turn this slide\'s text into prompts for empty text boxes**, and click **Save**.',
      'Click **New Slide** ▾ again. **Example** is listed under **This deck\'s layouts**. Choose it.',
      'The new slide has the boxes of this slide, with their text as gray prompts.',
    ],
    note: 'The deck keeps its layouts, so they travel with the deck file.',
  });
  k.example('save', 'save-ex', y, 'A box that the layout keeps', { height: 60 });

  // ================================================================ 3 · Builds
  y = k.page('build', {
    heading: 'Build a slide in steps',
    text: 'A child slide shows everything on its parent slide, and adds its own objects. Shown one after the other, a slide and its children build up step by step.',
    textHeight: 110,
    steps: [
      'Look at the slide list. The slide after this one is a child of this slide, so it is indented under it.',
      'Click the child slide in the slide list, and follow the steps there.',
    ],
  });
  k.example('build', 'build-1', y, '1. The first point', { height: 50 });
  k.childPage('build-2', 'build', {
    steps: [
      'This slide is a child of the slide before it. It shows the first point from its parent, and adds a second point.',
      'Press **Ctrl+Shift+T** to add another child slide after this one, and type a third point on it.',
      'Click the parent slide in the slide list, and press **Shift+F5** to present from it. The points appear one at a time. Press Escape to stop.',
    ],
    note: 'In the slide list, Tab makes a slide a child of the slide above it, and Shift+Tab undoes that.',
  });
  k.example('build-2', 'build-2-ex', y + 60, '2. The second point', { height: 50 });

  // ================================================================ 4 · Change what a step shows
  y = k.page('look', {
    heading: 'Change what a step shows',
    text: 'A child slide can hide the objects it inherits, or dim them so that the new point stands out.',
    textHeight: 70,
    steps: [
      'Click the slide after this one in the slide list. It is a child of this slide, and adds a new point.',
      'Follow the steps there.',
    ],
  });
  k.example('look', 'look-old', y, 'The old point', { height: 50, name: 'Old point' });
  k.childPage('look-2', 'look', {
    steps: [
      'Open the **Layers** tab of the pane on the right. The objects from the parent slide are listed in a block of their own.',
      'Click the eye beside **Old point** to hide it on this slide.',
      'Click the eye again to show it. Then open the menu beside **Old point** and choose **Dimmed**.',
    ],
    note: 'An object that a child inherits is locked on the child. To change it, change it on the parent.',
  });
  k.example('look-2', 'look-new', y + 60, 'The new point', { height: 50, name: 'New point' });

  // ================================================================ 5 · Masters
  k.page('master', {
    heading: 'Share a master slide',
    text: 'A master is a hidden slide that other slides build on. A logo or a background on the master shows on every slide that has the master as its parent.',
    textHeight: 110,
    steps: [
      'Press **Ctrl+T** to add a slide, and draw a small shape in a corner of it.',
      'Click an empty part of the slide. In the **Format** pane, tick **Hidden**. The slide is now a master: the slide show skips it.',
      'Press **Ctrl+T** to add another slide. A slide added after the master builds on it: click an empty part of the new slide, and the **Format** pane shows the master under **Parent**.',
      'The shape from the master shows on the new slide.',
    ],
    note: 'Choose **None** under **Parent** to stop a slide from building on another. **Detach from Parent** in **Inherit** ▾ does the same, and keeps copies of what the slide showed.',
  });

  // ================================================================ 6 · Theme
  k.page('theme', {
    heading: 'Change the theme',
    text: 'The theme sets the colors and fonts of the deck, and the look of new shapes, lines and text. **Theme** on the **Home** tab opens it.',
    textHeight: 110,
    steps: [
      'Click **Theme** on the **Home** tab, and click **Chalkboard** next to **Included themes**. The slides take on the dark colors of Chalkboard.',
      'Press **Ctrl+Z** to undo the change.',
      'Open **Theme** again. Under **Colors**, change **accent1**, and click **Save in this deck**. Every heading in this deck changes with it.',
      'Open **Theme** again. Under **Fonts**, choose another font for **heading**.',
    ],
    note: '**Save as a theme file** keeps the theme in a file that several decks can share.',
  });
  k.run('slide.setSection', { id: 'theme', section: 'Themes' });

  // ================================================================ 7 · Header and footer, sections
  k.page('footer', {
    heading: 'Add a footer and sections',
    text: 'A footer puts the same small text, and the slide number, on every slide. Sections split the deck into parts, which an agenda lists.',
    textHeight: 110,
    steps: [
      'Click **Header & Footer** on the **Home** tab. Choose a **Slide number**, type a **Footer text**, and click **Apply**.',
      'Click an empty part of this slide. In the **Format** pane, type `Finishing` under **Starts section**. The slide list shows the new section.',
      'Click **Agenda** on the **Home** tab. A text box lists the sections, with the current one stressed.',
    ],
    note: '**Section Name** puts the name of the current section in a text box, for example on a master.',
  });

  k.quickRef([
    ['Add a slide with a layout', 'Click **New Slide** ▾ and choose a layout.'],
    ['Add a blank slide', 'Press Ctrl+T.'],
    ['Add a child slide (a build step)', 'Press Ctrl+Shift+T.'],
    ['Make a slide a child of the one above', 'Press Tab in the slide list, or Shift+Tab to undo it.'],
    ['Save a slide as a layout', 'Click **New Slide** ▾ and choose **Save Slide as Layout**.'],
    ['Hide a slide from the show', 'Click **Hide** on the **Home** tab.'],
    ['Change colors and fonts', 'Click **Theme** on the **Home** tab.'],
    ['Add slide numbers', 'Click **Header & Footer** on the **Home** tab.'],
    ['Start a section', 'Type its name under **Starts section** in the **Format** pane.'],
  ]);
  return k.steps;
}
