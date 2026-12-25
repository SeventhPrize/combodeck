/**
 * Window-less export for the CLI (`combodeck export` / `combodeck render`): the CLI starts
 * Electron with `COMBODECK_EXPORT=<job JSON>`; we render with the same print page as the app's
 * own export, write the files, print one `COMBODECK_EXPORT_OK <json>` line and exit.
 */
import { formatBundleErrors, walkObjects, type Deck } from '@combodeck/core';
import { loadBundle, writeFileAtomic } from '@combodeck/core/node';
import { join, resolve } from 'node:path';
import { renderPdf, renderPngs } from './exportPdf.ts';
import { liveUrls, setDeckDir } from './pictures.ts';

export interface ExportJob {
  /** Deck bundle folder. */
  deck: string;
  /** Write a PDF here. */
  pdf?: string;
  /** Write `<slide id>.png` files into `dir`. */
  png?: { dir: string; dpi: number };
  /** Only these slides (default: all, in deck order). */
  slides?: string[];
}

export function exportJobFromEnv(): ExportJob | null {
  const raw = process.env['COMBODECK_EXPORT'];
  return raw ? (JSON.parse(raw) as ExportJob) : null;
}

/** Run the job; returns the process exit code. */
export async function runExportJob(job: ExportJob): Promise<number> {
  try {
    const dir = resolve(job.deck);
    const loaded = await loadBundle(dir);
    if (!loaded.ok) {
      console.error(`COMBODECK_EXPORT_ERROR the deck is not valid:\n${formatBundleErrors(loaded.errors)}`);
      return 2;
    }
    let deck: Deck = loaded.deck;
    if (job.slides) {
      const missing = job.slides.filter((id) => !deck.slides.some((s) => s.id === id));
      if (missing.length) {
        console.error(`COMBODECK_EXPORT_ERROR no such slide: ${missing.join(', ')}`);
        return 2;
      }
      deck = { ...deck, slides: job.slides.map((id) => deck.slides.find((s) => s.id === id)!) };
    }
    setDeckDir(dir);
    const liveIds = deck.slides.flatMap((s) =>
      [...walkObjects(s.objects)].filter((o) => o.type === 'image' && o.live).map((o) => o.id),
    );
    const live = await liveUrls(liveIds);
    const json = JSON.stringify(deck);
    const files: string[] = [];
    if (job.pdf) {
      const out = resolve(job.pdf);
      await writeFileAtomic(out, await renderPdf(json, live));
      files.push(out);
    }
    if (job.png) {
      const pngs = await renderPngs(json, live, job.png.dpi);
      for (const [i, png] of pngs.entries()) {
        const out = join(resolve(job.png.dir), `${deck.slides[i]!.id}.png`);
        await writeFileAtomic(out, png);
        files.push(out);
      }
    }
    console.log(`COMBODECK_EXPORT_OK ${JSON.stringify({ files })}`);
    return 0;
  } catch (e) {
    console.error(`COMBODECK_EXPORT_ERROR ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    return 1;
  }
}
