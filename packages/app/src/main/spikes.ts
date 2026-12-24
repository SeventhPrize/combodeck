// Main-process runner for the M0 spikes. Drives the spike page with real input events,
// collects measurements, screenshots and PDFs into an output folder, then exits.
// Throwaway: see docs/decisions/ for what was learned.
import { app, type BrowserWindow } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LiveFileWatcher } from './liveFile.ts';

let liveFiles: LiveFileWatcher;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function js<T>(win: BrowserWindow, code: string): Promise<T> {
  return win.webContents.executeJavaScript(code, true) as Promise<T>;
}

async function click(win: BrowserWindow, x: number, y: number): Promise<void> {
  const wc = win.webContents;
  const p = { x: Math.round(x), y: Math.round(y) };
  wc.sendInputEvent({ type: 'mouseMove', ...p });
  wc.sendInputEvent({ type: 'mouseDown', ...p, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', ...p, button: 'left', clickCount: 1 });
  await sleep(120);
}

async function typeText(win: BrowserWindow, text: string): Promise<void> {
  for (const ch of text) {
    win.webContents.sendInputEvent({ type: 'char', keyCode: ch });
    await sleep(15);
  }
  await sleep(100);
}

async function key(win: BrowserWindow, keyCode: string, modifiers: Array<'control' | 'shift'> = []): Promise<void> {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  await sleep(100);
}

async function screenshot(win: BrowserWindow, file: string): Promise<void> {
  const image = await win.webContents.capturePage();
  await writeFile(file, image.toPNG());
}

interface Target {
  id: number;
  x: number;
  y: number;
  char: string;
}

async function runS1(win: BrowserWindow, out: string): Promise<unknown> {
  const results: unknown[] = [];
  for (const host of ['overlay', 'foreignObject'] as const) {
    for (const zoom of [0.37, 1, 3]) {
      for (const rotation of [0, 30]) {
        await js(win, `window.__spike.setView(${JSON.stringify({ host, zoom, rotation })})`);
        await sleep(500);
        await js(win, 'window.__spike.scrollToBox()');
        await sleep(300);
        const targets = await js<Target[]>(win, 'window.__spike.targets(24)');
        const hit = await js<number>(win, `window.__spike.hitTest(${JSON.stringify(targets)})`);
        let clickOk = 0;
        const misses: unknown[] = [];
        for (const t of targets) {
          // PM scrolls the selection into view after a click; restore the scroll state the
          // targets were measured in, then re-measure, so each click is independent.
          await js(win, 'window.__spike.scrollToBox()');
          await sleep(60);
          const p = (await js<{ x: number; y: number } | null>(win, `window.__spike.point(${t.id})`)) ?? t;
          await click(win, p.x, p.y);
          const r = await js<{ ok: boolean; expected: number; got: number | null; sameNode: boolean }>(
            win,
            `window.__spike.check(${t.id})`,
          );
          if (r.ok) clickOk++;
          else misses.push({ char: t.char, ...r });
        }
        await screenshot(win, join(out, `s1-${host}-z${zoom}-r${rotation}.png`));
        results.push({ host, zoom, rotation, targets: targets.length, hitTestOk: hit, clickOk, misses: misses.slice(0, 5) });
      }
    }
  }
  const pdfs: string[] = [];
  for (const host of ['overlay', 'foreignObject'] as const) {
    await js(win, `window.__spike.setView(${JSON.stringify({ host, zoom: 1, rotation: 30 })})`);
    await sleep(500);
    const pdf = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const file = join(out, `s1-${host}.pdf`);
    await writeFile(file, pdf);
    pdfs.push(file);
  }
  return { results, pdfs };
}

async function runS2(win: BrowserWindow, out: string): Promise<unknown> {
  await js(win, 'window.__spike.ready()');
  await js(win, 'window.__spike.focusEnd()');
  await sleep(200);
  // 1. Markdown-style input rule: typing $...$ converts to a math node.
  await typeText(win, String.raw`where $\alpha+\beta$ holds, $x$ x and $5 and $10 stay text.`);
  await js(win, 'window.__spike.waitMath()');
  const afterTyping = await js<unknown>(win, 'window.__spike.mathNodes()');
  // 2. Programmatic inserts for baseline, macros and error detection.
  for (const latex of [
    String.raw`\frac{a}{b}`,
    String.raw`\norm{v}_2 \le \R \cdot \E[X] + \argmin_x \Tr(A)`,
    String.raw`\undefinedmacro x`,
  ]) {
    await js(win, `window.__spike.insertMath(${JSON.stringify(latex)})`);
  }
  await js(win, 'window.__spike.waitMath()');
  const nodes = await js<unknown>(win, 'window.__spike.mathNodes()');
  const baseline = await js<unknown>(win, 'window.__spike.measureBaseline()');
  const timing = await js<unknown>(win, 'window.__spike.timing()');
  await screenshot(win, join(out, 's2-editor.png'));
  // 3. Click a math node, replace its source in the popover, apply with Enter.
  const rect = await js<{ x: number; y: number } | null>(win, 'window.__spike.mathCenter(0)');
  let popover: unknown = null;
  if (rect) {
    await click(win, rect.x, rect.y);
    await sleep(300);
    const opened = await js<unknown>(win, 'window.__spike.popoverState()');
    await key(win, 'A', ['control']);
    await typeText(win, String.raw`\gamma^2`);
    await sleep(400);
    const editing = await js<unknown>(win, 'window.__spike.popoverState()');
    await screenshot(win, join(out, 's2-popover.png'));
    await key(win, 'Return');
    await sleep(300);
    const closed = await js<unknown>(win, 'window.__spike.popoverState()');
    popover = { opened, editing, closed, nodesAfter: await js<unknown>(win, 'window.__spike.mathNodes()') };
  }
  const pdf = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  await writeFile(join(out, 's2.pdf'), pdf);
  return { afterTyping, nodes, baseline, timing, popover, fontFilesLoaded: await js<unknown>(win, 'window.__spike.fontLoads()') };
}

interface WriterLog {
  frame: string;
  doneAt: number;
}

async function runS3Writer(win: BrowserWindow, out: string, name: string, cmd: string, script: string, extra: string[] = []): Promise<unknown> {
  const target = join(out, `live-${name}.png`);
  const logFile = join(out, `s3-${name}-writer.json`);
  await js(win, 'window.__spike.reset()');
  await js(win, `window.__spike.watch(${JSON.stringify(target)})`);
  await sleep(300);
  const { spawn } = await import('node:child_process');
  const code = await new Promise<number | null>((resolve) => {
    const child = spawn(cmd, [join(app.getAppPath(), 'scripts', script), target, logFile, '30', ...extra], { stdio: 'ignore' });
    child.on('exit', resolve);
    child.on('error', () => resolve(-1));
  });
  await sleep(2000);
  const { readFile } = await import('node:fs/promises');
  const written = JSON.parse(await readFile(logFile, 'utf8')) as WriterLog[];
  const log = await js<{ shown: Array<{ frame: string | null; at: number }>; decodeErrors: number; brokenDisplayed: number }>(
    win,
    'window.__spike.log()',
  );
  const latencies: number[] = [];
  for (const s of log.shown) {
    const w = written.find((x) => x.frame === s.frame);
    if (w) latencies.push(s.at - w.doneAt);
  }
  latencies.sort((a, b) => a - b);
  const q = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor(p * latencies.length))] ?? null;
  await screenshot(win, join(out, `s3-${name}.png`));
  return {
    writer: name,
    exitCode: code,
    framesWritten: written.length,
    framesShown: log.shown.length,
    lastFrameShown: log.shown.at(-1)?.frame === written.at(-1)?.frame,
    decodeErrors: log.decodeErrors,
    brokenDisplayed: log.brokenDisplayed,
    latencyMs: { median: q(0.5), p95: q(0.95), max: latencies.at(-1) ?? null },
  };
}

async function runS3(win: BrowserWindow, out: string): Promise<unknown> {
  const before = liveFiles.retriedReads;
  const adversarial = await runS3Writer(win, out, 'chunked', 'node', 'spike-s3-writer.mjs');
  const slowBefore = liveFiles.retriedReads;
  const slow = { ...(await runS3Writer(win, out, 'slow', 'node', 'spike-s3-writer.mjs', ['400'])) as object, incompleteReadsRetried: liveFiles.retriedReads - slowBefore };
  const python = process.env['COMBODECK_SPIKE_PYTHON'];
  const mpl = python ? await runS3Writer(win, out, 'matplotlib', python, 'spike-s3-mpl.py') : 'skipped (no COMBODECK_SPIKE_PYTHON)';
  return { adversarial, slow, matplotlib: mpl, incompleteReadsRetried: liveFiles.retriedReads - before };
}

async function runS4(win: BrowserWindow, out: string): Promise<unknown> {
  const sizes = { '16x9': { width: 960, height: 540 }, A0: { width: (841 * 72) / 25.4, height: (1189 * 72) / 25.4 } };
  const files: string[] = [];
  for (const [name, size] of Object.entries(sizes)) {
    await js(win, `window.__spike.setPage(${JSON.stringify(size)})`);
    for (let i = 0; i < 50 && !(await js<boolean>(win, 'window.__spike.ready()')); i++) await sleep(100);
    await sleep(500);
    const t0 = Date.now();
    const pdf = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    const file = join(out, `s4-${name}.pdf`);
    await writeFile(file, pdf);
    files.push(`${file} (${Date.now() - t0} ms, ${pdf.length} bytes)`);
    // Same page, size passed explicitly in inches instead of via CSS @page.
    const explicit = await win.webContents.printToPDF({
      pageSize: { width: size.width / 72, height: size.height / 72 },
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    await writeFile(join(out, `s4-${name}-explicit.pdf`), explicit);
  }
  return { files };
}

export async function runSpike(win: BrowserWindow, spike: string, out: string, live: LiveFileWatcher): Promise<void> {
  liveFiles = live;
  await mkdir(out, { recursive: true });
  try {
    win.show();
    win.focus();
    win.webContents.focus();
    await sleep(800);
    const runners: Record<string, (w: BrowserWindow, o: string) => Promise<unknown>> = { s1: runS1, s2: runS2, s3: runS3, s4: runS4 };
    const runner = runners[spike];
    const result = runner ? await runner(win, out) : { error: 'unknown spike' };
    await writeFile(join(out, `${spike}-results.json`), JSON.stringify(result, null, 2));
    console.log(`COMBODECK_SPIKE_DONE ${spike}`);
    app.exit(0);
  } catch (error) {
    console.error('COMBODECK_SPIKE_FAIL', error);
    app.exit(1);
  }
}
