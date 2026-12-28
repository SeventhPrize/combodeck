#!/usr/bin/env node
/**
 * Performance check on a 100-slide deck (M27, decision 0033).
 *
 *   pnpm perf [--keep] [--slides N]
 *
 * Builds a deck of 100 slides in a temp folder with the CLI: a master with a footer and a band;
 * sections; on every slide a title with math, a bullet list with inline and display math, and
 * shapes; a table every fifth slide, a code listing every seventh and two build steps every
 * fourth. Then it opens the deck in the built app (`pnpm build` first) and times opening it, going
 * to another slide, moving and dragging an object, typing, and the slide show. `--keep` keeps the
 * deck.
 */
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const app = join(repo, 'packages', 'app');
const keep = process.argv.includes('--keep');
const slidesArg = process.argv.indexOf('--slides');
const SLIDES = slidesArg > 0 ? Number(process.argv[slidesArg + 1]) : 100;

/** The command script that builds the deck. */
function steps() {
  const s = [];
  const add = (slide, object) => s.push({ command: 'object.add', args: { slide, object } });
  s.push({ command: 'slide.add', args: { id: 'master', hidden: true } });
  add('master', { type: 'text', id: 'footer', x: 36, y: 500, width: 600, height: 24, style: { fontSize: 11 }, content: 'Performance deck' });
  add('master', { type: 'rect', id: 'band', x: 0, y: 0, width: 960, height: 8, fill: 'accent1' });
  let last = 'master';
  let made = 0;
  let n = 0;
  while (made < SLIDES) {
    n++;
    const id = `s${n}`;
    s.push({ command: 'slide.add', args: { id, after: last, parent: 'master' } });
    last = id;
    made++;
    if (n % 8 === 1) s.push({ command: 'slide.setSection', args: { id, section: `Part ${Math.ceil(n / 8)}` } });
    add(id, { type: 'text', id: `${id}-t`, x: 48, y: 28, width: 864, height: 56, style: { fontFamily: 'heading', fontSize: 34, bold: true }, content: `Slide ${n}: the estimate $\\hat\\theta_{${n}}$` });
    add(id, {
      type: 'text',
      id: `${id}-b`,
      x: 48,
      y: 100,
      width: 520,
      height: 300,
      style: { fontSize: 20 },
      content: `- Let $X_i \\sim \\mathcal N(\\mu, \\sigma^2)$ for $i = 1, \\dots, ${n}$.\n- The mean $\\bar X = \\frac{1}{n}\\sum_i X_i$ is unbiased.\n- Its variance is $\\sigma^2 / n$, so $\\sqrt{n}(\\bar X - \\mu) \\to \\mathcal N(0, \\sigma^2)$.\n\n$$\\min_{\\beta} \\lVert y - X\\beta \\rVert_2^2 + \\lambda \\lVert \\beta \\rVert_1$$`,
    });
    add(id, { type: 'rect', id: `${id}-r`, x: 620, y: 110, width: 280, height: 160, cornerRadius: 12, fill: 'accent1' });
    add(id, { type: 'ellipse', id: `${id}-e`, x: 660, y: 300, width: 120, height: 120, fill: 'accent2' });
    add(id, { type: 'line', id: `${id}-l`, x1: 620, y1: 450, x2: 900, y2: 450 });
    if (n % 5 === 0) {
      const rows = Array.from({ length: 4 }, (_, r) => `| ${Array.from({ length: 4 }, (_, c) => (r * 7 + c * 3 + n) % 97).join(' | ')} |`);
      s.push({ command: 'slide.addMarkdown', args: { slide: id, x: 620, y: 290, width: 300, markdown: `| a | b | c | d |\n|---|--:|--:|--:|\n${rows.join('\n')}` } });
    }
    if (n % 7 === 0) s.push({ command: 'slide.addMarkdown', args: { slide: id, x: 48, y: 410, width: 520, markdown: '```python\ndef mean(xs):\n    return sum(xs) / len(xs)\n```' } });
    if (n % 4 === 0 && made + 2 <= SLIDES) {
      for (let k = 1; k <= 2; k++) {
        const step = `${id}-step${k}`;
        s.push({ command: 'slide.add', args: { id: step, after: last, parent: id } });
        last = step;
        made++;
        add(step, { type: 'text', id: `${step}-x`, x: 620, y: 40 + k * 30, width: 300, height: 30, style: { fontSize: 18 }, content: `Build step ${k}: $e^{i\\pi} + 1 = 0$` });
      }
    }
  }
  return s;
}

const tmp = await mkdtemp(join(tmpdir(), 'combodeck-perf-'));
const deck = join(tmp, 'perf.combodeck');
await mkdir(join(deck, 'slides'), { recursive: true });
await writeFile(
  join(deck, 'deck.json'),
  `${JSON.stringify({ format: 'combodeck', version: 1, title: 'Performance deck', units: 'in', slideSize: { width: 960, height: 540 }, slides: [] }, null, 2)}\n`,
);
const script = join(tmp, 'steps.json');
await writeFile(script, JSON.stringify(steps()));
const cli = join(repo, 'packages', 'cli', 'bin', 'combodeck.mjs');
const built = spawnSync(process.execPath, [cli, 'apply', deck, script], { stdio: ['ignore', 'ignore', 'inherit'] });
if (built.status !== 0) {
  console.error('combodeck apply failed');
  process.exit(1);
}

const { launchOn } = await import(pathToFileURL(join(app, 'e2e', 'helpers.mjs')).href);
const results = [];
const record = (what, value, unit = 'ms') => results.push({ what, value: Math.round(value * 10) / 10, unit });
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const max = (xs) => Math.max(...xs);
const frames = () => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));

const t0 = performance.now();
const { app: electron, page } = await launchOn(deck);
try {
  record('Open the deck (launch to editable canvas)', performance.now() - t0);
  const t1 = performance.now();
  await page.waitForFunction((count) => document.querySelectorAll('.sidebar .thumb').length >= count, SLIDES, { timeout: 120000 });
  await frames();
  record('All thumbnails in the slide list', performance.now() - t1);
  await page.waitForTimeout(2000);

  /** Run `body` (function source with `d`, `i`, `a`) in the page `n` times; each time ends after two frames. */
  const timeInPage = (n, body, arg) =>
    page.evaluate(
      async ({ n: count, src, a }) => {
        const f = new Function('d', 'i', 'a', src);
        const out = [];
        for (let i = 0; i < count; i++) {
          const t = performance.now();
          f(window.__combodeckDebug, i, a);
          await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
          out.push(performance.now() - t);
        }
        return out;
      },
      { n, src: body, a: arg },
    );

  const ids = await page.evaluate(() => [...document.querySelectorAll('.sidebar .thumb')].map((t) => t.getAttribute('data-slide-id')));
  const sw = await timeInPage(20, 'document.querySelector(`.sidebar .thumb[data-slide-id="${a[(i * 37 + 5) % a.length]}"]`).click();', ids);
  record('Jump to a far slide in the list (median of 20)', median(sw));
  record('Jump to a far slide in the list (slowest of 20)', max(sw));
  const steps = await timeInPage(20, "d.runAppCommand('slide.next');");
  record('Next slide, Alt+Right (median of 20)', median(steps));
  record('Next slide, Alt+Right (slowest of 20)', max(steps));

  const moves = await timeInPage(
    20,
    "const s = d.state().currentSlideId; const o = d.session.deck.slides.find((x) => x.id === s).objects[0]; d.session.execute('object.move', { slide: s, ids: [o.id], dx: 1, dy: 0 });",
  );
  record('Move an object (median of 20)', median(moves));
  record('Move an object (slowest of 20)', max(moves));

  // A drag: 30 pointer moves over the rectangle of slide s3.
  await page.locator('.sidebar .thumb[data-slide-id="s3"]').click();
  await page.waitForTimeout(300);
  const rect = await page.locator('[data-testid=slide-canvas] [data-object-id="s3-r"]').first().boundingBox();
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const tDrag = performance.now();
  for (let i = 1; i <= 30; i++) await page.mouse.move(cx + i * 3, cy + i);
  await frames();
  record('Drag an object: one pointer move (average of 30)', (performance.now() - tDrag) / 30);
  await page.mouse.up();
  await page.waitForTimeout(300);

  // Typing at the end of the body text of slide s3.
  await page.evaluate(() => window.__combodeckDebug.select(['s3-b']));
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ProseMirror');
  await page.keyboard.press('Control+End');
  const tType = performance.now();
  await page.keyboard.type('abcdefghijklmnopqrst');
  await frames();
  record('Type a character (average of 20)', (performance.now() - tType) / 20);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  const tShow = performance.now();
  await page.keyboard.press('F5');
  await page.getByTestId('presenter').waitFor();
  await frames();
  record('Start the slide show', performance.now() - tShow);
  const next = [];
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    await page.keyboard.press('ArrowRight');
    await frames();
    next.push(performance.now() - t);
  }
  record('Next slide in the show (median of 10)', median(next));
  await page.keyboard.press('Escape');

  // What the deck keeps alive, after a garbage collection (v1 review): without one, the number
  // also counts what the timed steps above left for the collector, and varies from run to run.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  record('JavaScript heap in use (after garbage collection)', usedSize / 1e6, 'MB');
} finally {
  await electron.close();
  if (keep) console.log(`Deck kept at ${deck}`);
  else await rm(tmp, { recursive: true, force: true });
}

console.log(`\nComboDeck performance, ${SLIDES} slides\n`);
for (const r of results) console.log(`${r.what.padEnd(52)} ${String(r.value).padStart(8)} ${r.unit}`);
