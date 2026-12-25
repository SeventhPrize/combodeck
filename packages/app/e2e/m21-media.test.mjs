// M21 end-to-end: videos and animated GIFs (decision 0026). The editor shows the frame a picture
// chose; the Properties panel picks that frame and how the video plays; the slide show plays the
// video and the GIF; PNG export (through the CLI, as an agent would) prints the chosen frame.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { APP_DIR, DEMO, eventually, launchOn } from './helpers.mjs';
import { decodePng } from './png.mjs';
import { solidWebm } from './webm.mjs';

const CLI = resolve(APP_DIR, '../cli/bin/combodeck.mjs');

/**
 * A 4 × 4 GIF of solid frames, each `[colour index, delay in 1/100 s]`, colours red then blue.
 * The LZW data sends a clear code before every pixel, so the code size never grows.
 */
function gif(frames) {
  const bytes = [...Buffer.from('GIF89a'), 4, 0, 4, 0, 0xf0, 0, 0, 255, 0, 0, 0, 0, 255];
  bytes.push(0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (const [index, delay] of frames) {
    bytes.push(0x21, 0xf9, 4, 0, delay & 0xff, delay >> 8, 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0, 4, 0, 4, 0, 0);
    const codes = [];
    for (let i = 0; i < 16; i++) codes.push(4, index);
    codes.push(5);
    const data = [];
    let acc = 0;
    let bits = 0;
    for (const c of codes) {
      acc |= c << bits;
      bits += 3;
      while (bits >= 8) {
        data.push(acc & 0xff);
        acc >>= 8;
        bits -= 8;
      }
    }
    if (bits > 0) data.push(acc & 0xff);
    bytes.push(2, data.length, ...data, 0);
  }
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

function runCli(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('error', fail);
    child.on('exit', (code) => done({ code, err }));
  });
}

let ctx;
let tmp;
before(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'combodeck-e2e-'));
  const deck = join(tmp, 'demo.combodeck');
  await cp(DEMO, deck, { recursive: true });
  await mkdir(join(deck, 'assets'), { recursive: true });
  // Red for 1 s, then blue for 1 s.
  await writeFile(join(deck, 'assets', 'two.gif'), gif([[0, 100], [1, 100]]));
  const { app, page } = await launchOn(deck);
  ctx = { app, page, deck };
  await eventually(async () => (await page.title()) === 'ComboDeck demo — ComboDeck', { message: 'deck open' });
  // A WebM encoded in the page: red for 1 s, then blue for 1 s.
  const webm = await solidWebm(page);
  await writeFile(join(deck, 'assets', 'clip.webm'), webm);
});
after(async () => {
  await ctx?.app.close();
  await rm(tmp, { recursive: true, force: true });
});

const doc = () => ctx.page.evaluate(() => window.__combodeckDebug.session.deck);
const state = () => ctx.page.evaluate(() => ({ current: window.__combodeckDebug.state().currentSlideId, selection: window.__combodeckDebug.state().selection }));
const exec = (id, args) => ctx.page.evaluate(([i, a]) => window.__combodeckDebug.session.execute(i, a), [id, args]);
const objectOf = async (slide, id) => (await doc()).slides.find((s) => s.id === slide).objects.find((o) => o.id === id);
const go = async (id) => {
  await ctx.page.locator(`.sidebar .thumb[data-slide-id="${id}"]`).click();
  await eventually(async () => (await state()).current === id, { message: `slide ${id} shown` });
};
const click = async (id) => {
  await ctx.page.getByTestId('slide-canvas').locator(`[data-object-id="${id}"]`).first().click({ position: { x: 5, y: 5 } });
  await eventually(async () => (await state()).selection.join() === id, { message: `${id} selected` });
};
/** The colour at the middle of the image the canvas shows for `id`, as `r,g,b`. */
const shownColour = (id) =>
  ctx.page.getByTestId('slide-canvas').locator(`[data-object-id="${id}"] img`).first().evaluate(async (img) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const [r, gr, b] = g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
    return `${r > 128 ? 'R' : ''}${gr > 128 ? 'G' : ''}${b > 128 ? 'B' : ''}`;
  });

test('the editor shows the frame a GIF or video chose, picked in the panel', async () => {
  await exec('slide.add', { id: 'm1' });
  await exec('object.add', { slide: 'm1', object: { type: 'image', id: 'g', x: 100, y: 100, width: 200, height: 150, fit: 'fill', src: 'assets/two.gif' } });
  await exec('object.add', { slide: 'm1', object: { type: 'image', id: 'v', x: 400, y: 100, width: 200, height: 150, fit: 'fill', src: 'assets/clip.webm' } });
  await go('m1');
  await eventually(async () => (await shownColour('g')) === 'R', { message: 'GIF shows its first frame', timeout: 10000 });
  await eventually(async () => (await shownColour('v')) === 'R', { message: 'video shows its first frame', timeout: 10000 });
  assert.match(await ctx.page.getByTestId('slide-canvas').locator('[data-object-id="v"]').textContent(), /Video/);

  await click('g');
  await eventually(async () => /The GIF is 2 s long at 4 × 4 pixels/.test(await ctx.page.getByTestId('media-info').textContent()), { message: 'GIF info', timeout: 10000 });
  const frame = ctx.page.getByRole('textbox', { name: 'Frame shown when not playing' });
  await frame.fill('1.5');
  await frame.press('Enter');
  await eventually(async () => (await objectOf('m1', 'g')).media?.frame === 1.5, { message: 'frame set' });
  await eventually(async () => (await shownColour('g')) === 'B', { message: 'GIF shows the frame at 1.5 s', timeout: 10000 });

  await click('v');
  await eventually(async () => /The video is/.test(await ctx.page.getByTestId('media-info').textContent()), { message: 'video info', timeout: 10000 });
  // Scrub the preview to 1.4 s and keep that frame.
  await ctx.page.getByTestId('media-preview').evaluate(async (v) => {
    v.currentTime = 1.4;
    await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
  });
  await ctx.page.getByRole('button', { name: "Show the preview's current frame when not playing" }).click();
  await eventually(async () => Math.abs(((await objectOf('m1', 'v')).media?.frame ?? 0) - 1.4) < 0.01, { message: 'frame from the preview' });
  await eventually(async () => (await shownColour('v')) === 'B', { message: 'video shows the frame at 1.4 s', timeout: 10000 });

  await ctx.page.getByRole('checkbox', { name: 'Play the video again from the start when it ends' }).check();
  await ctx.page.getByRole('checkbox', { name: 'Play the video without sound' }).check();
  await eventually(async () => {
    const m = (await objectOf('m1', 'v')).media;
    return m?.loop === true && m?.muted === true && m?.autoplay === true;
  }, { message: 'video settings saved' });
});

test('the slide show plays the video and the GIF', async () => {
  await ctx.page.evaluate(() => window.__combodeckDebug.runAppCommand('show.fromCurrent'));
  const show = ctx.page.getByTestId('presenter');
  await show.waitFor();
  const video = show.locator('video[data-media="video"]');
  await video.waitFor();
  await eventually(async () => video.evaluate((v) => !v.paused && v.currentTime > 0.2 && v.muted && v.loop === false), { message: 'video plays', timeout: 10000 });
  assert.equal(await show.locator('img[data-media="gif"]').count(), 1);
  await ctx.page.keyboard.press('Escape');
  await show.waitFor({ state: 'detached' });
});

test('PNG export through the CLI prints the chosen frames', async () => {
  // The deck autosaves; render the saved deck as an agent would.
  await eventually(async () => {
    const slide = JSON.parse(await readFile(join(ctx.deck, 'slides', 'm1.json'), 'utf8'));
    return slide.objects.find((o) => o.id === 'g')?.media?.frame === 1.5;
  }, { message: 'deck saved', timeout: 10000 });
  const out = join(tmp, 'png');
  await mkdir(out, { recursive: true });
  const r = await runCli(['render', ctx.deck, '--png', '-o', out, '--dpi', '72', '--slides', 'm1', '--no-refresh']);
  assert.equal(r.code, 0, r.err);
  const png = decodePng(await readFile(join(out, 'm1.png')));
  const colour = (x, y) => {
    const [red, g, b] = png.pixel(x, y);
    return `${red > 128 ? 'R' : ''}${g > 128 ? 'G' : ''}${b > 128 ? 'B' : ''}`;
  };
  assert.equal(colour(200, 175), 'B', 'GIF at 1.5 s');
  assert.equal(colour(500, 175), 'B', 'video at 1.4 s');
  // The first frame, once the GIF goes back to 0 s.
  await exec('image.setMedia', { slide: 'm1', id: 'g', media: { frame: 0 } });
  await eventually(async () => JSON.parse(await readFile(join(ctx.deck, 'slides', 'm1.json'), 'utf8')).objects[0].media.frame === 0, { message: 'saved', timeout: 10000 });
  assert.equal((await runCli(['render', ctx.deck, '--png', '-o', out, '--dpi', '72', '--slides', 'm1', '--no-refresh'])).code, 0);
  assert.equal(decodePng(await readFile(join(out, 'm1.png'))).pixel(200, 175).slice(0, 3).join(), '255,0,0');
});
