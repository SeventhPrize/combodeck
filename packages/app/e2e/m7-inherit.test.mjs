// M7 end-to-end: a master slide with a slide number and a placeholder, slides on it, a build step,
// locked inherited objects, hiding inherited objects, the show and PDF/handout export skipping the
// master, detach and deleting a parent.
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
  await ctx?.page.getByRole('switch', { name: 'AutoSave' }).check().catch(() => {});
  await ctx?.close();
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, zoom: s.zoom, current: s.currentSlideId };
  });
const slideById = async (id) => (await doc()).slides.find((s) => s.id === id);
const run = (id) => ctx.page.evaluate((c) => window.__combodeckDebug.runAppCommand(c), id);
const exec = (id, args) => ctx.page.evaluate(([c, a]) => window.__combodeckDebug.session.execute(c, a), [id, args]);
const canvas = () => ctx.page.getByTestId('slide-canvas');
const kb = () => ctx.page.keyboard;
const readSlide = async (id) => JSON.parse(await readFile(join(ctx.deck, 'slides', `${id}.json`), 'utf8'));

async function screen(x, y) {
  const box = await canvas().boundingBox();
  const k = (96 / 72) * (await state()).zoom;
  return { x: box.x + x * k, y: box.y + y * k };
}
async function clickAt(x, y) {
  const p = await screen(x, y);
  await ctx.page.mouse.click(p.x, p.y);
}
const current = async () => (await state()).current;

let master;
let first;
let step;

test('a master slide is hidden, badged, and holds a slide number and a placeholder', async () => {
  await ctx.page.locator('.sidebar .thumb').first().click(); // "title"
  // A master is a hidden slide (decision 0034): New Slide, then Hide.
  await ctx.page.locator('.ribbon [role=tab]', { hasText: 'Home' }).click();
  await ctx.page.locator('button[data-command="slide.new"]').click();
  master = await eventually(async () => { const c = await current(); return c !== 'title' && c; }, { message: 'new slide' });
  await ctx.page.locator('button[data-command="slide.toggleHidden"]').click();
  await eventually(async () => (await slideById(master)).hidden === true, { message: 'hidden' });
  assert.notEqual(master, 'title');
  assert.equal((await slideById(master)).hidden, true);
  const thumb = ctx.page.locator(`.sidebar .thumb[data-slide-id="${master}"]`);
  assert.match((await thumb.getAttribute('class')) ?? '', /hidden-slide/);
  assert.equal(await thumb.locator('.thumb-badge').textContent(), 'Hidden');
  await eventually(async () => (await ctx.page.locator('.status').textContent()).includes('(hidden)'), { message: 'status shows hidden' });

  // Slide number: a footer text box holding a field.
  await run('insert.slideNumber');
  const number = (await slideById(master)).objects.at(-1);
  assert.equal(number.content.content[0].content[0].type, 'field');
  // A title placeholder, its prompt set in the format panel.
  await exec('object.add', { slide: master, object: { type: 'text', id: 'title-ph', x: 60, y: 40, width: 600, height: 60, autoHeight: false, content: '' } });
  await clickAt(300, 70);
  await eventually(async () => (await state()).selection.join() === 'title-ph', { message: 'placeholder selected' });
  const prompt = ctx.page.getByLabel('Placeholder prompt');
  await prompt.fill('Click to add title');
  await prompt.press('Enter');
  await eventually(async () => (await slideById(master)).objects.find((o) => o.id === 'title-ph').placeholder === 'Click to add title');
  // The editor shows the prompt; the show and exports would not.
  await eventually(async () => (await canvas().locator('.cd-placeholder').textContent()) === 'Click to add title');
});

test('New Slide after a master inherits from it; inherited objects are locked', async () => {
  await ctx.page.locator('.ribbon [role=tab]', { hasText: 'Home' }).click();
  await ctx.page.locator('button[data-command="slide.new"]').click();
  first = await current();
  assert.equal((await slideById(first)).parent, master);
  const inherited = canvas().locator('.cd-inherited');
  await eventually(async () => (await inherited.locator('.cd-placeholder').count()) === 1, { message: 'inherited placeholder prompt' });
  // Slide numbers count visible frames: title is 1, this slide 2.
  assert.equal(await inherited.locator('[data-field="slideNumber"]').textContent(), '2');
  // The thumbnail draws the inherited objects too, indented under nothing (the master is a root).
  assert.equal(await ctx.page.locator(`.sidebar .thumb[data-slide-id="${first}"] .cd-inherited [data-field="slideNumber"]`).textContent(), '2');
  // Clicking an inherited object (the slide number) selects nothing.
  const numberBox = (await slideById(master)).objects.find((o) => o.id !== 'title-ph');
  await clickAt(numberBox.x + numberBox.width - 5, numberBox.y + numberBox.height - 5);
  assert.deepEqual((await state()).selection, []);
});

test('clicking an inherited placeholder fills it in on the slide', async () => {
  // Left empty, the copy goes and the placeholder comes back.
  await clickAt(300, 70);
  await eventually(async () => (await state()).editingId, { message: 'editing' });
  await clickAt(20, 520);
  await eventually(async () => (await state()).editingId === null);
  assert.deepEqual((await slideById(first)).objects, []);
  assert.ok(!(await slideById(first)).hide?.length, 'placeholder shown again');
  await eventually(async () => (await canvas().locator('.cd-placeholder').count()) === 1, { message: 'prompt back' });
  // Typed into, it stays.
  await clickAt(300, 70);
  const editing = await eventually(async () => (await state()).editingId, { message: 'editing the filled placeholder' });
  assert.notEqual(editing, 'title-ph');
  await kb().type('Results'); // at once: keys that beat the editor's focus still arrive
  await kb().press('Escape');
  await eventually(async () => (await state()).editingId === null);
  const slide = await slideById(first);
  assert.deepEqual(slide.hide, ['title-ph']);
  const own = slide.objects.find((o) => o.id === editing);
  assert.equal(own.placeholder, undefined);
  assert.equal(own.x, 60);
  assert.equal(own.content.content[0].content[0].text, 'Results');
  assert.equal(await canvas().locator('.cd-placeholder').count(), 0);
  // On disk (AutoSave).
  await eventually(async () => (await readSlide(first)).hide?.[0] === 'title-ph', { message: 'saved', timeout: 8000 });
});

test('a child slide is a build step: same number, indented, its own objects on top', async () => {
  await canvas().focus();
  await kb().press('Control+Shift+T');
  await eventually(async () => (await current()) !== first);
  step = await current();
  assert.equal((await slideById(step)).parent, first);
  const inherited = canvas().locator('.cd-inherited');
  await eventually(async () => (await inherited.locator('[data-field="slideNumber"]').textContent()) === '2', { message: 'build step shares number 2' });
  assert.match(await inherited.textContent(), /Results/);
  const thumb = ctx.page.locator(`.sidebar .thumb[data-slide-id="${step}"]`);
  assert.match((await thumb.getAttribute('class')) ?? '', /child/);
  const pad = async (id) => Number.parseFloat(await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).locator('..').evaluate((el) => getComputedStyle(el).paddingLeft));
  assert.ok((await pad(step)) > (await pad(first)), 'the step is indented further than its parent');
  // Hide an inherited object from Layers, which lists the parent slide's objects (panel review).
  await clickAt(20, 520);
  await ctx.page.locator('.properties').getByRole('tab', { name: 'Layers' }).click();
  const results = ctx.page.getByTestId('parent-layers').locator('.layer-row', { hasText: 'Results' });
  await results.getByRole('button', { name: 'Hide on this slide' }).click();
  await eventually(async () => (await slideById(step)).hide?.length === 1, { message: 'hidden on the step' });
  await eventually(async () => !/Results/.test((await inherited.textContent()) ?? ''), { message: 'Results no longer drawn' });
  await results.getByRole('button', { name: 'Show on this slide' }).click();
  await eventually(async () => !(await slideById(step)).hide?.length, { message: 'shown again' });
  await ctx.page.locator('.properties').getByRole('tab', { name: 'Format' }).click();
  if (process.env.COMBODECK_E2E_SHOTS) await ctx.page.screenshot({ path: join(process.env.COMBODECK_E2E_SHOTS, 'm7.png') });
});

test('the show and exports skip the master; the handout keeps the last build step', async () => {
  const deck = await doc();
  const visible = deck.slides.filter((s) => !s.hidden).length;
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('show.fromStart'));
  const counter = ctx.page.getByTestId('presenter-counter');
  await eventually(async () => (await counter.textContent()).trim() === `1 / ${visible}`, { message: 'show counts visible slides' });
  await kb().press('Escape');
  await eventually(async () => (await ctx.page.getByTestId('presenter').count()) === 0);

  const out = join(ctx.deck, '..', 'm7.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const pages = await measurePdf(out);
  assert.equal(pages.length, visible);
  const iFirst = deck.slides.filter((s) => !s.hidden).findIndex((s) => s.id === first);
  assert.match(pages[iFirst].text, /Results/);
  assert.doesNotMatch(pages[iFirst].text, /Click to add title/, 'placeholder prompts are not exported');
  assert.match(pages[iFirst + 1].text, /Results/, 'the build step is flattened');

  const handout = join(ctx.deck, '..', 'm7-handout.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p, true), handout);
  assert.equal((await measurePdf(handout)).length, visible - 1);
});

test('Hide Slide toggles; Detach keeps the look; deleting a master keeps its children', async () => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${step}"]`).click();
  await run('slide.toggleHidden');
  assert.equal((await slideById(step)).hidden, true);
  await run('slide.toggleHidden');
  assert.ok(!(await slideById(step)).hidden);

  const shownBefore = await canvas().locator('.cd-slide [data-object-id]').count();
  await run('slide.detach');
  const detached = await slideById(step);
  assert.equal(detached.parent, undefined);
  assert.equal(detached.objects.length, 2, 'the slide number and the filled title copied in');
  assert.equal(await canvas().locator('.cd-inherited').count(), 0);
  assert.equal(await canvas().locator('.cd-slide [data-object-id]').count(), shownBefore);
  await run('edit.undo');
  assert.equal((await slideById(step)).parent, first);

  // Delete the master: the slide on it keeps the slide number as its own object.
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${master}"]`).click();
  await run('slide.delete');
  const orphan = await slideById(first);
  assert.equal(orphan.parent, undefined);
  assert.ok(orphan.objects.some((o) => o.content?.content?.[0]?.content?.[0]?.type === 'field'), 'slide number copied in');
  assert.ok(!orphan.objects.some((o) => o.placeholder), 'the hidden placeholder is not copied');
  assert.equal((await slideById(step)).parent, first);
});
