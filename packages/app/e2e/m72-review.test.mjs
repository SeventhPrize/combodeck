// The Review tab (decision 0050): rectangle comments and replies, Track Changes with Revert, and AI
// features: off until turned on for the deck, the local API following the switch, and Ask AI
// through the Terminal tab with a stand-in assistant that answers through the API.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEMO, eventually, launchOn } from './helpers.mjs';

const FAKE = resolve(import.meta.dirname, 'fake-assistant.mjs');

let ctx;
before(async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  // The deck sits alone in its folder: that folder is what the AI assistant works in.
  const work = join(tmp, 'work');
  await mkdir(work);
  const deck = join(work, 'demo.combodeck');
  const state = join(tmp, 'state');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck, { COMBODECK_STATE_DIR: state });
  ctx = { tmp, work, deck, state, app, page };
  await page.getByRole('tab', { name: 'Review' }).click();
});
after(async () => {
  // A running assistant makes closing the window ask first: stop it.
  await ctx?.page.evaluate(() => window.__combodeckDebug.ai().on && window.__combodeckDebug.runAppCommand('review.toggleAi')).catch(() => undefined);
  await ctx?.app.close();
  await rm(ctx.tmp, { recursive: true, force: true });
});

const currentSlide = () =>
  ctx.page.evaluate(() => {
    const d = window.__combodeckDebug;
    return d.session.deck.slides.find((s) => s.id === d.state().currentSlideId);
  });

test('a rectangle comment, a reply, its marker and Show Comments', async () => {
  const { page } = ctx;
  // New Comment pressed again while placing cancels, as Escape does.
  await page.getByRole('button', { name: 'New Comment' }).click();
  const placer = page.getByTestId('comment-placer');
  await placer.waitFor();
  await page.getByRole('button', { name: 'New Comment' }).click();
  await placer.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'New Comment' }).click();
  await placer.waitFor();
  const box = await placer.boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 240, box.y + 160, { steps: 6 });
  await page.mouse.up();
  await page.getByLabel('Comment text').fill('Too empty here');
  await page.locator('.comment-draft').getByRole('button', { name: 'Comment' }).click();
  const comment = await eventually(async () => (await currentSlide()).comments?.[0], { message: 'comment saved' });
  assert.equal(comment.text, 'Too empty here');
  assert.equal(comment.author, 'user');
  assert.ok(comment.rect && comment.rect.width > 100 && comment.rect.height > 50, JSON.stringify(comment.rect));
  await page.locator(`[data-comment-marker="${comment.id}"]`).waitFor();

  await page.locator(`[data-comment-id="${comment.id}"] .comment-text`).first().click();
  await page.locator(`[data-comment-id="${comment.id}"]`).getByRole('button', { name: 'Reply', exact: true }).click();
  await page.getByLabel('Comment text').fill('Add the figure from the paper.');
  await page.locator('.comment-draft').getByRole('button', { name: 'Reply' }).click();
  await eventually(async () => (await currentSlide()).comments?.[0]?.replies?.length === 1, { message: 'reply saved' });

  // Show Comments hides the markers (the comments stay).
  await page.getByRole('button', { name: 'Show Comments' }).click();
  await page.locator('.comment-marker').first().waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Show Comments' }).click();
  await page.locator('.comment-marker').first().waitFor();

  // Resolve grays the comment out under Resolved and takes its marker off the slide; Reopen brings it back.
  const card = page.locator(`[data-comment-id="${comment.id}"]`);
  await card.getByRole('button', { name: 'Resolve' }).click();
  await eventually(async () => (await currentSlide()).comments[0].resolved === true, { message: 'comment resolved' });
  await page.locator('.resolved-section').locator(`[data-comment-id="${comment.id}"]`).waitFor();
  await page.getByRole('tab', { name: 'Layers' }).click();
  await page.locator(`[data-comment-marker="${comment.id}"]`).waitFor({ state: 'detached' });
  // The Comments button opens the tab again; the badge counts open comments (none now).
  await page.getByRole('button', { name: 'Comments', exact: true }).click();
  await page.getByTestId('comments-pane').waitFor();
  assert.equal(await page.getByRole('tab', { name: /^Comments/ }).locator('.tab-count').count(), 0);
  await page.locator(`[data-comment-id="${comment.id}"] .comment-text`).first().click();
  await card.getByRole('button', { name: 'Reopen' }).click();
  await eventually(async () => (await currentSlide()).comments[0].resolved === undefined, { message: 'comment reopened' });
  assert.equal(await page.getByRole('tab', { name: /^Comments/ }).locator('.tab-count').innerText(), '(1)');
});

test('Track Changes gathers edits into one change; Revert puts them back', async () => {
  const { page } = ctx;
  await page.getByRole('button', { name: 'Track Changes' }).click();
  const { slide, id, opacity } = await page.evaluate(() => {
    const d = window.__combodeckDebug;
    const s = d.session.deck.slides.find((x) => x.id === d.state().currentSlideId);
    const o = s.objects[0];
    d.session.execute('object.update', { slide: s.id, id: o.id, props: { opacity: 0.4 } });
    return { slide: s.id, id: o.id, opacity: o.opacity };
  });
  // Turning Track Changes off closes the change: one card, storing only the object that changed.
  await page.getByRole('button', { name: 'Track Changes' }).click();
  const change = await eventually(() => page.evaluate(() => window.__combodeckDebug.session.deck.changes?.[0]), { message: 'change recorded' });
  assert.equal(change.author, 'user');
  assert.deepEqual(change.slides.map((s) => s.id), [slide]);
  assert.deepEqual(change.slides[0].edit.objects.map((o) => o.id), [id]);
  await page.locator(`[data-change-id="${change.id}"]`).getByRole('button', { name: 'Revert' }).click();
  const after = await eventually(
    () =>
      page.evaluate(([s, o]) => {
        const deck = window.__combodeckDebug.session.deck;
        return deck.changes ? null : deck.slides.find((x) => x.id === s).objects.find((x) => x.id === o);
      }, [slide, id]),
    { message: 'change reverted' },
  );
  assert.equal(after.opacity, opacity);
});

test('AI features: off until turned on, then Ask AI through the Terminal tab', { timeout: 150_000 }, async () => {
  const { page, state, work } = ctx;
  const instances = async () => (await readdir(join(state, 'instances')).catch(() => [])).length;
  // Off: greyed out, no Terminal tab, no local API and no discovery file.
  assert.equal(await page.getByRole('button', { name: 'Ask AI about Slide' }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Ask AI about Slide' }).getAttribute('title'), 'Turn on AI features to use this button.');
  assert.equal(await page.getByRole('tab', { name: 'Terminal' }).count(), 0);
  assert.equal(await instances(), 0);

  await page.getByRole('button', { name: 'Turn On AI Features' }).click();
  const dialog = page.getByRole('dialog', { name: 'Turn on AI features for this deck?' });
  assert.match(await dialog.innerText(), /their providers may receive that content\. You can turn AI features off again in the Review tab\. Use caution\./);
  assert.match(await dialog.innerText(), /Turning AI features off does not stop an AI assistant that already has access to your files/);
  assert.match(await dialog.innerText(), /ComboDeck accepts no responsibility/);
  await dialog.getByRole('button', { name: 'Turn On' }).click();
  await page.getByRole('tab', { name: 'Terminal' }).waitFor();
  // The API runs, with its discovery file: any AI assistant on this computer may connect.
  await eventually(async () => (await instances()) === 1, { message: 'discovery file written' });

  await page.evaluate((cmd) => window.__combodeckDebug.setAi({ preset: 'custom', custom: cmd, history: true }), `node "${FAKE}" {mcpConfig}`);
  await page.getByRole('button', { name: 'Ask AI about Slide' }).click();
  await page.getByLabel('Comment text').fill('Make the first object fainter.');
  await page.locator('.comment-draft').getByRole('button', { name: 'Ask AI' }).click();
  // The terminal wraps long lines: join its rows before matching.
  const terminalText = async () => (await page.locator('.terminal-host .xterm-rows').innerText()).replace(/\n/g, '');
  await eventually(async () => /fake assistant ready \(mcp configured\)/.test(await terminalText()), { timeout: 20000, message: 'assistant started with the MCP configuration' });
  // A session that has just started never gets Enter from ComboDeck: the prompt waits for the user.
  await eventually(async () => /ComboDeck comment comment-\w+ on slide 1/.test(await terminalText()), { timeout: 40000, message: 'prompt pasted' });
  await page.locator('.terminal-host').click();
  await page.keyboard.press('Enter');

  const change = await eventually(() => page.evaluate(() => window.__combodeckDebug.session.deck.changes?.find((c) => c.author === 'agent')), { timeout: 20000, message: 'AI change recorded' });
  assert.equal(change.title, 'Faded the first object');
  assert.match(await terminalText(), /pictures ok/);
  assert.deepEqual(change.files?.map((f) => f.path), ['fake-output.txt']);
  const slide = await currentSlide();
  const asked = slide.comments.find((c) => c.id === change.comment);
  assert.equal(asked.text, 'Make the first object fainter.');
  assert.deepEqual(asked.replies.map((r) => [r.author, r.text]), [['agent', 'I faded the first object.']]);
  await stat(join(work, '.combodeck-history'));

  // Revert puts the object back and removes the file the assistant wrote.
  await page.getByRole('tab', { name: 'Comments' }).click();
  await page.locator(`[data-change-id="${change.id}"]`).getByRole('button', { name: 'Revert' }).click();
  await eventually(async () => (await currentSlide()).objects[0].opacity !== 0.25, { message: 'object reverted' });
  await eventually(async () => !(await readdir(work)).includes('fake-output.txt'), { message: 'file removed' });
  // The reverted change is in History: a compressed record and a line in the index.
  await eventually(async () => (await readFile(join(work, '.combodeck-history', 'demo.combodeck', 'index.jsonl'), 'utf8').catch(() => '')).includes('"how":"reverted"'), { message: 'history line' });
  assert.equal((await readdir(join(work, '.combodeck-history', 'demo.combodeck', 'records'))).length >= 1, true);

  // An assistant outside ComboDeck connects through the discovery file. As change cards (the
  // default), its edits are gathered into a card; Suggest Only refuses them.
  const [name] = await readdir(join(state, 'instances'));
  const { port, token } = JSON.parse(await readFile(join(state, 'instances', name), 'utf8'));
  const api = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}/v1/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  assert.equal((await api('GET', 'status')).body.aiEdits, 'cards');
  const s1 = await currentSlide();
  const target = s1.objects[0];
  // Away from the Comments tab, so the card lands unseen.
  await page.getByRole('tab', { name: 'Layers' }).click();
  assert.equal((await api('POST', 'change/begin', {})).body.mode, 'cards');
  assert.equal((await api('POST', 'commands', [{ command: 'object.update', args: { slide: s1.id, id: target.id, props: { opacity: 0.5 } } }])).status, 200);
  const finished = await api('POST', 'change/finish', { summary: 'Outside edit' });
  assert.ok(finished.body.change, 'a card for the outside edit');
  const outside = await page.evaluate((id) => window.__combodeckDebug.session.deck.changes.find((c) => c.id === id), finished.body.change);
  assert.equal(outside.title, 'Outside edit');
  assert.equal(outside.author, 'agent');
  // The card shows a notice naming the slide (with the reply just before it, if they land together), and the Comments tab turns the AI color until opened.
  await eventually(async () => /^AI assistant (replied and )?made a change on slide 1\. Open the Comments tab for details\.$/.test(await page.getByTestId('review-warning').locator('span').first().innerText().catch(() => '')), { message: 'AI notice' });
  const commentsTab = page.getByRole('tab', { name: /^Comments/ });
  assert.match((await commentsTab.getAttribute('class')) ?? '', /\bai\b/);
  await commentsTab.click();
  await eventually(async () => !/\bai\b/.test((await commentsTab.getAttribute('class')) ?? ''), { message: 'seen' });
  // An outside assistant can resolve a comment; selected, it is deselected and its marker leaves the slide.
  const answered = (await currentSlide()).comments.find((c) => c.replies?.some((x) => x.author === 'agent'));
  await page.locator(`[data-comment-id="${answered.id}"] .comment-text`).first().click();
  const marker = page.locator(`[data-comment-marker="${answered.id}"]`);
  await marker.waitFor();
  assert.equal((await api('POST', `comments/${answered.id}/resolve`, {})).status, 200);
  assert.equal((await currentSlide()).comments.find((c) => c.id === answered.id).resolved, true);
  await marker.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^AI Edits:/ }).click();
  await page.getByRole('menuitemradio', { name: /Suggest Only/ }).click();
  // The button names the mode in use.
  await page.getByRole('button', { name: 'AI Edits: Suggest Only ▾' }).waitFor();
  const refused = await api('POST', 'commands', [{ command: 'object.update', args: { slide: s1.id, id: target.id, props: { opacity: 0.2 } } }]);
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /suggestions only/);
  assert.equal((await currentSlide()).objects[0].opacity, 0.5);
  // Directly: the edit applies with no card, and History records it once the assistant is quiet.
  await page.getByRole('button', { name: /^AI Edits:/ }).click();
  await page.getByRole('menuitemradio', { name: /Directly/ }).click();
  assert.equal((await api('POST', 'commands', [{ command: 'object.update', args: { slide: s1.id, id: target.id, props: { opacity: 0.3 } } }])).status, 200);
  assert.equal((await currentSlide()).objects[0].opacity, 0.3);
  await eventually(async () => (await readFile(join(work, '.combodeck-history', 'demo.combodeck', 'index.jsonl'), 'utf8').catch(() => '')).includes('"how":"applied"'), { timeout: 20000, message: 'direct edit in History' });
  await page.getByRole('button', { name: /^AI Edits:/ }).click();
  await page.getByRole('menuitemradio', { name: /As Change Cards/ }).click();

  await page.getByRole('button', { name: 'Turn Off AI Features' }).click();
  await page.getByRole('tab', { name: 'Terminal' }).waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.__combodeckDebug.ai().on), false);
  await eventually(async () => (await instances()) === 0, { message: 'discovery file removed' });
});

test('File › Open Recent lists the deck that is open', async () => {
  const { page, deck } = ctx;
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: /Open Recent/ }).click();
  const item = page.locator('.recent-deck').first();
  await item.waitFor();
  assert.equal((await item.getAttribute('title'))?.toLowerCase(), deck.toLowerCase());
  assert.equal((await page.getByRole('menuitem', { name: /^Save as Folder/ }).innerText()).trim().split('\n')[0], 'Save as Folder');
  await page.keyboard.press('Escape');
});
