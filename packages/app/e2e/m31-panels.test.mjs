// M31 end-to-end: bugs found in the panel review. A picture inside a clipping mask can be clicked,
// and Ctrl+C with text selected in the Format panel copies that text, not the selected object.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await mkdir(join(deck, 'assets'), { recursive: true });
  await writeFile(
    join(deck, 'assets', 'square.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140" viewBox="0 0 200 140"><rect width="200" height="140" fill="#3a7"/></svg>',
  );
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await exec('slide.add', { id: 'p1' });
  await ctx.page.locator('.sidebar .thumb[data-slide-id="p1"]').click();
  await eventually(async () => (await state()).current === 'p1', { message: 'slide p1 shown' });
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const state = () => ctx.page.evaluate(() => ({ current: window.__combodeckDebug.state().currentSlideId, selection: window.__combodeckDebug.state().selection, zoom: window.__combodeckDebug.state().zoom }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);

async function clickAt(x, y) {
  const box = await ctx.page.getByTestId('slide-canvas').locator('.cd-slide').first().boundingBox();
  const { slideSize } = await ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
  const k = box.width / slideSize.width;
  await ctx.page.mouse.click(box.x + x * k, box.y + y * k);
}

test('a picture inside a clipping mask is selected by clicking it', async () => {
  await exec('object.add', {
    slide: 'p1',
    object: {
      type: 'group',
      id: 'clipped',
      clip: true,
      children: [
        { type: 'image', id: 'clipped-picture', x: 200, y: 110, width: 200, height: 140, src: 'assets/square.svg' },
        { type: 'ellipse', id: 'clipped-shape', x: 230, y: 115, width: 140, height: 130, fill: 'accent1' },
      ],
    },
  });
  await clickAt(40, 500); // nothing
  await eventually(async () => (await state()).selection.length === 0, { message: 'nothing selected' });
  await clickAt(300, 180); // the middle of the clipped picture
  await eventually(async () => (await state()).selection.join() === 'clipped', { message: 'the clipped group is selected' });
  // Outside the clipping shape (but inside the picture) is not part of the group.
  await clickAt(205, 112);
  await eventually(async () => (await state()).selection.length === 0, { message: 'a click outside the mask selects nothing' });
});

test('a picture inside an opacity mask is selected and dragged by clicking it', async () => {
  await exec('object.add', {
    slide: 'p1',
    object: {
      type: 'group',
      id: 'faded',
      mask: { mode: 'luminance', invert: false },
      children: [
        { type: 'image', id: 'faded-picture', x: 500, y: 110, width: 200, height: 140, src: 'assets/square.svg' },
        { type: 'rect', id: 'faded-mask', x: 500, y: 110, width: 200, height: 140, fill: '#ffffff', gradient: { kind: 'linear', angle: 0, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] } },
      ],
    },
  });
  await clickAt(40, 500);
  await eventually(async () => (await state()).selection.length === 0, { message: 'nothing selected' });
  await clickAt(560, 180);
  await eventually(async () => (await state()).selection.join() === 'faded', { message: 'the masked group is selected' });
  // Drag it 40 pt to the right.
  const box = await ctx.page.getByTestId('slide-canvas').locator('.cd-slide').first().boundingBox();
  const { slideSize } = await ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
  const k = box.width / slideSize.width;
  await ctx.page.mouse.move(box.x + 560 * k, box.y + 180 * k);
  await ctx.page.mouse.down();
  await ctx.page.mouse.move(box.x + 580 * k, box.y + 180 * k, { steps: 4 });
  await ctx.page.mouse.move(box.x + 600 * k, box.y + 180 * k, { steps: 4 });
  await ctx.page.mouse.up();
  await eventually(
    async () => {
      const x = await ctx.page.evaluate(() => window.__combodeckDebug.session.deck.slides.find((s) => s.id === 'p1').objects.find((o) => o.id === 'faded').children[0].x);
      return Math.abs(x - 540) < 2;
    },
    { message: 'the masked group moved 40 pt' },
  );
});

test('a click in the hole of an inverted mask reaches the picture under it', async () => {
  await exec('slide.add', { id: 'p2' });
  await ctx.page.locator('.sidebar .thumb[data-slide-id="p2"]').click();
  await eventually(async () => (await state()).current === 'p2', { message: 'slide p2 shown' });
  await exec('object.add', { slide: 'p2', object: { type: 'image', id: 'lit', x: 100, y: 100, width: 300, height: 200, src: 'assets/square.svg' } });
  await exec('object.add', {
    slide: 'p2',
    object: {
      type: 'group',
      id: 'spot',
      mask: { mode: 'luminance', invert: true },
      children: [
        { type: 'rect', id: 'spot-dark', x: 100, y: 100, width: 300, height: 200, fill: '#000000', fillOpacity: 0.7 },
        { type: 'ellipse', id: 'spot-hole', x: 175, y: 140, width: 150, height: 120, fill: '#ffffff' },
      ],
    },
  });
  await clickAt(40, 500);
  await eventually(async () => (await state()).selection.length === 0, { message: 'nothing selected' });
  await clickAt(250, 200); // the middle of the hole
  await eventually(async () => (await state()).selection.join() === 'lit', { message: 'the picture under the hole is selected' });
  await clickAt(110, 110); // the dark corner
  await eventually(async () => (await state()).selection.join() === 'spot', { message: 'the overlay is selected outside the hole' });
});

test('a picture masked by a group, inverted, can still be clicked', async () => {
  // As on the mask tutorial's spotlight slide, once its picture and overlay were masked together.
  await exec('object.add', {
    slide: 'p2',
    object: {
      type: 'group',
      id: 'nested',
      mask: { mode: 'luminance', invert: true },
      children: [
        { type: 'image', id: 'nested-picture', x: 500, y: 100, width: 300, height: 200, src: 'assets/square.svg' },
        {
          type: 'group',
          id: 'nested-mask',
          mask: { mode: 'luminance', invert: true },
          children: [
            { type: 'rect', id: 'nested-dark', x: 500, y: 100, width: 300, height: 200, fill: '#000000', fillOpacity: 0.7 },
            { type: 'ellipse', id: 'nested-hole', x: 575, y: 140, width: 150, height: 120, fill: '#ffffff' },
          ],
        },
      ],
    },
  });
  await clickAt(40, 500);
  await eventually(async () => (await state()).selection.length === 0, { message: 'nothing selected' });
  await clickAt(650, 200); // the middle: where the inner mask has its hole
  await eventually(async () => (await state()).selection.join() === 'nested', { message: 'the masked group is selected' });
});

test('a picture masked by an inverted mask group can be clicked at its corners', async () => {
  // The spotlight slide again, with the outer mask's Invert off: the inner (inverted) group shows its
  // whole overlay, so the whole picture takes clicks, not only the overlay's hole.
  await exec('object.update', { slide: 'p2', id: 'nested', props: { mask: { mode: 'luminance', invert: false } } });
  await clickAt(40, 500);
  await eventually(async () => (await state()).selection.length === 0, { message: 'nothing selected' });
  await clickAt(510, 110); // a corner, far from the hole
  await eventually(async () => (await state()).selection.join() === 'nested', { message: 'the masked group is selected at its corner' });
});

test('Ctrl+C with text selected in the Format panel copies that text', async () => {
  const probe = `combodeck-probe-${Date.now()}`;
  await ctx.app.evaluate(({ clipboard }, p) => clipboard.writeText(p), probe);
  if ((await ctx.app.evaluate(({ clipboard }) => clipboard.readText())) !== probe) return; // another program holds the clipboard
  await exec('object.add', { slide: 'p1', object: { type: 'rect', id: 'box', x: 500, y: 300, width: 100, height: 80 } });
  await ctx.page.evaluate(() => window.__combodeckDebug.select(['box']));
  await eventually(async () => (await state()).selection.join() === 'box', { message: 'box selected' });
  // Select the panel heading's text, as a mouse drag over it would.
  const selected = await ctx.page.evaluate(() => {
    const h = document.querySelector('.properties h2');
    const range = document.createRange();
    range.selectNodeContents(h);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  });
  assert.ok(selected.trim().length > 0);
  await ctx.page.keyboard.press('Control+c');
  await eventually(async () => (await ctx.app.evaluate(({ clipboard }) => clipboard.readText())) === selected, { message: 'the panel text is on the clipboard' });
});
