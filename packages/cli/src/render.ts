/**
 * `export` and `render` draw slides with the app's own renderer: we start the built Electron app
 * in window-less export mode (`COMBODECK_EXPORT`, see packages/app/src/main/batch.ts), so CLI
 * output matches the app exactly. Needs `pnpm build` once, and a display (xvfb-run on servers).
 */
import type { Sheet } from '@combodeck/core';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface RenderJob {
  deck: string;
  /** Where paths that leave the deck resolve from, when `deck` is the working folder of a `.cdh`. */
  home?: string;
  pdf?: string;
  png?: { dir: string; dpi: number };
  /** Slide ids, hidden ones included (default: the visible slides). */
  slides?: string[];
  /** Last build step of each frame only. */
  handout?: boolean;
  /** Each slide with its speaker notes below. */
  notes?: boolean;
  /** Print sheet: the slides N-up on paper (decision 0024). */
  sheet?: Sheet;
  /** Laser-cut files `<slide id>.svg` or `.dxf` in `dir` (decision 0028). */
  cut?: { dir: string; format: 'svg' | 'dxf'; hairline?: boolean; fills?: boolean };
}

export interface RenderOptions {
  /** Called with each warning the export prints (things left out of a cut file). */
  onWarning?: (message: string) => void;
}

const APP_DIR = fileURLToPath(new URL('../../app/', import.meta.url));

export class RenderError extends Error {
  override name = 'RenderError';
}

function electronBinary(): string {
  const main = join(APP_DIR, 'out', 'main', 'index.js');
  if (!existsSync(main)) throw new RenderError('the app is not built: run `pnpm build` first');
  // The `electron` package's main export is the path of its binary.
  const path = createRequire(join(APP_DIR, 'package.json'))('electron') as unknown;
  if (typeof path !== 'string') throw new RenderError('could not find the Electron binary');
  return path;
}

/** Run an export job in Electron; resolves with the files written. */
export async function runRender(job: RenderJob, options: RenderOptions = {}): Promise<string[]> {
  const bin = electronBinary();
  const env: NodeJS.ProcessEnv = { ...process.env, COMBODECK_EXPORT: JSON.stringify(job) };
  delete env['ELECTRON_RUN_AS_NODE'];
  delete env['COMBODECK_DECK'];
  const child = spawn(bin, [APP_DIR], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d: Buffer) => (out += d.toString()));
  child.stderr.on('data', (d: Buffer) => (err += d.toString()));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const ok = /^COMBODECK_EXPORT_OK (.*)$/m.exec(out);
  for (const m of out.matchAll(/^COMBODECK_EXPORT_WARNING (.*)$/gm)) options.onWarning?.(m[1]!);
  if (code === 0 && ok) return (JSON.parse(ok[1]!) as { files: string[] }).files;
  const marked = /COMBODECK_EXPORT_ERROR ([\s\S]*)/.exec(err);
  throw new RenderError(marked ? marked[1]!.trim() : `Electron exited with code ${code}\n${err.trim()}`);
}
