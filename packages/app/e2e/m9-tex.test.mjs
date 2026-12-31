// M9 end-to-end: a project.toml beside the deck supplies macros (followed live) and a bibliography;
// citations typed as \cite{…} show labels, a per-slide footer and a references list, and the cited
// entries are kept in the bundle; theorem/lemma blocks number themselves; code listings highlight
// and edit in place; a LaTeX box compiles with the project preamble and keeps its last good render;
// a full-LaTeX equation renders through TeX; PDF export carries all of it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { measurePdf } from './pdf.mjs';

const hasTex = spawnSync('pdflatex', ['--version'], { timeout: 30000 }).status === 0;

const BIB = `@article{knuth84, author = {Donald E. Knuth}, title = {Literate Programming}, journal = {The Computer Journal}, year = 1984}
@book{lamport94, author = {Leslie Lamport}, title = {{LaTeX}: A Document Preparation System}, publisher = {Addison-Wesley}, year = 1994}
@misc{unused, author = {Nobody}, title = {Never cited}, year = 2000}
`;

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await writeFile(join(tmp, 'project.toml'), 'preamble = "macros.tex"\nbib = "refs.bib"\n');
  await writeFile(join(tmp, 'macros.tex'), '\\newcommand{\\RR}{\\mathbb{R}}\n\\DeclareMathOperator*{\\argmin}{arg\\,min}\n');
  await writeFile(join(tmp, 'refs.bib'), BIB);
  // A private LaTeX cache, so the compiles really run.
  process.env.COMBODECK_CACHE = join(tmp, 'cache');
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await page.locator('.sidebar .thumb').first().click();
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () =>
  ctx.page.evaluate(() => {
    const s = window.__combodeckDebug.state();
    return { selection: s.selection, editingId: s.editingId, project: s.project };
  });
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const kb = () => ctx.page.keyboard;
const canvas = () => ctx.page.getByTestId('slide-canvas');
const objectById = async (id) => (await doc()).slides.find((s) => s.id === 'title').objects.find((o) => o.id === id);
const addObject = async (object) => (await exec('object.add', { slide: 'title', object })).id;
const insertTab = () => ctx.page.locator('.ribbon [role=tab]', { hasText: 'Insert' }).click();

test('the project supplies macros from its preamble and follows edits', async () => {
  await eventually(async () => (await state()).project?.status === 'ok', { message: 'project loaded', timeout: 10000 });
  const { project } = await state();
  assert.equal(project.macros.RR, '\\mathbb{R}');
  assert.equal(project.macros.argmin, '\\operatorname*{arg\\,min}');
  assert.deepEqual(Object.keys(project.references).sort(), ['knuth84', 'lamport94', 'unused']);
  // A project macro renders in an equation.
  const id = await addObject({ type: 'text', x: 40, y: 300, width: 300, height: 40, content: 'Space $\\RR^n$' });
  await eventually(async () => (await canvas().locator(`[data-object-id="${id}"] svg`).count()) > 0, { message: 'math rendered' });
  assert.equal(await canvas().locator(`[data-object-id="${id}"] [data-mjx-error]`).count(), 0);
  await exec('object.delete', { slide: 'title', ids: [id] });
  // Editing the paper's macros reaches the deck.
  await appendFile(join(tmp, 'macros.tex'), '\\newcommand{\\CC}{\\mathbb{C}}\n');
  await eventually(async () => (await state()).project?.macros.CC === '\\mathbb{C}', { message: 'macro update followed', timeout: 10000 });
});

let citeBox;
test('\\cite becomes a citation with an author-year label and a slide footer', async () => {
  citeBox = await addObject({ type: 'text', x: 40, y: 250, width: 500, height: 40, content: 'As in \\cite{knuth84}' });
  const box = await objectById(citeBox);
  assert.deepEqual(box.content.content[0].content.at(-1), { type: 'cite', attrs: { keys: ['knuth84'] } });
  await eventually(async () => (await canvas().locator(`[data-object-id="${citeBox}"] .cd-cite`).textContent()) === '(Knuth, 1984)', { message: 'label' });
  await eventually(async () => (await canvas().locator('.cd-cite-footer').textContent())?.includes('Literate Programming'), { message: 'footer' });

  // Typed in the editor, the closing brace makes the citation.
  await canvas().locator(`[data-object-id="${citeBox}"]`).dblclick();
  await eventually(async () => (await state()).editingId === citeBox, { message: 'editing' });
  await kb().press('Control+End');
  await kb().type(' and \\cite{lamport94}');
  await eventually(async () => JSON.stringify((await objectById(citeBox)).content).includes('"lamport94"'), { message: 'typed citation' });
  await kb().press('Escape');
  const nodes = (await objectById(citeBox)).content.content[0].content.filter((n) => n.type === 'cite');
  assert.deepEqual(
    nodes.map((n) => n.attrs.keys),
    [['knuth84'], ['lamport94']],
  );
  // The bundle keeps the cited entries only.
  await eventually(
    async () => {
      const snap = JSON.parse(await readFile(join(ctx.deck, 'snapshots', 'project.json'), 'utf8').catch(() => '{}'));
      return snap.references && Object.keys(snap.references).sort().join() === 'knuth84,lamport94';
    },
    { message: 'cited references saved', timeout: 10000 },
  );
});

test('Insert › References lists the cited entries', async () => {
  await ctx.page.locator('.ribbon [role=tab]', { hasText: 'Insert' }).click();
  await ctx.page.locator('button[data-command="insert.references"]').click();
  const id = (await state()).selection[0];
  assert.equal((await objectById(id)).type, 'references');
  const text = await canvas().locator(`.cd-references[data-object-id="${id}"]`).textContent();
  assert.ok(text.includes('Knuth (1984)') && text.includes('Lamport (1994)'), text);
  assert.ok(!text.includes('Never cited'));
  await exec('object.delete', { slide: 'title', ids: [id] });
});

let theorem;
test('Insert › Block makes numbered theorem-like blocks', async () => {
  await insertTab();
  await ctx.page.locator('button[data-command="insert.block"]').click();
  await ctx.page.locator('.block-menu-pop [data-command="insert.block.theorem"]').click();
  await eventually(async () => (await state()).editingId !== null, { message: 'editing the new block' });
  theorem = (await state()).editingId;
  await kb().type('Every bounded sequence has a convergent subsequence.');
  await kb().press('Escape');
  const t = await objectById(theorem);
  assert.equal(t.block.kind, 'theorem');
  assert.equal(t.style.italic, true);
  assert.equal(await canvas().locator(`[data-object-id="${theorem}"] [data-block-head]`).textContent(), 'Theorem 1.');

  await ctx.page.locator('button[data-command="insert.block"]').click();
  await ctx.page.locator('.block-menu-pop [data-command="insert.block.lemma"]').click();
  await eventually(async () => (await state()).editingId !== null && (await state()).editingId !== theorem, { message: 'editing the lemma' });
  const lemma = (await state()).editingId;
  await kb().type('A key step.');
  await kb().press('Escape');
  assert.equal(await canvas().locator(`[data-object-id="${lemma}"] [data-block-head]`).textContent(), 'Lemma 2.');
  assert.equal(JSON.stringify((await objectById(lemma)).content).includes('A key step.'), true, 'keys typed while the editor mounts are kept');
  // The lemma sits on top of the theorem: move it aside.
  await exec('object.update', { slide: 'title', id: lemma, props: { y: 20 } });

  // The format panel names the theorem.
  await canvas().locator(`[data-object-id="${theorem}"]`).click();
  await eventually(async () => (await state()).selection[0] === theorem, { message: 'theorem selected' });
  const title = ctx.page.locator('.block-section input[aria-label="Title"]');
  await title.fill('Bolzano–Weierstrass');
  await title.press('Enter');
  await eventually(async () => (await canvas().locator(`[data-object-id="${theorem}"] [data-block-head]`).textContent()) === 'Theorem 1 (Bolzano–Weierstrass).', {
    message: 'titled heading',
  });
});

test('code listings highlight and edit in place', async () => {
  await insertTab();
  await ctx.page.locator('button[data-command="insert.code"]').click();
  const id = (await state()).selection[0];
  const before = await objectById(id);
  assert.equal(before.type, 'code');
  assert.equal(before.language, 'python');
  assert.ok((await canvas().locator(`.cd-code[data-object-id="${id}"] .hljs-keyword`).count()) > 0, 'keywords highlighted');
  await canvas().locator(`.cd-code[data-object-id="${id}"]`).dblclick();
  const editor = ctx.page.locator(`textarea[data-code-editor="${id}"]`);
  await eventually(async () => (await editor.count()) === 1, { message: 'code editor' });
  await editor.press('Control+End');
  await kb().type('print(gradient_descent)');
  await kb().press('Escape');
  await eventually(async () => (await objectById(id)).source.endsWith('print(gradient_descent)'), { message: 'source saved' });
  const after = await objectById(id);
  assert.ok(after.height > before.height, 'height follows the lines');
  // Move it out of the way of the other objects.
  await exec('object.update', { slide: 'title', id, props: { x: 500, y: 300, width: 420 } });
});

test('a LaTeX box compiles with the project preamble and keeps its render on error', { skip: !hasTex && 'no pdflatex' }, async () => {
  const id = await ctx.page.evaluate(() => window.__combodeckDebug.insertLatex('$\\RR^n \\to \\RR$'));
  const status = ctx.page.getByTestId('latex-status');
  await eventually(async () => (await status.textContent())?.startsWith('Compiled'), { message: 'compiled', timeout: 120000, interval: 250 });
  const img = canvas().locator(`.cd-latex[data-object-id="${id}"] img`);
  assert.equal(await img.count(), 1);
  const box = await objectById(id);
  assert.ok(box.width > 20 && box.width < 200, `natural size × 2, got ${box.width}`);
  const snapshot = await readFile(join(ctx.deck, 'snapshots', `${id}.svg`), 'utf8');
  assert.ok(snapshot.includes('combodeck-latex'));

  await exec('latex.setSource', { slide: 'title', id, source: '$\\nosuchmacro$' });
  await eventually(async () => (await status.textContent())?.startsWith('Error'), { message: 'error shown', timeout: 120000, interval: 250 });
  assert.ok((await status.textContent()).includes('showing the last good render'));
  assert.equal(await img.count(), 1, 'last good render kept');
  await exec('latex.setSource', { slide: 'title', id, source: '$\\RR^n \\to \\RR$' });
  await eventually(async () => (await status.textContent())?.startsWith('Compiled'), { message: 'recompiled from cache', timeout: 30000, interval: 250 });
  await exec('object.update', { slide: 'title', id, props: { x: 40, y: 380 } });
});

test('a full-LaTeX equation renders through TeX', { skip: !hasTex && 'no pdflatex' }, async () => {
  const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Full: ' }, { type: 'inlineMath', attrs: { latex: '\\argmin_{x \\in \\RR} f(x)', full: true } }] }] };
  const id = await addObject({ type: 'text', x: 40, y: 450, width: 400, height: 40, content });
  await eventually(async () => (await canvas().locator(`[data-object-id="${id}"] img.cd-full-math`).count()) === 1, { message: 'full LaTeX render', timeout: 120000, interval: 250 });
});

test('PDF export carries citations, blocks and code', async () => {
  const out = join(tmp, 'm9.pdf');
  await ctx.page.evaluate((p) => window.__combodeckDebug.exportPdf(p), out);
  const pages = await measurePdf(out);
  const first = pages[0].text.replace(/\s+/g, ' ');
  for (const s of ['Knuth', 'Literate Programming', 'Theorem 1', 'Bolzano', 'gradient']) assert.ok(first.includes(s), `${s} in: ${first}`);
});
