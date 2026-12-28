// Layouts made from slides (decision 0045): Save Slide as Layout, the deck's layouts in New Slide ▾,
// prompts, and renaming and deleting layouts in the dialog.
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

const exec = (id, args) => page.evaluate(([id, args]) => window.__combodeckDebug.session.execute(id, args), [id, args]);
const deck = () => page.evaluate(() => window.__combodeckDebug.session.deck);
const currentSlide = () =>
  page.evaluate(() => {
    const d = window.__combodeckDebug;
    return d.session.deck.slides.find((s) => s.id === d.state().currentSlideId);
  });

test('Save Slide as Layout saves the slide, and New Slide ▾ makes copies of it with prompts', async () => {
  // A slide of its own with a heading and a shape.
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  await page.getByRole('menuitem', { name: 'Blank' }).click();
  await eventually(async () => (await currentSlide()).objects.length === 0, { message: 'blank slide' });
  const source = (await currentSlide()).id;
  await exec('object.add', { slide: source, object: { type: 'text', x: 60, y: 40, width: 600, height: 60, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Week N: topic' }] }] } } });
  await exec('object.add', { slide: source, object: { type: 'rect', x: 60, y: 300, width: 120, height: 80 } });

  // The slide's right-click menu opens the dialog.
  await page.locator(`.sidebar .thumb[data-slide-id="${source}"]`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Save Slide as Layout' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save slide as layout' });
  await dialog.waitFor();
  await dialog.getByLabel('Layout name').fill('Lecture');
  await dialog.getByLabel('Turn text boxes into prompts').check();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.waitFor({ state: 'detached' });

  const saved = (await deck()).layouts;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Lecture');
  assert.equal(saved[0].objects.length, 2);
  assert.equal(saved[0].objects[0].placeholder, 'Week N: topic');

  // New Slide ▾ lists it under the deck's own layouts, and a new slide from it is a fresh copy.
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  const menu = page.getByRole('menu', { name: 'Slide layouts' });
  await menu.getByText("This deck's layouts").waitFor();
  await menu.getByRole('menuitem', { name: 'Lecture' }).click();
  await eventually(async () => (await currentSlide()).id !== source, { message: 'slide added' });
  const made = await currentSlide();
  assert.equal(made.objects.length, 2);
  const [title, box] = made.objects;
  assert.equal(title.placeholder, 'Week N: topic');
  assert.ok(!JSON.stringify(title.content).includes('Week N'), 'the prompt starts empty');
  assert.equal(box.type, 'rect');
  const sourceIds = new Set(saved[0].objects.map((o) => o.id));
  assert.ok(made.objects.every((o) => !sourceIds.has(o.id)), 'the copies have ids of their own');
  await page.getByTestId('slide-canvas').getByText('Week N: topic').waitFor();
});

test('the dialog renames and deletes the deck\'s layouts, and saving under a taken name replaces', async () => {
  await page.getByRole('button', { name: 'New slide layouts' }).click();
  await page.getByRole('menu', { name: 'Slide layouts' }).getByRole('menuitem', { name: 'Save Slide as Layout' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save slide as layout' });
  await dialog.waitFor();

  // Typing the name of a layout the deck has offers to replace it.
  await dialog.getByLabel('Layout name').fill('lecture');
  await dialog.getByRole('button', { name: 'Replace' }).waitFor();

  const rename = dialog.getByLabel('Name of the layout Lecture');
  await rename.fill('Seminar');
  await rename.press('Enter');
  await eventually(async () => (await deck()).layouts?.[0]?.name === 'Seminar', { message: 'renamed' });
  // The name field no longer matches a layout, so the button saves a new one.
  await dialog.getByRole('button', { name: 'Save' }).waitFor();

  await dialog.getByRole('button', { name: 'Delete the layout Seminar' }).click();
  await eventually(async () => (await deck()).layouts === undefined, { message: 'deleted' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });

  // Undo brings the layout back.
  await page.evaluate(() => window.__combodeckDebug.session.undo());
  await eventually(async () => (await deck()).layouts?.[0]?.name === 'Seminar', { message: 'undone' });
});
