// M3 end-to-end: text boxes with Markdown input rules and inline math, ribbon formatting, macros,
// and text + vector math in the PDF.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

let ctx;
before(async () => {
  ctx = await launchOnDemo();
  await eventually(async () => (await ctx.page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
});
after(async () => {
  await ctx?.close();
});

const readSlide = async (id) => JSON.parse(await readFile(join(ctx.deck, 'slides', `${id}.json`), 'utf8'));
const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () => ctx.page.evaluate(() => {
  const s = window.__combodeckDebug.state();
  return { selection: s.selection, editingId: s.editingId, undoLabel: s.undoLabel };
});
const canvasBox = () => ctx.page.getByTestId('slide-canvas').boundingBox();
const zoom = () => ctx.page.evaluate(() => window.__combodeckDebug.state().zoom);
const currentSlide = () => ctx.page.getByTestId('slide-canvas').getAttribute('data-slide-id');
const objectsOn = async (slideId) => (await doc()).slides.find((s) => s.id === slideId).objects;
const cmd = (id) => ctx.page.locator(`[data-command="${id}"]`).click();
const tab = (name) => ctx.page.getByRole('tab', { name }).click();
/** Wait until the text editor has mounted and has the focus. */
const editorFocused = () => ctx.page.locator('.ProseMirror.ProseMirror-focused').waitFor();

async function screen(x, y) {
  const box = await canvasBox();
  const k = (96 / 72) * (await zoom());
  return { x: box.x + x * k, y: box.y + y * k };
}

/** All nodes of a rich-text doc, depth first. */
function nodes(n, out = []) {
  out.push(n);
  for (const c of n.content ?? []) nodes(c, out);
  return out;
}

let slide;
let boxId;

test('types bullets, inline math and bold with Markdown input rules', async () => {
  await tab('Home');
  await cmd('slide.new');
  slide = await currentSlide();
  await tab('Draw');
  await cmd('insert.text');
  const at = await screen(72, 72);
  await ctx.page.mouse.click(at.x, at.y);
  await editorFocused();
  const kb = ctx.page.keyboard;
  await kb.type('- First point with $x^2$ and more');
  await kb.press('Enter');
  await kb.type('Second **bold** point');
  await kb.press('Enter');
  await kb.type('Uses a macro: $\\R^n$ ');
  await kb.press('Escape');
  const s = await state();
  assert.equal(s.editingId, null);
  const [box] = await objectsOn(slide);
  boxId = box.id;
  assert.deepEqual(s.selection, [box.id]);
  assert.equal(s.undoLabel, 'Edit text');
  assert.equal(box.type, 'text');
  assert.equal(box.content.content[0].type, 'bulletList');
  assert.equal(box.content.content[0].content.length, 3);
  const all = nodes(box.content);
  assert.deepEqual(
    all.filter((n) => n.type === 'inlineMath').map((n) => n.attrs.latex),
    ['x^2', '\\R^n'],
  );
  assert.ok(all.some((n) => n.type === 'text' && n.text === 'bold' && n.marks?.[0]?.type === 'bold'));
  // Math is drawn by MathJax (the macro resolved, no error).
  const rendered = ctx.page.locator(`[data-testid=slide-canvas] [data-object-id="${box.id}"] .cd-math[data-rendered="true"]`);
  await eventually(async () => (await rendered.count()) === 2, { message: 'math rendered' });
  assert.equal(await ctx.page.locator(`[data-testid=slide-canvas] [data-object-id="${box.id}"] .cd-math.error`).count(), 0);
  // New text boxes keep the size drawn; with Fit set to resize the box, the stored height follows
  // the text (three lines at 20pt × 1.2 + insets).
  assert.equal(box.autoHeight, false);
  await ctx.page.getByLabel('Fit', { exact: true }).selectOption('grow');
  await eventually(async () => {
    const [b] = await objectsOn(slide);
    return b.height > 3 * 24 && b.height < 3 * 24 + 20;
  }, { message: 'auto height' });
  await eventually(async () => (await readSlide(slide)).objects[0]?.content.content[0].content.length === 3, { message: 'saved' });
});

test('formats whole boxes from the ribbon and the edited selection while editing', async () => {
  await tab('Home');
  await cmd('format.numbering');
  let [box] = await objectsOn(slide);
  assert.equal(box.content.content[0].type, 'orderedList');
  await cmd('format.bold');
  [box] = await objectsOn(slide);
  assert.equal(box.style.bold, true);
  assert.equal(await ctx.page.locator('[data-command="format.bold"]').getAttribute('aria-pressed'), 'true');
  await cmd('format.bold');
  const size = ctx.page.getByLabel('Font size', { exact: true });
  await size.fill('28');
  await size.press('Enter');
  [box] = await objectsOn(slide);
  assert.equal(box.style.bold, false);
  assert.equal(box.style.fontSize, 28);
  // List indent from the format panel, in points.
  const indent = ctx.page.getByRole('textbox', { name: 'Indent', exact: true });
  await indent.fill('36');
  await indent.press('Enter');
  [box] = await objectsOn(slide);
  assert.equal(box.content.content[0].attrs.indent, 36);
  assert.match(
    await ctx.page.locator(`[data-testid=slide-canvas] [data-object-id="${boxId}"] ol`).getAttribute('style'),
    /--cd-indent:\s*36pt/,
  );

  // Click into the selected box to edit; select all, italicize from the ribbon.
  const at = await screen(100, 80);
  await ctx.page.mouse.click(at.x, at.y);
  await eventually(async () => (await state()).editingId === boxId, { message: 'editing again' });
  await editorFocused();
  await ctx.page.keyboard.press('Control+A');
  await cmd('format.italic');
  await eventually(async () => {
    const [b] = await objectsOn(slide);
    return nodes(b.content).filter((n) => n.type === 'text').every((n) => n.marks?.some((m) => m.type === 'italic'));
  }, { message: 'italic runs' });
  assert.equal((await state()).editingId, boxId, 'still editing after a ribbon click');
  await ctx.page.keyboard.press('Escape');
  // The whole editing session is one undo step.
  await ctx.page.keyboard.press('Control+Z');
  const [b] = await objectsOn(slide);
  assert.ok(!nodes(b.content).some((n) => n.marks?.some((m) => m.type === 'italic')));
});

test('inserts an equation from the ribbon and edits macros', async () => {
  await tab('Insert');
  await cmd('insert.equation');
  const source = ctx.page.getByLabel('TeX source');
  await source.waitFor();
  await source.fill('\\frac{a}{b} + \\E[X]');
  await source.press('Enter');
  // Enter commits the source and closes the field; leave the box only after that (slow machines).
  await source.waitFor({ state: 'hidden' });
  await ctx.page.keyboard.press('Escape');
  const objects = await objectsOn(slide);
  assert.equal(objects.length, 2);
  const eq = objects[1];
  assert.deepEqual(
    nodes(eq.content).filter((n) => n.type === 'inlineMath').map((n) => n.attrs.latex),
    ['\\frac{a}{b} + \\E[X]'],
  );
  // An empty text box made by clicking and leaving is removed.
  await tab('Draw');
  await cmd('insert.text');
  const at = await screen(600, 400);
  await ctx.page.mouse.click(at.x, at.y);
  await ctx.page.keyboard.press('Escape');
  assert.equal((await objectsOn(slide)).length, 2);

  // Redefine \E; equations re-render with it.
  await tab('Insert');
  await cmd('design.macros');
  const macros = ctx.page.getByRole('textbox', { name: 'Macros' });
  const text = await macros.inputValue();
  assert.match(text, /\\E = \\mathbb\{E\}/);
  await macros.fill(text.replace('\\E = \\mathbb{E}', '\\E = \\operatorname{E}'));
  await ctx.page.getByRole('button', { name: 'OK' }).click();
  assert.equal((await doc()).macros.E, '\\operatorname{E}');
  const math = ctx.page.locator(`[data-testid=slide-canvas] [data-object-id="${eq.id}"] .cd-math[data-rendered="true"]`);
  await eventually(async () => (await math.count()) === 1, { message: 'equation re-rendered' });
});

test('exports text as text and math as vector paths, fonts embedded', async () => {
  const out = join(ctx.deck, '..', 'text.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const pages = await measurePdf(out);
  const ours = pages[(await doc()).slides.findIndex((s) => s.id === slide)];
  assert.match(ours.text, /First point with/);
  assert.match(ours.text, /Second/);
  assert.equal(ours.images, 0, 'no raster images');
  assert.ok(ours.fills > 10, `math glyphs are filled paths (${ours.fills})`);
  assert.ok(ours.fonts.length > 0 && ours.fonts.every((f) => f.embedded), JSON.stringify(ours.fonts));
  // The demo's math slide has its equations too.
  const mathPage = pages[(await doc()).slides.findIndex((s) => s.id === 'math')];
  assert.match(mathPage.text, /Least squares/);
  assert.ok(mathPage.fills > 20, `math slide paths (${mathPage.fills})`);
  if (process.env.COMBODECK_E2E_SHOTS) {
    await ctx.page.screenshot({ path: join(process.env.COMBODECK_E2E_SHOTS, 'm3.png') });
    await ctx.page.locator('.sidebar button.thumb[data-slide-id="math"]').click();
    await ctx.page.waitForTimeout(500);
    await ctx.page.screenshot({ path: join(process.env.COMBODECK_E2E_SHOTS, 'm3-math.png') });
  }
});
