/**
 * Shared building blocks for the guide decks (decisions 0053 and 0054): a slide per task on the
 * Title, Text and Sidebar layout, examples to click and change, and a quick-reference table. Each
 * `guides/<id>/deck.mjs` makes a kit, adds its slides and returns `kit.steps`.
 */

/** Where the text box starts on a 960 × 540 slide: Title, Text and Sidebar, and the other layouts (layouts.ts). */
export const TEXT_TOP = 88;
export const BODY_TOP = 127;
export const LEFT = 48;
export const MAIN_WIDTH = 507;

const TITLE_STYLE = { fontFamily: 'heading', fontSize: 28, bold: true, color: 'accent1' };

/** The steps every cover slide gives. */
export const COVER_STEPS = [
  'Each slide walks through one task.',
  'The steps on the right say what to try. Try them on the examples on the left.',
  'This deck is a practice copy, so you can change anything in it. To keep it, use **File › Save As**.',
  'More guides are under **Help** in the top-right corner of the window.',
];

export function guideKit() {
  const steps = [];
  const run = (command, args) => steps.push({ command, args });
  const update = (slide, id, props) => run('object.update', { slide, id, props });
  const add = (slide, object) => run('object.add', { slide, object });
  let last;

  /**
   * A slide on the Title, Text and Sidebar layout. `text` fills the text box, which is cut to
   * `textHeight` so that examples fit below it; `steps` fill the sidebar under the heading `head`,
   * and `note` follows them. Returns where examples can start.
   */
  const page = (id, { heading, text, textHeight = 80, head = 'Try it', steps: list, note }) => {
    run('slide.add', { id, layout: 'titleSidebar', ...(last ? { after: last } : {}) });
    last = id;
    update(id, `${id}-title`, { content: heading, style: TITLE_STYLE });
    update(id, `${id}-text`, { content: text, height: textHeight });
    const sidebar = [`**${head}**`, list.map((step, i) => `${i + 1}. ${step}`).join('\n'), ...(note ? [note] : [])];
    update(id, `${id}-sidebar`, { content: sidebar.join('\n') });
    return TEXT_TOP + textHeight + 16;
  };

  /**
   * A child slide of `parent` (a build step), placed after the last slide added. It shows the
   * parent's title and text, and its own sidebar in place of the parent's: `steps` under `head`,
   * then `note`.
   */
  const childPage = (id, parent, { head = 'Try it', steps: list, note }) => {
    run('slide.add', { id, parent, layout: 'titleSidebar', after: last });
    last = id;
    run('object.delete', { slide: id, ids: [`${id}-title`, `${id}-text`] });
    run('slide.hideInherited', { slide: id, ids: [`${parent}-sidebar`], hidden: true });
    const sidebar = [`**${head}**`, list.map((step, i) => `${i + 1}. ${step}`).join('\n'), ...(note ? [note] : [])];
    update(id, `${id}-sidebar`, { content: sidebar.join('\n') });
  };

  /** The first slide: what the guide covers, and how to use it. */
  const cover = (heading, text, textHeight = 120) => page('cover', { heading, text, textHeight, head: 'How to use this guide', steps: COVER_STEPS });

  /** A text box to click and change: a white card with a thin border. */
  const example = (slide, id, y, content, { height = 60, width = MAIN_WIDTH, x = LEFT, ...more } = {}) =>
    add(slide, {
      type: 'text',
      id,
      name: 'Example',
      x,
      y,
      width,
      height,
      stroke: { color: 'muted', width: 1 },
      padding: { top: 12, right: 14, bottom: 12, left: 14 },
      style: { fontSize: 20, lineHeight: 1.4 },
      content,
      ...more,
    });

  /** The last slide: a table of tasks and how to do them. */
  const quickRef = (rows, { height = 40 + 30 * rows.length, firstWidth = 300 } = {}) => {
    run('slide.add', { id: 'keys', layout: 'title', after: last });
    last = 'keys';
    update('keys', 'keys-title', { content: 'Quick reference', style: TITLE_STYLE });
    add('keys', {
      type: 'table',
      id: 'keys-table',
      name: 'Quick reference',
      x: LEFT,
      y: BODY_TOP,
      width: 864,
      height,
      columns: [{ width: firstWidth }, { width: 864 - firstWidth }],
      data: [['To do this', 'Do this'], ...rows],
      style: { fontSize: 16, headerRow: true, borders: 'horizontal' },
    });
  };

  return { steps, run, update, add, page, childPage, cover, example, quickRef };
}
