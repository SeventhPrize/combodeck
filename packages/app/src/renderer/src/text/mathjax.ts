/**
 * MathJax 4 (TeX → SVG), set up for a bundler: the font data files MathJax loads on demand are
 * mapped onto Vite's import.meta.glob so they are bundled instead of fetched by URL (decision 0002).
 *
 * Deck macros (`deck.settings.macros`) are passed to the TeX input; changing them rebuilds the
 * MathJax document and drops the cache. Results are cached per (macros, display, TeX); `peek`
 * reads the cache synchronously so a page whose math was rendered ahead of time (the PDF export
 * window) shows it on first paint.
 */
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { browserAdaptor } from '@mathjax/src/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js';
import '@mathjax/src/js/input/tex/configmacros/ConfigMacrosConfiguration.js';
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js';
import type { Macros } from '@combodeck/core';

const dynamicFiles = import.meta.glob('../../../../node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js');
const dynamicByName = new Map(
  Object.entries(dynamicFiles).map(([path, load]) => [path.slice(path.lastIndexOf('/') + 1, -3), load]),
);
const fontLoads: string[] = [];

mathjax.asyncLoad = (name: string) => {
  const key = name.slice(name.lastIndexOf('/') + 1).replace(/\.js$/, '');
  fontLoads.push(key);
  const load = dynamicByName.get(key);
  return load ? load() : Promise.reject(new Error(`MathJax requested unknown file ${name}`));
};

const adaptor = browserAdaptor();
RegisterHTMLHandler(adaptor);
const svg = new SVG({ fontData: MathJaxNewcmFont, fontCache: 'local' });

type MathDoc = ReturnType<typeof mathjax.document>;

let tex: TeX<unknown, unknown, unknown>;
function makeDoc(macros: Macros): MathDoc {
  tex = new TeX({ packages: ['base', 'ams', 'newcommand', 'configmacros', 'boldsymbol'], macros });
  return mathjax.document(document, { InputJax: tex, OutputJax: svg });
}

let macrosKey = '{}';
let doc = makeDoc({});
// MathJax's own CSS (error styling, container layout). Without it merror renders as a black box.
document.head.appendChild(svg.styleSheet(doc) as HTMLStyleElement);

export interface Rendered {
  html: string;
  error: boolean;
  ms: number;
}

const pending = new Map<string, Promise<Rendered>>();
const done = new Map<string, Rendered>();
const listeners = new Set<() => void>();
let generation = 0;

/** Use these macros from now on. Returns true if they changed (the cache was dropped). */
export function setMacros(macros: Macros): boolean {
  const key = JSON.stringify(macros);
  if (key === macrosKey) return false;
  macrosKey = key;
  doc = makeDoc(macros);
  pending.clear();
  done.clear();
  generation++;
  for (const f of listeners) f();
  return true;
}

/** Called when the macros change, so views re-render their math. */
export function onMathReset(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function mathGeneration(): number {
  return generation;
}

/**
 * Equations never carry links (v1 review): TeX such as \mmlToken can give a symbol an href, which a
 * click in the slide show would follow. Each link is replaced by what it holds, and any other
 * reference that leaves the SVG is removed (its glyphs refer to their own definitions, "#…").
 */
function dropLinks(node: Element): void {
  for (const link of [...node.querySelectorAll('a')]) link.replaceWith(...link.childNodes);
  for (const el of [...node.querySelectorAll('*')]) {
    for (const name of ['href', 'xlink:href']) {
      const v = el.getAttribute(name);
      if (v !== null && !v.startsWith('#')) el.removeAttribute(name);
    }
  }
}

/** Render TeX to an SVG string, bypassing the cache. */
export async function renderUncached(latex: string, display = false): Promise<Rendered> {
  const t0 = performance.now();
  // MathJax keeps every \label it has seen until a reset, so drawing a labelled equation a second
  // time (the equation editor's preview, at each keystroke) failed with "Label multiply defined".
  // ComboDeck numbers equations itself (decision 0021), so MathJax's labels are never needed.
  tex.reset();
  const node = (await doc.convertPromise(latex, { display })) as HTMLElement;
  const ms = performance.now() - t0;
  dropLinks(node);
  return { html: adaptor.outerHTML(node), error: node.querySelector('[data-mml-node="merror"]') !== null, ms };
}

const keyOf = (latex: string, display: boolean): string => `${display ? 'D' : 'I'}:${latex}`;

/**
 * Render (cached). MathJax converts one expression at a time; calls are chained so concurrent
 * requests do not interleave inside the shared document.
 */
let queue: Promise<unknown> = Promise.resolve();
export function renderTeX(latex: string, display = false): Promise<Rendered> {
  const key = keyOf(latex, display);
  let hit = pending.get(key);
  if (!hit) {
    const gen = generation;
    hit = queue.then(() => renderUncached(latex, display));
    queue = hit.catch(() => undefined);
    hit.then(
      (r) => {
        if (gen === generation) done.set(key, r);
      },
      () => undefined,
    );
    pending.set(key, hit);
  }
  return hit;
}

/** The cached result, if this TeX has finished rendering. */
export function peekTeX(latex: string, display = false): Rendered | undefined {
  return done.get(keyOf(latex, display));
}

/** Render a set of expressions; resolves when all are in the cache. */
export async function prerender(items: readonly { latex: string; display: boolean }[]): Promise<void> {
  await Promise.all(items.map((m) => renderTeX(m.latex, m.display).catch(() => undefined)));
}

/** Run preamble definitions (\newcommand, \DeclareMathOperator) once so they persist. */
export async function loadPreamble(preamble: string): Promise<Rendered> {
  return renderUncached(preamble);
}

export function fontFilesLoaded(): string[] {
  return [...fontLoads];
}
