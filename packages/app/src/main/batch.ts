/**
 * Window-less export for the CLI (`combodeck export` / `combodeck render`): the CLI starts
 * Electron with `COMBODECK_EXPORT=<job JSON>`; we render with the same print page as the app's
 * own export, write the files, print one `COMBODECK_EXPORT_OK <json>` line and exit.
 */
import { latexUrls } from './latex.ts';
import { setCurrentProject } from './project.ts';
import { SheetSchema, effectiveMacros, formatBundleErrors, lastSteps, slideObjects, syncedDeck, visibleSlides, walkObjects, type Sheet } from '@combodeck/core';
import { loadBundle, loadProject, loadTheme, setDeckHome, writeFileAtomic } from '@combodeck/core/node';
import { join, resolve } from 'node:path';
import { renderCut, renderPdf, renderPngs } from './exportPdf.ts';
import { liveUrls, setDeckDir } from './pictures.ts';

export interface ExportJob {
  /** Deck bundle folder. */
  deck: string;
  /** Where paths that leave the deck resolve from: the `.cdh` the CLI unpacked `deck` from (decision 0044). */
  home?: string;
  /** Write a PDF here. */
  pdf?: string;
  /** Write `<slide id>.png` files into `dir`. */
  png?: { dir: string; dpi: number };
  /** Only these slides, in this order, hidden ones included (default: the visible slides, in deck order). */
  slides?: string[];
  /** Only the last build step of each frame (decision 0012); ignored with `slides`. */
  handout?: boolean;
  /** Notes pages: each slide with its speaker notes below (decision 0022). */
  notes?: boolean;
  /** Print sheet: the slides N-up on paper (`Sheet` fields, decision 0024); PDF only. */
  sheet?: Partial<Sheet>;
  /** Write `<slide id>.svg` or `.dxf` laser-cut files into `dir` (decision 0028). */
  cut?: { dir: string; format: 'svg' | 'dxf'; hairline?: boolean; fills?: boolean };
}

export function exportJobFromEnv(): ExportJob | null {
  const raw = process.env['COMBODECK_EXPORT'];
  return raw ? (JSON.parse(raw) as ExportJob) : null;
}

/** Run the job; returns the process exit code. */
export async function runExportJob(exportJob: ExportJob): Promise<number> {
  try {
    const dir = resolve(exportJob.deck);
    if (exportJob.home) setDeckHome(dir, exportJob.home);
    const loaded = await loadBundle(dir);
    if (!loaded.ok) {
      console.error(`COMBODECK_EXPORT_ERROR the deck is not valid:\n${formatBundleErrors(loaded.errors)}`);
      return 2;
    }
    const deck = loaded.deck;
    if (exportJob.slides) {
      const missing = exportJob.slides.filter((id) => !deck.slides.some((s) => s.id === id));
      if (missing.length) {
        console.error(`COMBODECK_EXPORT_ERROR no such slide: ${missing.join(', ')}`);
        return 2;
      }
    }
    // The whole deck goes to the print page (slides inherit from their parents); only these are drawn.
    const pages = exportJob.slides
      ? exportJob.slides.map((id) => deck.slides.find((s) => s.id === id)!)
      : exportJob.handout
        ? lastSteps(deck)
        : visibleSlides(deck);
    if (pages.length === 0) {
      console.error('COMBODECK_EXPORT_ERROR no slides to export (every slide is hidden)');
      return 2;
    }
    setDeckDir(dir);
    const liveIds = pages.flatMap((s) =>
      [...walkObjects(slideObjects(deck, s))].filter((o) => o.type === 'image' && o.live).map((o) => o.id),
    );
    const live = { ...(await liveUrls(liveIds)), ...(await latexUrls(deck)) };
    const theme = await loadTheme(dir, deck);
    if (theme.status === 'missing' || theme.status === 'invalid') {
      console.error(`warning: theme ${theme.path} is ${theme.status}; using the copy in the bundle`);
    }
    const project = await loadProject(dir, deck);
    setCurrentProject(project); // LaTeX renders made during export use it
    if (project.status === 'invalid') console.error(`warning: ${project.path} is invalid (${project.error ?? ''}); using the copy in the bundle`);
    for (const w of project.warnings) console.error(`warning: project: ${w}`);
    // Objects linked to named styles show the theme's current styles (decision 0023).
    const printable = { ...syncedDeck(deck, theme.theme), macros: effectiveMacros(deck.macros, project.macros) };
    const job = { deck: JSON.stringify(printable), live, theme: JSON.stringify(theme.theme), slides: pages.map((s) => s.id), citations: JSON.stringify({ references: project.references, citeStyle: project.citeStyle }), notes: exportJob.notes === true, sheet: exportJob.sheet ? JSON.stringify(SheetSchema.parse(exportJob.sheet)) : undefined };
    const files: string[] = [];
    if (exportJob.pdf) {
      const out = resolve(exportJob.pdf);
      await writeFileAtomic(out, await renderPdf(job));
      files.push(out);
    }
    const jobPng = exportJob.png;
    if (jobPng) {
      const pngs = await renderPngs({ ...job, sheet: undefined }, jobPng.dpi);
      for (const [i, png] of pngs.entries()) {
        const out = join(resolve(jobPng.dir), `${pages[i]!.id}.png`);
        await writeFileAtomic(out, png);
        files.push(out);
      }
    }
    const jobCut = exportJob.cut;
    if (jobCut) {
      const cuts = await renderCut({ ...job, sheet: undefined, notes: false }, { format: jobCut.format, hairline: jobCut.hairline === true, fills: jobCut.fills !== false });
      for (const c of cuts) {
        const out = join(resolve(jobCut.dir), `${c.slide}.${jobCut.format}`);
        await writeFileAtomic(out, c.text);
        files.push(out);
        for (const s of c.skipped) console.log(`COMBODECK_EXPORT_WARNING slide ${c.slide}: ${s} has no outlines to cut and is left out`);
      }
    }
    console.log(`COMBODECK_EXPORT_OK ${JSON.stringify({ files })}`);
    return 0;
  } catch (e) {
    console.error(`COMBODECK_EXPORT_ERROR ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    return 1;
  }
}
