/**
 * Live scripts (decision 0025): a live picture's `live.script` is a command that writes the
 * picture's file. Running it is the host's business (it never happens without the user's leave);
 * this module says how: where it runs and what it is told, so figures are made at the size they
 * are shown. Pure functions.
 */
import type { ImageObject, LiveScript } from './schema.ts';

/** Points per inch. */
const PT_PER_IN = 72;

export interface LiveScriptRun {
  command: string;
  /** Absolute folder the command runs in. */
  cwd: string;
  /** Variables added to the environment. */
  env: Record<string, string>;
  /** Milliseconds before the command is stopped. */
  timeoutMs: number;
}

const round = (v: number, digits = 4) => String(Math.round(v * 10 ** digits) / 10 ** digits);

/**
 * How to run picture `o`'s script for the deck in `deckDir` (absolute). `resolve` joins paths the
 * host's way (node:path `resolve`), and `output` is the picture file's absolute path. `home` is
 * where the deck lives (decision 0044): a single-file deck's scripts run beside the `.cdh`, not in
 * its working folder.
 */
export function liveScriptRun(o: ImageObject & { live: { script: LiveScript } }, slide: string, deckDir: string, output: string, resolve: (...paths: string[]) => string, home = deckDir): LiveScriptRun {
  const script = o.live.script;
  return {
    command: script.command,
    cwd: resolve(home, script.cwd ?? '..'),
    timeoutMs: (script.timeout ?? 120) * 1000,
    env: {
      COMBODECK_WIDTH_IN: round(o.width / PT_PER_IN),
      COMBODECK_HEIGHT_IN: round(o.height / PT_PER_IN),
      COMBODECK_WIDTH_PT: round(o.width, 2),
      COMBODECK_HEIGHT_PT: round(o.height, 2),
      COMBODECK_OUTPUT: output,
      COMBODECK_DECK: deckDir,
      COMBODECK_SLIDE: slide,
      COMBODECK_OBJECT: o.id,
    },
  };
}

/** What makes a script's figure out of date: the command, its folder and the box size. */
export function liveScriptKey(o: ImageObject): string | null {
  const s = o.live?.script;
  return s ? JSON.stringify([s.command, s.cwd ?? '..', round(o.width, 2), round(o.height, 2)]) : null;
}
