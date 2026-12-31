/**
 * PDF figures (decision 0015): one page of a PDF converted to SVG with `pdftocairo -svg` (poppler),
 * the same tool the LaTeX boxes use. The SVG keeps text and curves as vectors.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './latex.ts';

export type PdfSvgResult = { ok: true; svg: string } | { ok: false; message: string; missingTool?: string };

/** Convert page `page` (1-based) of a PDF to SVG. */
export async function pdfPageToSvg(bytes: Uint8Array, page = 1, timeoutMs = 60_000): Promise<PdfSvgResult> {
  const work = await mkdtemp(join(tmpdir(), 'combodeck-pdf-'));
  try {
    await writeFile(join(work, 'in.pdf'), bytes);
    const r = await run('pdftocairo', ['-svg', '-f', String(page), '-l', String(page), 'in.pdf', 'out.svg'], work, process.env, timeoutMs);
    if (r.missing) return { ok: false, missingTool: 'pdftocairo', message: 'pdftocairo was not found: install poppler-utils to show PDF figures' };
    if (r.timedOut) return { ok: false, message: `pdftocairo took longer than ${Math.round(timeoutMs / 1000)} s and was stopped` };
    if (r.code !== 0) return { ok: false, message: `pdftocairo failed: ${r.output.trim().split('\n')[0] ?? ''}` };
    const svg = await readFile(join(work, 'out.svg'), 'utf8').catch(() => '');
    if (!svg.includes('<svg')) return { ok: false, message: `page ${page} could not be converted` };
    return { ok: true, svg };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}
