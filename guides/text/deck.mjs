/**
 * The Text guide, as slides (decision 0054): typing, Markdown as you type, formatting, fitting text
 * in its box, theme fonts and colors, and Find and Replace. The page is `docs/guide/text.md`.
 */
import { guideKit, LEFT } from '../guideKit.mjs';

export const title = 'Text in ComboDeck';
export const deckName = 'text.combodeck';

export function steps() {
  const k = guideKit();

  k.cover('Text', 'Text boxes, shapes and table cells all hold formatted text, with lists, equations and the fonts and colors of the deck\'s theme. This guide shows how to type, format and fit text.');

  // ================================================================ 1 · Type
  let y = k.page('type', {
    heading: 'Type in a text box or a shape',
    text: 'Double-click a text box to type in it. To make a new text box, click **Text Box** on the **Draw** tab and drag on the slide.',
    textHeight: 90,
    steps: [
      'Double-click the example text box and type a sentence at the end.',
      'Press Escape to stop editing. The box stays selected. Press Enter to type in it again.',
      'Click an empty part of the slide, press **T**, and drag to draw a new text box. Type a line in it.',
      'Double-click the rectangle and type a label. Shapes hold text too.',
    ],
  });
  k.example('type', 'type-ex', y, 'A text box holds paragraphs, lists and math.', { height: 60 });
  k.add('type', { type: 'rect', id: 'type-shape', name: 'Example rectangle', x: LEFT, y: y + 90, width: 200, height: 90, fill: 'light', stroke: { color: 'accent1', width: 1.5 } });

  // ================================================================ 2 · Markdown
  y = k.page('markdown', {
    heading: 'Type Markdown as you write',
    text: 'Some Markdown turns into formatting as you type, so you can format text without leaving the keyboard.',
    textHeight: 90,
    steps: [
      'Double-click the example text box. At the end, type `**strong**`. The word becomes bold when you type the last asterisk.',
      'Type `*soft*`. The word becomes italic.',
      'Start a new line with `- ` (a hyphen and a space) to make a bulleted list, or with `1. ` for a numbered list. Press Tab to indent an item and Shift+Tab to undo the indent.',
      'Start a new line with `# ` (a number sign and a space) to make a heading.',
    ],
    note: 'Markdown that you paste is formatted too. Pasted on an empty part of the slide, its tables and code blocks become tables and code listings.',
  });
  k.example('markdown', 'markdown-ex', y, 'Type here:', { height: 160 });

  // ================================================================ 3 · Format
  y = k.page('format', {
    heading: 'Format text',
    text: 'The **Font** and **Paragraph** groups on the **Home** tab format the selected text. When a text box is selected but not being edited, they format all of its text.',
    textHeight: 110,
    steps: [
      'Click the example text box once to select it, and choose 28 in the font size list. All the text becomes larger.',
      'Double-click the box and select the word **result**. Click the **Font color** button and pick a color.',
      '**Effects** ▾ in the **Font** group holds Strikethrough, Subscript, Superscript and Alert. Alert colors the text in the theme\'s alert color.',
      'Press **Ctrl+E** to center the paragraph. **Paragraph spacing** ▾, the first ▾ button in the **Paragraph** group, changes the space between lines.',
    ],
  });
  k.example('format', 'format-ex', y, 'The main result holds for every dataset we tried.', { height: 90 });

  // ================================================================ 4 · Fit
  y = k.page('fit', {
    heading: 'Make text fit its box',
    text: '**Fit text** ▾ in the **Paragraph** group sets what happens when the text and its box do not match: the box grows, the text shrinks, or the text fills the box.',
    textHeight: 110,
    steps: [
      'Type more words into the left box. Its text gets smaller to stay inside the box.',
      'Drag a corner handle of the right box. Its text grows and shrinks with the box.',
      'Select the left box, click **Fit text** ▾ (the ▾ button after **Paragraph spacing** ▾) and choose **Resize the box to fit the text**. Type again: now the box grows instead.',
      '**Keep the text size** lets the text run past the box.',
    ],
  });
  k.example('fit', 'fit-shrink', y, 'This box shrinks its text when the text overflows.', { width: 240, height: 120, autoHeight: false, autofit: 'shrink' });
  k.example('fit', 'fit-fill', y, 'This text fills its box.', { x: LEFT + 267, width: 240, height: 120, autoHeight: false, autofit: 'fit' });

  // ================================================================ 5 · Theme fonts and colors
  y = k.page('theme', {
    heading: 'Use the theme\'s fonts and colors',
    text: 'The font list starts with the theme\'s fonts, for headings, body text and code. The color picker starts with the theme\'s colors. Text in these fonts and colors changes when the theme changes.',
    textHeight: 130,
    steps: [
      'Select the example box. Open the font list and choose the font marked **(Headings)**.',
      'Double-click the box, select a word, and click the **Font color** button and pick **accent2** under **Theme colors**.',
      'On the **Home** tab, click **Theme** and change the color of accent2. The word changes color with it.',
    ],
    note: 'A font or color picked outside the theme stays as it is when the theme changes.',
  });
  k.example('theme', 'theme-ex', y, 'Theme fonts and colors keep a deck consistent.', { height: 70 });

  // ================================================================ 6 · Find and replace
  k.page('find', {
    heading: 'Find and replace text',
    text: '**Ctrl+F** finds text and **Ctrl+H** replaces it, in every slide, in the current section or on the current slide. The search covers text boxes, shapes, table cells and speaker notes.',
    textHeight: 130,
    steps: [
      'Press **Ctrl+F** and type `theme`. Press Enter to go to the next match.',
      'Choose **This slide** under **Look in** to search only this slide.',
      'Press **Ctrl+H**. Type `colour` under **Replace with**. **Replace** changes one match, and **Replace All** changes every match.',
      'Press Escape to close Find.',
    ],
    note: 'Find does not search equations, LaTeX boxes or code listings.',
  });

  k.quickRef([
    ['Type in a text box', 'Double-click it, or select it and press Enter.'],
    ['Draw a new text box', 'With nothing selected, press T, or click **Draw › Text Box**. Then drag on the slide.'],
    ['Make a list', 'Start a line with `- ` or `1. `.'],
    ['Indent a list item', 'Press Tab, or Shift+Tab to undo the indent.'],
    ['Format all the text in a box', 'Select the box without editing it, then use the **Font** group.'],
    ['Keep text inside its box', 'Choose a setting in **Fit text** ▾.'],
    ['Use the theme\'s colors', 'Pick a color under **Theme colors**.'],
    ['Find or replace text', 'Press Ctrl+F or Ctrl+H.'],
  ]);
  return k.steps;
}
