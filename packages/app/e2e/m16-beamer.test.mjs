// M16 end-to-end: Beamer and TeX. A build step dims or alerts what it inherits, and a term alerted
// from step 2 shows plain on step 1; labelled equations are numbered across slides and \eqref shows
// the number; a slide can start a section, which agendas, section fields and the slide list show;
// a CSL style from the project formats citations with page locators.
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

const BIB = `@book{knuth84, author = {Donald E. Knuth}, title = {The {TeX}book}, publisher = {Addison-Wesley}, year = 1984}
@article{smith2020, author = {Smith, Jane and Lee, Kim}, title = {Results}, journal = {Operations Research}, year = 2020, volume = 68, pages = {1--20}}
`;

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await writeFile(join(tmp, 'project.toml'), 'bib = "refs.bib"\ncite_style = "apa"\n');
  await writeFile(join(tmp, 'refs.bib'), BIB);
  const { app, page } = await launchOn(deck);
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
    return { selection: s.selection, editingId: s.editingId, current: s.currentSlideId, project: s.project };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const kb = () => ctx.page.keyboard;
const canvas = () => ctx.page.getByTestId('slide-canvas');
const tab = (name) => ctx.page.getByRole('tab', { name, exact: true }).click();
const cmd = (id) => ctx.page.locator(`[data-command="${id}"]`).first().click();
const slideOf = async (id) => (await doc()).slides.find((s) => s.id === id);
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
/** Wait until the text editor has the keyboard. */
const editorFocused = () =>
  eventually(() => ctx.page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), { message: 'editor focused' });
const blank = async () => {
  await kb().press('Escape');
  await canvas().click({ position: { x: 5, y: 5 } });
};

test('a build step dims or alerts what it inherits; an alert can wait for its step', async () => {
  const { id: a } = await exec('slide.add', { id: 'stepA' });
  await exec('object.add', { slide: a, object: { type: 'text', id: 'claim', x: 60, y: 60, width: 500, height: 50, content: 'A \\alert<2>{key} idea' } });
  await exec('object.add', { slide: a, object: { type: 'text', id: 'aside', x: 60, y: 160, width: 500, height: 50, content: 'An aside' } });
  const { id: b } = await exec('slide.add', { id: 'stepB', parent: a });

  await go(a);
  const key = canvas().locator('[data-object-id="claim"] .cd-alert');
  assert.equal(await key.getAttribute('class'), 'cd-alert', 'plain on step 1');
  await go(b);
  await eventually(async () => (await canvas().locator('[data-object-id="claim"] .cd-alert').getAttribute('class')) === 'cd-alert on', { message: 'alerted on step 2' });

  // Layers lists what the step inherits (panel review); the ⋯ menu beside the aside offers the looks.
  await blank();
  await ctx.page.locator('.properties').getByRole('tab', { name: 'Layers' }).click();
  const look = {
    selectOption: async (name) => {
      await ctx.page.getByRole('button', { name: 'Look of An aside on this slide' }).click();
      await ctx.page.getByRole('menuitemradio', { name, exact: true }).click();
    },
  };
  await look.selectOption('Dimmed');
  await eventually(async () => (await slideOf(b)).restyle?.aside?.opacity === 0.3, { message: 'dimmed' });
  const opacity = () => canvas().locator('[data-object-id="aside"]').evaluate((el) => getComputedStyle(el).opacity);
  await eventually(async () => Number(await opacity()) < 0.5, { message: 'drawn dimmed' });
  await look.selectOption('Alerted');
  await eventually(async () => JSON.stringify((await slideOf(b)).restyle) === '{"aside":{"alert":true}}', { message: 'alerted instead' });
  await look.selectOption('Bolded');
  await eventually(async () => JSON.stringify((await slideOf(b)).restyle) === '{"aside":{"style":{"bold":true}}}', { message: 'bolded instead' });
  const weight = () => canvas().locator('[data-object-id="aside"] .cd-text').first().evaluate((el) => getComputedStyle(el).fontWeight);
  await eventually(async () => Number(await weight()) >= 700, { message: 'drawn bold' });
  await look.selectOption('Same look');
  await eventually(async () => (await slideOf(b)).restyle === undefined, { message: 'back to the parent look' });
  // The parent never changed.
  assert.equal((await slideOf(a)).restyle, undefined);
  await ctx.page.locator('.properties').getByRole('tab', { name: 'Format' }).click();
});

test('the Alert button marks text, and the panel picks the step it starts on', async () => {
  await go('stepA');
  await canvas().locator('[data-object-id="aside"]').dblclick();
  await eventually(async () => (await state()).editingId === 'aside', { message: 'editing' });
  await canvas().locator('[data-object-id="aside"] .ProseMirror').click();
  await editorFocused();
  await kb().press('Control+A');
  await tab('Home');
  await cmd('format.effects');
  await cmd('format.alert');
  const marks = async () => (await slideOf('stepA')).objects.find((o) => o.id === 'aside').content.content[0].content[0].marks;
  await eventually(async () => JSON.stringify(await marks()) === '[{"type":"alert"}]', { message: 'alert mark' });
  await ctx.page.getByLabel('Alert on', { exact: true }).selectOption('3');
  await eventually(async () => JSON.stringify(await marks()) === '[{"type":"alert","attrs":{"from":3}}]', { message: 'alert from step 3' });
  await blank();
  await eventually(async () => (await state()).editingId === null, { message: 'editing ended' });
});

test('labelled equations are numbered across slides and referenced by number', async () => {
  const { id: e1 } = await exec('slide.add', { id: 'eqs1' });
  await exec('object.add', { slide: e1, object: { type: 'text', id: 'eqA', x: 60, y: 60, width: 600, height: 60, content: '$$a = b \\label{eq:a}$$' } });
  const { id: e2 } = await exec('slide.add', { id: 'eqs2' });
  await exec('object.add', { slide: e2, object: { type: 'text', id: 'eqB', x: 60, y: 60, width: 600, height: 60, content: '$$c = d \\label{eq:b}$$' } });
  await exec('object.add', { slide: e2, object: { type: 'text', id: 'refs', x: 60, y: 200, width: 600, height: 60, content: 'Text first. By \\eqref{eq:a}, ' } });
  await go(e2);
  // \eqref in text shows the number of the equation on the earlier slide; the equations draw their tags.
  const shown = () => canvas().locator('[data-object-id="refs"] .cd-ref').first().textContent();
  await eventually(async () => /^\(\d+\)$/.test((await shown()) ?? ''), { message: 'reference shows a number' });
  const first = await shown();
  await eventually(async () => (await canvas().locator('[data-object-id="eqB"] mjx-container [data-mml-node="mlabeledtr"]').count()) === 1, { message: 'tagged equation' });

  // Typing \eqref{…} in a text box makes a reference.
  // Double-click the words, not the reference (which would open its source).
  await canvas().locator('[data-object-id="refs"]').dblclick({ position: { x: 12, y: 12 } });
  await eventually(async () => (await state()).editingId === 'refs', { message: 'editing' });
  await editorFocused();
  await kb().press('Control+End');
  await kb().type('and \\eqref{eq:b}');
  await eventually(async () => (await canvas().locator('[data-object-id="refs"] .cd-ref').count()) === 2, { message: 'reference node' });
  await kb().press('Escape');
  await eventually(async () => JSON.stringify((await slideOf(e2)).objects.find((o) => o.id === 'refs').content).includes('{"type":"ref","attrs":{"key":"eq:b","kind":"eqref"}}'), { message: 'typed reference' });
  const nums = await canvas().locator('[data-object-id="refs"] .cd-ref').allTextContents();
  assert.equal(nums.length, 2);
  assert.equal(Number(nums[1].slice(1, -1)), Number(first.slice(1, -1)) + 1, 'the next equation has the next number');
});

test('a labelled equation\'s source can be edited without "Label multiply defined"', async () => {
  // The equation editor's preview draws the source with its \label at each change; MathJax used to
  // remember the label from the previous drawing and report it as defined twice.
  await go('eqs2');
  await canvas().locator('[data-object-id="eqB"]').dblclick({ position: { x: 12, y: 12 } });
  await eventually(async () => (await state()).editingId === 'eqB', { message: 'editing' });
  await canvas().locator('[data-object-id="eqB"] .math-node').first().click();
  const source = ctx.page.getByLabel('TeX source');
  await source.waitFor();
  const preview = ctx.page.locator('.math-preview');
  await preview.locator('mjx-container').waitFor();
  const before = await preview.innerHTML();
  await source.press('End');
  await source.pressSequentially(' \\tag{x}');
  await eventually(async () => ((await source.inputValue()) ?? '').endsWith('\\tag{x}'), { message: 'typed the tag' });
  await eventually(async () => (await preview.innerHTML()) !== before, { message: 'preview redrawn' });
  assert.equal(await preview.locator('[data-mml-node="merror"]').count(), 0, 'no MathJax error in the preview');
  assert.doesNotMatch((await preview.textContent()) ?? '', /multiply defined/);
  await source.press('Escape');
  await kb().press('Escape');
});

test('sections show in the slide list, agendas and section fields', async () => {
  await go('stepA');
  await blank();
  const field = ctx.page.getByLabel('Starts section', { exact: true });
  await field.fill('Ideas');
  await field.press('Enter');
  await go('eqs1');
  await blank();
  await ctx.page.getByLabel('Starts section', { exact: true }).fill('Equations');
  await ctx.page.getByLabel('Starts section', { exact: true }).press('Enter');
  await eventually(async () => (await slideOf('eqs1')).section === 'Equations', { message: 'section set' });
  assert.deepEqual(await ctx.page.locator('.sidebar .section-header').allTextContents(), ['Ideas', 'Equations']);

  await go('eqs2');
  await blank();
  await tab('Home');
  await cmd('insert.agenda');
  await cmd('insert.sectionField');
  await eventually(async () => (await canvas().locator('.cd-agenda li').count()) === 2, { message: 'agenda drawn' });
  assert.deepEqual(await canvas().locator('.cd-agenda li').evaluateAll((els) => els.map((e) => `${e.className}:${e.textContent}`)), ['other:Ideas', 'current:Equations']);
  assert.equal(await canvas().locator('.cd-field[data-field="section"]').textContent(), 'Equations');
});

test('a CSL style from the project formats citations with locators', async () => {
  await eventually(async () => (await state()).project?.status === 'ok', { message: 'project loaded', timeout: 10000 });
  await exec('object.add', { slide: 'eqs2', object: { type: 'text', id: 'cites', x: 60, y: 420, width: 600, height: 40, content: 'See \\cite[p. 3]{smith2020}' } });
  await eventually(async () => (await canvas().locator('[data-object-id="cites"] .cd-cite').textContent()) === '(Smith & Lee, 2020, p. 3)', { message: 'APA label with page' });
  await eventually(async () => (await canvas().locator('.cd-cite-footer').innerHTML()).includes('<i>Operations Research</i>'), { message: 'APA footer' });
  const node = (await slideOf('eqs2')).objects.find((o) => o.id === 'cites').content.content[0].content.at(-1);
  assert.deepEqual(node, { type: 'cite', attrs: { keys: ['smith2020'], locator: 'p. 3' } });
});
