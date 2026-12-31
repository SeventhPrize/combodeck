// M8 end-to-end: insert a table from the grid picker, type in cells with Tab, merge and split,
// booktabs and decimal alignment, a live table that follows a CSV (never blank when the file goes
// away), and PDF export of both.
import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

let ctx;
before(async () => {
  ctx = await launchOnDemo();
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await ctx.page.locator('.sidebar .thumb').first().click();
});
after(async () => {
  await ctx?.close();
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, cell: s.cell, current: s.currentSlideId, undoLabel: s.undoLabel };
  });
const run = (id) => ctx.page.evaluate((c) => window.__combodeckDebug.runAppCommand(c), id);
const kb = () => ctx.page.keyboard;
const canvas = () => ctx.page.getByTestId('slide-canvas');
const objectById = async (id) => (await doc()).slides.find((s) => s.id === 'title').objects.find((o) => o.id === id);
/** Plain text of a rich-text doc (math as its TeX). */
const text = (node) => (node.type === 'text' ? node.text : node.type === 'inlineMath' ? `$${node.attrs.latex}$` : (node.content ?? []).map(text).join(''));
const cellText = (t, r, c) => (t.rows[r].cells[c] ? text(t.rows[r].cells[c].content) : null);
const grid = (t) => t.rows.map((row, r) => row.cells.map((_, c) => cellText(t, r, c)));

let tableId;

test('Insert › Table picks the size from a grid; the Table tab appears', async () => {
  await ctx.page.locator('.ribbon [role=tab]', { hasText: 'Insert' }).click();
  await ctx.page.locator('button[data-command="insert.table"]').click();
  await ctx.page.locator('.table-picker-grid button[data-size="3x2"]').hover();
  assert.equal(await ctx.page.locator('.table-picker-label').textContent(), '2 × 3 table');
  await ctx.page.locator('.table-picker-grid button[data-size="3x2"]').click();
  const s = await state();
  tableId = s.selection[0];
  const t = await objectById(tableId);
  assert.equal(t.type, 'table');
  assert.equal(t.rows.length, 3);
  assert.equal(t.columns.length, 2);
  assert.ok(Math.abs(t.width - t.columns.reduce((a, c) => a + c.width, 0)) < 1e-6);
  assert.deepEqual(s.cell, { row: 0, col: 0, row2: 0, col2: 0 });
  assert.equal(await ctx.page.locator('.ribbon [role=tab].contextual', { hasText: 'Table' }).count(), 1);
});

test('typing fills cells; Tab moves on and adds a row past the end', async () => {
  await canvas().focus();
  await kb().press('Enter');
  await eventually(async () => (await state()).editingId === tableId, { message: 'editing the table' });
  await eventually(async () => (await ctx.page.locator('.cd-table td [contenteditable=true]').count()) === 1, { message: 'cell editor' });
  for (const [i, value] of ['Method', 'Acc', 'ours', '0.91', 'base', '12.5'].entries()) {
    if (i > 0) await kb().press('Tab');
    await kb().type(value);
  }
  await eventually(async () => cellText(await objectById(tableId), 2, 1) === '12.5', { message: 'last cell typed' });
  await kb().press('Tab'); // past the end: a new row
  await eventually(async () => (await objectById(tableId)).rows.length === 4, { message: 'row added' });
  await kb().type('$x^2$ ');
  await kb().press('Escape');
  await eventually(async () => (await state()).editingId === null);
  const t = await objectById(tableId);
  assert.deepEqual(grid(t).slice(0, 3), [
    ['Method', 'Acc'],
    ['ours', '0.91'],
    ['base', '12.5'],
  ]);
  assert.equal(t.rows[3].cells[0].content.content[0].content[0].type, 'inlineMath');
  // Cell math renders.
  await eventually(async () => (await canvas().locator('.cd-table td[data-row="3"] svg').count()) > 0, { message: 'math in a cell' });
});

test('merge and split cells; undo restores them', async () => {
  // Select the bottom row: click its first cell, Shift+click the second.
  const a = canvas().locator('.cd-table td[data-row="3"][data-col="0"]');
  const b = canvas().locator('.cd-table td[data-row="3"][data-col="1"]');
  await a.click();
  await b.click({ modifiers: ['Shift'] });
  await eventually(async () => JSON.stringify((await state()).cell) === JSON.stringify({ row: 3, col: 0, row2: 3, col2: 1 }), { message: 'range' });
  await ctx.page.locator('.ribbon [role=tab]', { hasText: 'Table' }).click();
  await ctx.page.locator('button[data-command="table.mergeCells"]').click();
  let t = await objectById(tableId);
  assert.equal(t.rows[3].cells[0].colSpan, 2);
  assert.equal(t.rows[3].cells[1], null);
  assert.equal(await canvas().locator('.cd-table td[data-row="3"]').count(), 1);
  await ctx.page.locator('button[data-command="table.splitCell"]').click();
  t = await objectById(tableId);
  assert.equal(t.rows[3].cells[0].colSpan, undefined);
  assert.notEqual(t.rows[3].cells[1], null);
  await run('edit.undo');
  assert.equal((await objectById(tableId)).rows[3].cells[0].colSpan, 2);
  await run('edit.undo');
  assert.equal((await objectById(tableId)).rows[3].cells[1].content !== undefined, true);
});

test('booktabs, header row toggle and decimal alignment', async () => {
  // Borders are in Table › Lines ▾.
  await ctx.page.locator('button[data-command="table.lines"]').click();
  await ctx.page.getByLabel('Table borders').selectOption('booktabs');
  await ctx.page.locator('button[data-command="table.lines"]').click();
  assert.equal((await objectById(tableId)).style.borders, 'booktabs');
  const header = ctx.page.locator('button[data-command="table.headerRow"]');
  assert.equal(await header.getAttribute('aria-pressed'), 'true');
  await header.click();
  assert.equal((await objectById(tableId)).style.headerRow, false);
  await header.click();
  assert.equal((await objectById(tableId)).style.headerRow, true);
  // Decimal-align the second column.
  await canvas().locator('.cd-table td[data-row="1"][data-col="1"]').click();
  await ctx.page.locator('button[data-command="table.alignDecimal"]').click();
  assert.equal((await objectById(tableId)).columns[1].align, 'decimal');
  // The click put the caret in the cell; leave it so every cell shows its rendering.
  await kb().press('Escape');
  await eventually(async () => (await state()).editingId === null, { message: 'stopped editing' });
  // 0.91 and 12.5 line up on their points: the decimal spans start at the same x.
  const xs = await canvas()
    .locator('.cd-table td[data-col="1"] .cd-dec')
    .evaluateAll((els) => els.map((e) => e.firstElementChild.getBoundingClientRect().right));
  assert.ok(xs.length >= 2, 'decimal spans');
  assert.ok(Math.abs(xs[0] - xs[1]) < 1, `integer parts end at the same x (${xs})`);
});

let csv;
let liveId;

test('a live table follows its CSV; settings are keyed by column name', async () => {
  csv = join(ctx.deck, '..', 'results.csv');
  await writeFile(csv, 'method,acc,acc_std\nours,0.912,0.013\nbase,0.851,0.021\n');
  await ctx.page.evaluate((p) => window.__combodeckDebug.insertLiveTable(p), csv);
  liveId = (await state()).selection[0];
  let t = await objectById(liveId);
  assert.equal(t.live.path, '../results.csv');
  assert.deepEqual(grid(t), [
    ['method', 'acc', 'acc_std'],
    ['ours', '0.912', '0.013'],
    ['base', '0.851', '0.021'],
  ]);
  // Settings, edited as JSON in the Properties panel: acc as mean ± std, best in bold.
  const settings = ctx.page.getByLabel('Live table settings');
  await settings.fill(
    JSON.stringify({
      path: '../results.csv',
      columns: [
        { name: 'method', label: 'Method' },
        { name: 'acc', label: 'Accuracy', std: 'acc_std', best: 'max', align: 'decimal' },
      ],
    }),
  );
  await settings.blur();
  await eventually(async () => (await objectById(liveId)).columns.length === 2, { message: 'columns from the settings' });
  t = await objectById(liveId);
  assert.deepEqual(grid(t)[0], ['Method', 'Accuracy']);
  assert.equal(cellText(t, 1, 1), '0.912 ± 0.013');
  const marks = t.rows[1].cells[1].content.content[0].content[0].marks ?? [];
  assert.ok(marks.some((m) => m.type === 'bold'), 'best value is bold');

  // The file grows: the table follows, as an undoable step.
  await writeFile(csv, 'method,acc,acc_std\nours,0.912,0.013\nbase,0.851,0.021\nnew,0.95,0.01\n');
  await eventually(async () => (await objectById(liveId)).rows.length === 4, { timeout: 8000, message: 'refreshed from the file' });
  assert.equal((await state()).undoLabel, 'Refresh table');
  t = await objectById(liveId);
  assert.ok((t.rows[3].cells[1].content.content[0].content[0].marks ?? []).some((m) => m.type === 'bold'), 'new best is bold');
  assert.ok(!(t.rows[1].cells[1].content.content[0].content[0].marks ?? []).some((m) => m.type === 'bold'), 'old best no longer bold');
});

test('a missing CSV keeps the rows and shows a badge; the rows are saved in the slide file', async () => {
  await rm(csv);
  await eventually(async () => (await ctx.page.getByTestId('table-status').textContent()).toLowerCase().includes('missing'), {
    timeout: 8000,
    message: 'missing status',
  });
  assert.equal((await objectById(liveId)).rows.length, 4);
  assert.equal(await canvas().locator(`[data-object-id="${liveId}"] .cd-picture-badge`).textContent(), 'Missing');
  await eventually(async () => {
    const saved = JSON.parse(await readFile(join(ctx.deck, 'slides', 'title.json'), 'utf8'));
    return saved.objects.find((o) => o.id === liveId)?.rows.length === 4;
  }, { message: 'autosaved rows' });
});

test('tables export to PDF with their text and math', async () => {
  const out = join(ctx.deck, '..', 'tables.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const pages = await measurePdf(out);
  const first = pages[0].text;
  for (const s of ['Method', 'Acc', 'ours', 'Accuracy', 'new']) assert.ok(first.includes(s), `PDF page 1 has "${s}"`);
});
