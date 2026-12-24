// MathJax 4 (TeX → SVG) set up for a bundler: font data files that MathJax loads on demand
// are mapped onto Vite's import.meta.glob so they are bundled instead of fetched by URL.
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

/** Deck-level macros (SCOPE §6.4). */
export const DECK_MACROS: Record<string, string> = {
  R: String.raw`\mathbb{R}`,
  E: String.raw`\mathbb{E}`,
  argmin: String.raw`\operatorname*{arg\,min}`,
};

const adaptor = browserAdaptor();
RegisterHTMLHandler(adaptor);
const tex = new TeX({
  packages: ['base', 'ams', 'newcommand', 'configmacros', 'boldsymbol'],
  macros: DECK_MACROS,
});
const svg = new SVG({ fontData: MathJaxNewcmFont, fontCache: 'local' });
const doc = mathjax.document(document, { InputJax: tex, OutputJax: svg });
// MathJax's own CSS (error styling, container layout). Without it merror renders as a black box.
document.head.appendChild(svg.styleSheet(doc) as HTMLStyleElement);

export interface Rendered {
  html: string;
  error: boolean;
  ms: number;
}

/** Render TeX to an SVG string, bypassing the cache. */
export async function renderUncached(latex: string, display = false): Promise<Rendered> {
  const t0 = performance.now();
  const node = (await doc.convertPromise(latex, { display })) as HTMLElement;
  const ms = performance.now() - t0;
  return { html: adaptor.outerHTML(node), error: node.querySelector('[data-mml-node="merror"]') !== null, ms };
}

const cache = new Map<string, Promise<Rendered>>();

export function renderTeX(latex: string, display = false): Promise<Rendered> {
  const key = `${display ? 'D' : 'I'}:${latex}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = renderUncached(latex, display);
    cache.set(key, hit);
  }
  return hit;
}

/** Run preamble definitions (\newcommand, \DeclareMathOperator) once so they persist. */
export async function loadPreamble(preamble: string): Promise<Rendered> {
  return renderUncached(preamble);
}

export function fontFilesLoaded(): string[] {
  return [...fontLoads];
}
