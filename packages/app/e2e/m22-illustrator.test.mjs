// M22 end-to-end: Illustrator depth (decision 0027). Pathfinder and the other drawing commands
// from the Shape Format tab, gradient fills from the Format panel, and text converted to outlines
// that look the same as the text did (compared pixel by pixel).
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { DEMO, eventually, launchOn } from './helpers.mjs';
import { decodePng } from './png.mjs';

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  await exec('slide.add', { id: 'd1' });
  await go('d1');
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () => ctx.page.evaluate(() => ({ current: window.__combodeckDebug.state().currentSlideId, selection: window.__combodeckDebug.state().selection }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const objects = async () => (await doc()).slides.find((s) => s.id === 'd1').objects;
const objectOf = async (id) => (await objects()).find((o) => o.id === id);
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const select = async (ids) => {
  await ctx.page.evaluate((i) => window.__combodeckDebug.select(i), ids);
  await eventually(async () => (await state()).selection.join() === ids.join(), { message: `${ids} selected` });
};
const clear = async () => {
  for (const o of await objects()) await exec('object.delete', { slide: 'd1', ids: [o.id] });
};
const tab = async (name) => ctx.page.getByRole('tab', { name }).click();
const ribbon = (name) => ctx.page.locator(`.ribbon-body button[aria-label="${name}"]`);

/** Pixels of the canvas inside slide box `b` (points), as a mask of dark "ink". */
async function ink(b) {
  const slide = ctx.page.getByTestId('slide-canvas').locator('.cd-slide').first();
  const r = await slide.boundingBox();
  const { slideSize } = await doc();
  const k = r.width / slideSize.width;
  const clip = { x: r.x + b.x * k, y: r.y + b.y * k, width: b.width * k, height: b.height * k };
  const png = decodePng(await ctx.page.screenshot({ clip}));
  const mask = new Uint8Array(png.width * png.height);
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const [red, g, bl] = png.pixel(x, y);
    mask[y * png.width + x] = red + g + bl < 300 ? 1 : 0;
  }
  return { mask, width: png.width, height: png.height };
}

function compare(a, b) {
  let both = 0;
  let either = 0;
  let na = 0;
  let nb = 0;
  let ax = 0;
  let ay = 0;
  let bx = 0;
  let by = 0;
  for (let i = 0; i < a.mask.length; i++) {
    const x = i % a.width;
    const y = Math.floor(i / a.width);
    if (a.mask[i]) (na++, (ax += x), (ay += y));
    if (b.mask[i]) (nb++, (bx += x), (by += y));
    if (a.mask[i] && b.mask[i]) both++;
    if (a.mask[i] || b.mask[i]) either++;
  }
  return { overlap: both / either, count: nb / na, dx: bx / nb - ax / na, dy: by / nb - ay / na, ink: na };
}

test('pathfinder unites shapes from the Shape Format tab, and undo brings them back', async () => {
  await exec('object.add', { slide: 'd1', object: { type: 'rect', id: 'a', x: 100, y: 100, width: 100, height: 100, fill: '#ff0000' } });
  await exec('object.add', { slide: 'd1', object: { type: 'ellipse', id: 'b', x: 150, y: 120, width: 100, height: 100, fill: '#00ff00' } });
  await select(['a', 'b']);
  await tab('Draw');
  await ribbon('Unite Shapes').click();
  await eventually(async () => (await objects()).length === 1, { message: 'one path' });
  const p = await objectOf('b');
  assert.equal(p.type, 'path');
  assert.equal(p.fill, '#00ff00');
  assert.deepEqual((await state()).selection, ['b']);
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('edit.undo'));
  await eventually(async () => (await objects()).map((o) => o.type).join() === 'rect,ellipse', { message: 'undone' });

  await select(['a', 'b']);
  await ribbon('Subtract Front Shapes').click();
  await eventually(async () => (await objects()).length === 1, { message: 'subtracted' });
  const s = await objectOf('a');
  assert.equal(s.fill, '#ff0000');
  // The oval's bite out of the rectangle is part of the outline now.
  assert.ok(s.points.length > 8, `curved bite (${s.points.length} points)`);
  await clear();
});

test('the Format panel sets a linear or radial gradient fill', async () => {
  await exec('object.add', { slide: 'd1', object: { type: 'rect', id: 'r', x: 100, y: 100, width: 200, height: 100, fill: 'accent1' } });
  await select(['r']);
  await ctx.page.getByRole('combobox', { name: 'Fill type' }).selectOption('linear');
  await eventually(async () => (await objectOf('r')).gradient?.stops?.[0]?.color === 'accent1', { message: 'gradient from the fill' });
  await ctx.page.getByTestId('gradient-fields').waitFor();
  const angle = ctx.page.getByRole('textbox', { name: 'Angle' });
  await angle.fill('90');
  await angle.press('Enter');
  await eventually(async () => (await objectOf('r')).gradient.angle === 90, { message: 'angle' });
  await ctx.page.getByRole('button', { name: 'Add a color stop' }).click();
  await eventually(async () => (await objectOf('r')).gradient.stops.length === 3, { message: 'three stops' });
  assert.equal((await objectOf('r')).gradient.stops[1].offset, 0.5);
  const canvas = ctx.page.getByTestId('slide-canvas');
  assert.equal(await canvas.locator('[data-object-id="r"] linearGradient stop').count(), 3);
  await ctx.page.getByRole('combobox', { name: 'Fill type' }).selectOption('radial');
  await eventually(async () => (await canvas.locator('[data-object-id="r"] radialGradient').count()) === 1, { message: 'radial drawn' });
  await ctx.page.getByRole('combobox', { name: 'Fill type' }).selectOption('solid');
  await eventually(async () => (await objectOf('r')).gradient === undefined, { message: 'solid again' });
  assert.equal((await objectOf('r')).fill, 'accent1');
  await clear();
});

test('text converted to outlines looks the same: letters, an equation, a bullet and an underline', async () => {
  // Chromium on Linux rounds glyph positions to whole pixels, so its text sits up to about 1.3 px
  // from the exact outlines; Windows places glyphs at fractions of a pixel.
  const near = process.platform === 'linux' ? 1.5 : 0.75;
  const para = (...content) => ({ type: 'paragraph', content });
  const content = {
    type: 'doc',
    content: [
      para({ type: 'text', text: 'Hag fy ' }, { type: 'inlineMath', attrs: { latex: 'x^2' } }),
      { type: 'bulletList', content: [{ type: 'listItem', content: [para({ type: 'text', text: 'Item', marks: [{ type: 'underline' }] })] }] },
    ],
  };
  const box = { x: 60, y: 60, width: 400, height: 160 };
  await exec('object.add', { slide: 'd1', object: { type: 'text', id: 't', ...box, rotation: 0, content, style: { fontSize: 40, color: '#000000' } } });
  await eventually(async () => (await ctx.page.getByTestId('slide-canvas').locator('[data-object-id="t"] mjx-container svg').count()) === 1, { message: 'equation drawn', timeout: 10000 });
  await ctx.page.evaluate(() => document.fonts.ready);
  await select([]);
  const before = await ink(box);
  assert.ok(before.mask.reduce((a, b) => a + b, 0) > 500, 'the text has ink');

  await select(['t']);
  await tab('Draw');
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('shape.textToOutlines')); // off the ribbon (decision 0034); the palette has it
  await eventually(async () => (await objectOf('t'))?.type === 'path', { message: 'converted', timeout: 10000 });
  const p = await objectOf('t');
  assert.equal(p.fillRule, 'nonzero');
  assert.equal(p.fill, '#000000');
  assert.ok(p.contours.length > 10, `many letter outlines (${p.contours.length})`);
  await select([]);
  const after = await ink(box);
  const c = compare(before, after);
  assert.ok(c.overlap > 0.75, `outlines cover the same pixels as the text (${c.overlap.toFixed(3)})`);
  assert.ok(Math.abs(c.count - 1) < 0.15, `as much ink (${c.count.toFixed(3)})`);
  assert.ok(Math.abs(c.dx) < near && Math.abs(c.dy) < near, `in the same place (${c.dx.toFixed(2)}, ${c.dy.toFixed(2)})`);

  // A rotated box turns its outlines with it.
  await clear();
  await exec('object.add', { slide: 'd1', object: { type: 'text', id: 'u', x: 250, y: 150, width: 160, height: 60, rotation: 30, content: { type: 'doc', content: [para({ type: 'text', text: 'Turn' })] }, style: { fontSize: 40, color: '#000000' } } });
  await eventually(async () => (await ctx.page.getByTestId('slide-canvas').locator('[data-object-id="u"]').textContent()) === 'Turn', { message: 'rotated box drawn' });
  await ctx.page.evaluate(() => document.fonts.ready);
  await select([]);
  const area = { x: 200, y: 60, width: 260, height: 240 };
  const turned = await ink(area);
  assert.ok(turned.mask.reduce((a, b) => a + b, 0) > 200, 'the rotated text has ink');
  await select(['u']);
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('shape.textToOutlines')); // off the ribbon (decision 0034); the palette has it
  await eventually(async () => (await objectOf('u'))?.type === 'path', { message: 'rotated converted', timeout: 10000 });
  await select([]);
  const t = compare(turned, await ink(area));
  assert.ok(t.overlap > 0.75 && Math.abs(t.dx) < near && Math.abs(t.dy) < near, `rotated outlines match (${t.overlap.toFixed(3)}, ${t.dx.toFixed(2)}, ${t.dy.toFixed(2)})`);
  await clear();
});

test('outline stroke, opacity mask and recolor', async () => {
  await clear();
  await exec('object.add', { slide: 'd1', object: { type: 'line', id: 'l', x1: 100, y1: 100, x2: 300, y2: 100, stroke: { color: '#0000ff', width: 6 }, endArrow: 'triangle' } });
  await select(['l']);
  await tab('Draw');
  await ribbon('Outline Stroke').click();
  await eventually(async () => (await objectOf('l')).type === 'path', { message: 'outlined' });
  assert.deepEqual([(await objectOf('l')).fill, (await objectOf('l')).stroke], ['#0000ff', null]);

  await exec('object.add', { slide: 'd1', object: { type: 'rect', id: 'm', x: 80, y: 80, width: 260, height: 40, gradient: { stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] } } });
  await select(['l', 'm']);
  await ribbon('Make Opacity Mask').click();
  await eventually(async () => (await objects()).length === 1 && (await objects())[0].mask?.mode === 'luminance', { message: 'masked group' });
  const g = (await objects())[0];
  assert.equal(await ctx.page.getByTestId('slide-canvas').locator(`[data-object-id="${g.id}"] mask`).count(), 1);
  await ctx.page.getByRole('checkbox', { name: 'Invert the mask' }).check();
  await eventually(async () => (await objects())[0].mask.invert === true, { message: 'inverted' });

  await ribbon('Recolor').click();
  const dialog = ctx.page.getByRole('dialog', { name: 'Recolor' });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.recolor-row[data-color="#0000ff"]').count(), 1);
  await dialog.getByRole('button', { name: 'New color for #0000ff' }).click();
  await ctx.page.locator('.swatch[data-color="#ff0000"]').first().click();
  await dialog.getByRole('button', { name: 'Change 1 color' }).click();
  await eventually(async () => (await objects())[0].children.find((c) => c.id === 'l').fill === '#ff0000', { message: 'recolored' });
  await ribbon('Release Clipping or Opacity Mask').click();
  await eventually(async () => (await objects())[0].mask === undefined, { message: 'released' });
});
