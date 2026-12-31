// M28 end-to-end: starter layouts from the New Slide menu (empty boxes with prompts that fill in
// when typed into) and the equation field dropping stray $…$ delimiters.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { eventually, launchOnDemo } from './helpers.mjs';

let ctx;
let page;

before(async () => {
  ctx = await launchOnDemo();
  page = ctx.page;
});
after(async () => {
  await ctx?.close();
});

const currentSlide = () =>
  page.evaluate(() => {
    const d = window.__combodeckDebug;
    return d.session.deck.slides.find((s) => s.id === d.state().currentSlideId);
  });

test('the layout menu adds a slide with a title and two columns, prompts shown until filled', async () => {
  const before = (await page.evaluate(() => window.__combodeckDebug.session.deck.slides.length));
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  const menu = page.getByRole('menu', { name: 'Slide layouts' });
  await menu.waitFor();
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Blank', 'Title Only', 'Title and Body', 'Title and Two Columns', 'Title and Three Columns', 'Title, Text and Sidebar', 'Save Slide as Layout']);
  await menu.getByRole('menuitem', { name: 'Title and Two Columns' }).click();
  await eventually(async () => (await page.evaluate(() => window.__combodeckDebug.session.deck.slides.length)) === before + 1, { message: 'slide added' });

  const slide = await currentSlide();
  assert.equal(slide.objects.length, 3);
  const [title, left, right] = slide.objects;
  assert.equal(title.placeholder, 'Click to add title');
  assert.equal(left.placeholder, 'Click to add text');
  assert.ok(right.x > left.x + left.width, 'the columns sit side by side');
  // The prompts show on the canvas but not in the slide's thumbnail.
  const canvas = page.getByTestId('slide-canvas');
  await canvas.getByText('Click to add title').waitFor();
  assert.equal(await canvas.getByText('Click to add text').count(), 2);
  assert.equal(await page.locator(`.sidebar .thumb[data-slide-id="${slide.id}"]`).getByText('Click to add').count(), 0);

  // Selecting the title and typing fills it; the prompt goes away.
  await page.evaluate((id) => window.__combodeckDebug.select([id]), title.id);
  await page.keyboard.type('Results');
  await page.keyboard.press('Escape');
  await eventually(async () => JSON.stringify((await currentSlide()).objects[0].content).includes('Results'), { message: 'title typed' });
  assert.equal(await canvas.getByText('Click to add title').count(), 0);
});

test('blank adds an empty slide', async () => {
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  await page.getByRole('menuitem', { name: 'Blank' }).click();
  await eventually(async () => (await currentSlide()).objects.length === 0, { message: 'blank slide' });
});

test('an equation typed with $…$ around it keeps only the TeX', async () => {
  const slide = await currentSlide();
  await page.evaluate((s) => {
    const d = window.__combodeckDebug;
    d.session.execute('object.add', { slide: s, object: { type: 'text', id: 'eqbox', x: 100, y: 100, width: 400, height: 60, content: 'x' } });
    d.select(['eqbox']);
  }, slide.id);
  await page.keyboard.press('Enter');
  await eventually(() => page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), { message: 'editing' });
  await page.keyboard.press('End');
  await page.keyboard.press('Control+Shift+4');
  await eventually(() => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), { message: 'TeX field' });
  await page.keyboard.type('$\\alpha + \\beta$');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await eventually(async () => JSON.stringify((await currentSlide()).objects.find((o) => o.id === 'eqbox').content).includes('alpha'), { message: 'equation saved' });
  const json = JSON.stringify((await currentSlide()).objects.find((o) => o.id === 'eqbox').content);
  assert.ok(json.includes('\\\\alpha + \\\\beta'), json);
  assert.ok(!json.includes('$'), `no dollar signs left: ${json}`);
});
