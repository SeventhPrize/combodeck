// M17 end-to-end: Markdown structures and speaker notes. Markdown pasted on a slide makes a table,
// a code listing and a styled block from a pipe table, a fence and a callout; pasted into a text box,
// its leading text goes in the box and the structures go below it. Each slide has speaker notes,
// typed in the pane under the slide, and a notes PDF prints them under each slide.
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

const MD = `| Method | Error |
|:--|--:|
| SGD | $0.12$ |
| Adam | $0.10$ |

\`\`\`python
print("hi")
\`\`\`

> [!theorem] Main result
> The error is at most $\\varepsilon$.`;

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck, {}, { notes: true });
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, current: s.currentSlideId, showNotes: s.showNotes };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const kb = () => ctx.page.keyboard;
const canvas = () => ctx.page.getByTestId('slide-canvas');
const slideOf = async (id) => (await doc()).slides.find((s) => s.id === id);
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const editorFocused = () =>
  eventually(() => ctx.page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), { message: 'editor focused' });

async function writeClipboard(text) {
  return eventually(async () => {
    await ctx.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text);
    return (await ctx.app.evaluate(({ clipboard }) => clipboard.readText())) === text;
  }, { message: 'clipboard written' }).then(() => true, () => false);
}

test('Markdown pasted on a slide makes a table, a code listing and a styled block', async (t) => {
  await exec('slide.add', { id: 'md1' });
  await go('md1');
  if (!(await writeClipboard(MD))) return t.skip('the system clipboard is not available');
  await canvas().click({ position: { x: 5, y: 5 } });
  await kb().press('Control+V');
  await eventually(async () => (await slideOf('md1')).objects.length === 3, { message: 'three objects pasted' });
  const [table, code, block] = (await slideOf('md1')).objects;
  assert.equal(table.type, 'table');
  assert.deepEqual(table.columns.map((c) => c.align), ['left', 'right']);
  assert.equal(table.rows.length, 3);
  assert.equal(code.type, 'code');
  assert.equal(code.language, 'python');
  assert.equal(code.source, 'print("hi")');
  assert.equal(block.type, 'text');
  assert.equal(block.block.kind, 'theorem');
  assert.equal(block.block.title, 'Main result');
  assert.ok(table.y < code.y && code.y < block.y, 'stacked down the slide');
  assert.deepEqual((await state()).selection, [table.id, code.id, block.id]);
  await eventually(async () => (await canvas().locator('.cd-block-head').first().textContent())?.includes('Main result'), { message: 'block heading drawn' });
});

test('pasted into a text box, the leading text stays and the structures go below', async (t) => {
  await exec('slide.add', { id: 'md2' });
  await exec('object.add', { slide: 'md2', object: { type: 'text', id: 'box', x: 60, y: 40, width: 500, height: 40, autoHeight: false, content: 'Start: ' } });
  await go('md2');
  if (!(await writeClipboard(`Some **bold** words\n\n${MD}`))) return t.skip('the system clipboard is not available');
  await canvas().locator('[data-object-id="box"]').dblclick();
  await eventually(async () => (await state()).editingId === 'box', { message: 'editing' });
  await editorFocused();
  await kb().press('Control+End');
  await kb().press('Control+V');
  await eventually(async () => (await slideOf('md2')).objects.length === 4, { message: 'structures added' });
  await kb().press('Escape');
  const [box, table] = (await slideOf('md2')).objects;
  const text = box.content.content.map((p) => (p.content ?? []).map((n) => n.text ?? '').join('')).join('\n');
  assert.match(text, /^Start: Some bold words/);
  assert.ok(box.content.content.some((p) => (p.content ?? []).some((n) => n.marks?.some((m) => m.type === 'bold'))), 'Markdown in the lead');
  assert.equal(table.type, 'table');
  assert.ok(table.y >= 80, 'below the box');
  assert.equal(table.x, 60);
});

test('speaker notes are typed under the slide and kept per slide', async () => {
  await go('md1');
  const pane = ctx.page.getByTestId('notes-pane');
  await pane.locator('.ProseMirror').click();
  await editorFocused();
  await kb().type('Stress the $\\varepsilon$ bound. ');
  await eventually(async () => JSON.stringify((await slideOf('md1')).notes ?? {}).includes('"inlineMath"'), { message: 'notes saved with math' });
  await eventually(async () => (await pane.locator('mjx-container').count()) === 1, { message: 'math drawn in the notes' });

  // Another slide has its own (empty) notes; coming back shows these again.
  await go('md2');
  await eventually(async () => (await pane.locator('.notes-hint').count()) === 1, { message: 'empty notes' });
  await go('md1');
  await eventually(async () => (await pane.locator('.ProseMirror').textContent())?.includes('Stress the'), { message: 'notes back' });

  // Undo removes the typing as one step.
  await canvas().click({ position: { x: 5, y: 5 } });
  await kb().press('Control+Z');
  await eventually(async () => (await slideOf('md1')).notes === undefined, { message: 'undone' });
  await kb().press('Control+Y');
  await eventually(async () => (await slideOf('md1')).notes !== undefined, { message: 'redone' });

  // View › Notes hides and shows the pane.
  await ctx.page.getByRole('tab', { name: 'View', exact: true }).click();
  await ctx.page.locator('[data-command="view.notes"]').click();
  await eventually(async () => (await ctx.page.getByTestId('notes-pane').count()) === 0, { message: 'hidden' });
  await ctx.page.locator('[data-command="view.notes"]').click();
  await eventually(async () => (await ctx.page.getByTestId('notes-pane').count()) === 1, { message: 'shown' });
});

test('a notes PDF prints each slide with its notes below', async () => {
  await exec('slide.setNotes', { id: 'md2', notes: 'Remember to **pause** here.' });
  const deck = await doc();
  const out = join(ctx.deck, '..', 'm17-notes.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p, false, true), out);
  const pages = await measurePdf(out);
  assert.equal(pages.length, deck.slides.filter((s) => !s.hidden).length);
  for (const p of pages) {
    assert.ok(Math.abs(p.width - deck.slideSize.width) < 0.5);
    assert.ok(Math.abs(p.height - 2 * deck.slideSize.height) < 0.5, 'twice as tall');
  }
  const i = deck.slides.filter((s) => !s.hidden).findIndex((s) => s.id === 'md2');
  assert.match(pages[i].text, /Remember to\s*pause\s*here/);
});
