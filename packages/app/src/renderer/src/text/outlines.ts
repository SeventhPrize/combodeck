/**
 * Convert text to outlines (decision 0027): the letters of a text box as drawn on the canvas,
 * turned into filled paths with `text.toOutlines`. Each letter's place comes from the drawn text
 * (DOM ranges), its shape from the font file the browser drew it with (opentype.js reads the
 * `@font-face` rules' WOFF files). Equations are MathJax SVG, whose paths are copied. List bullets
 * and numbers, underlines and strike-throughs are converted too. Letters in a font that is not one
 * of ComboDeck's own (a system font the browser fell back to) are left out and counted.
 */
import type { Font, PathCommand } from 'opentype.js';
import { pathData, rotatePoint, svgPathToContours, walkObjects, type Point, type TextBox } from '@combodeck/core';
import { dispatch, notify, select, stopEditing, useEditor } from '../editor/store.ts';

// --- fonts ------------------------------------------------------------------------------------------

interface Face {
  family: string;
  weight: [number, number];
  style: string;
  /** Unicode ranges the face covers; empty: all. */
  ranges: [number, number][];
  url: string;
}

const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, '');

function parseRanges(value: string): [number, number][] {
  const out: [number, number][] = [];
  for (const part of value.split(',')) {
    const m = /U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/i.exec(part.trim());
    if (!m) continue;
    if (m[1]!.includes('?')) out.push([parseInt(m[1]!.replace(/\?/g, '0'), 16), parseInt(m[1]!.replace(/\?/g, 'f'), 16)]);
    else out.push([parseInt(m[1]!, 16), parseInt(m[2] ?? m[1]!, 16)]);
  }
  return out;
}

/** A face's font file that opentype.js reads: WOFF, TrueType or OpenType (not WOFF 2). */
function readableUrl(src: string, base: string): string | null {
  for (const m of src.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)\s*(?:format\(\s*["']?([\w-]+)["']?\s*\))?/g)) {
    const url = m[2]!;
    const format = (m[3] ?? '').toLowerCase();
    const readable = format ? ['woff', 'truetype', 'opentype'].includes(format) : /\.(woff|ttf|otf)(\?|#|$)/i.test(url) || /^data:font\/(woff|ttf|otf)/i.test(url);
    if (readable) return new URL(url, base).href;
  }
  return null;
}

let facesCache: Face[] | null = null;

/** The `@font-face` rules of the page's style sheets. */
function fontFaces(): Face[] {
  if (facesCache) return facesCache;
  const faces: Face[] = [];
  const visit = (rules: CSSRuleList, base: string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        const st = rule.style;
        const url = readableUrl(st.getPropertyValue('src'), base);
        if (!url) continue;
        const w = st.getPropertyValue('font-weight').trim().split(/\s+/).map((v) => (v === 'bold' ? 700 : v === 'normal' || !v ? 400 : Number(v)));
        faces.push({
          family: unquote(st.getPropertyValue('font-family')).toLowerCase(),
          weight: [w[0]!, w[1] ?? w[0]!],
          style: st.getPropertyValue('font-style').trim() || 'normal',
          ranges: parseRanges(st.getPropertyValue('unicode-range')),
          url,
        });
      } else if (rule instanceof CSSImportRule && rule.styleSheet) {
        visit(rule.styleSheet.cssRules, rule.styleSheet.href ?? base);
      } else if ('cssRules' in rule) {
        visit((rule as CSSGroupingRule).cssRules, base);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules, sheet.href ?? document.baseURI);
    } catch {
      // A style sheet from another origin cannot be read; its fonts are not ComboDeck's.
    }
  }
  facesCache = faces;
  return faces;
}

/** The face the browser draws code point `cp` with, for a computed font. */
function pickFace(families: string, weight: number, style: string, cp: number): Face | null {
  const faces = fontFaces();
  for (const fam of families.split(',').map((f) => unquote(f).toLowerCase())) {
    const named = faces.filter((f) => f.family === fam);
    if (!named.length) continue;
    const covering = named.filter((f) => !f.ranges.length || f.ranges.some(([a, b]) => cp >= a && cp <= b));
    if (!covering.length) continue;
    const italic = style !== 'normal';
    const styled = covering.filter((f) => (f.style !== 'normal') === italic);
    const pool = styled.length ? styled : covering;
    const dist = (f: Face) => (weight < f.weight[0] ? f.weight[0] - weight : weight > f.weight[1] ? weight - f.weight[1] : 0);
    return [...pool].sort((a, b) => dist(a) - dist(b))[0]!;
  }
  return null;
}

const fonts = new Map<string, Promise<Font | null>>();

function loadFont(url: string): Promise<Font | null> {
  let p = fonts.get(url);
  if (!p) {
    p = (async () => {
      try {
        let bytes: ArrayBuffer;
        const data = /^data:[^,]*;base64,(.*)$/.exec(url);
        if (data) {
          const bin = atob(data[1]!);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          bytes = arr.buffer;
        } else bytes = await (await fetch(url)).arrayBuffer();
        // The font reader is loaded on first use (v1 review): most sessions never outline text.
        const { parse } = await import('opentype.js');
        return parse(bytes);
      } catch {
        return null;
      }
    })();
    fonts.set(url, p);
  }
  return p;
}

// --- colours ----------------------------------------------------------------------------------------

/** A computed CSS colour as `#rrggbb` and an opacity; null when it is transparent. */
function cssColor(value: string): { hex: string; opacity: number } | null {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/.exec(value);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  if (a <= 0) return null;
  const hex = `#${[m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}`;
  return { hex, opacity: Math.round(a * 1000) / 1000 };
}

// --- measuring --------------------------------------------------------------------------------------

interface Glyph {
  char: string;
  face: Face | null;
  /** Pen position and baseline in slide points (before the box's rotation). */
  x: number;
  baseline: number;
  size: number;
  color: { hex: string; opacity: number };
  /** The list item it starts, for placing that item's bullet. */
  li?: Element;
}

interface Decoration {
  kind: 'underline' | 'line-through';
  x0: number;
  x1: number;
  baseline: number;
  size: number;
  face: Face | null;
  color: { hex: string; opacity: number };
}

interface Measured {
  glyphs: Glyph[];
  decorations: Decoration[];
  /** Equation outlines, already as path data in slide points (before rotation). */
  math: { d: string; color: { hex: string; opacity: number } }[];
  skipped: number;
}

const codePoints = (s: string) => Array.from(s);

/** How far down a font's content area its baseline sits (a fraction of the area's height). */
function baselineRatio(host: HTMLElement, cs: CSSStyleDeclaration, cache: Map<string, number>): number {
  const key = `${cs.fontFamily}|${cs.fontWeight}|${cs.fontStyle}|${cs.fontStretch}|${cs.fontSize}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;line-height:normal;';
  Object.assign(probe.style, { fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, fontStretch: cs.fontStretch, fontSize: cs.fontSize });
  const letter = document.createElement('span');
  letter.textContent = 'H';
  const marker = document.createElement('span');
  marker.style.cssText = 'display:inline-block;width:0;height:0;';
  probe.append(letter, marker);
  host.appendChild(probe);
  const range = document.createRange();
  range.selectNodeContents(letter.firstChild!);
  const r = range.getBoundingClientRect();
  const ratio = r.height > 0 ? (marker.getBoundingClientRect().top - r.top) / r.height : 0.8;
  probe.remove();
  cache.set(key, ratio);
  return ratio;
}

/** Client pixels per CSS pixel at `el` (the zoom and any scaling of the text). */
function cssScale(el: Element): number {
  let e: Element | null = el;
  while (e && !(e instanceof HTMLElement && e.offsetWidth > 0 && getComputedStyle(e).display !== 'inline')) e = e.parentElement;
  if (!(e instanceof HTMLElement)) return 1;
  return e.getBoundingClientRect().width / e.offsetWidth;
}

/** The text decorations drawn on text inside `el` (up to the box `stop`). */
function decorationsAt(el: Element, stop: Element): { kind: Decoration['kind']; color: string }[] {
  const out: { kind: Decoration['kind']; color: string }[] = [];
  for (let e: Element | null = el; e && e !== stop.parentElement; e = e.parentElement) {
    const cs = getComputedStyle(e);
    for (const kind of ['underline', 'line-through'] as const) if (cs.textDecorationLine.includes(kind) && !out.some((d) => d.kind === kind)) out.push({ kind, color: cs.textDecorationColor });
  }
  return out;
}

/** The text of a list item's bullet or number (its `::before`), or null. */
function markerText(li: Element, content: string): string | null {
  const str = /^"((?:[^"\\]|\\.)*)"$/.exec(content);
  if (str) return str[1]!.replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1');
  const counter = /^counter\(\s*[\w-]+\s*\)\s*"((?:[^"\\]|\\.)*)"$/.exec(content);
  if (counter && li.parentElement) {
    const items = Array.from(li.parentElement.children).filter((c) => c.tagName === 'LI');
    const reset = /[\w-]+\s+(-?\d+)/.exec(getComputedStyle(li.parentElement).counterReset);
    const start = reset ? Number(reset[1]) + 1 : 1;
    return `${start + items.indexOf(li)}${counter[1]!}`;
  }
  return null;
}

function measure(box: HTMLElement, slideEl: Element, slideWidth: number): Measured {
  const sr = slideEl.getBoundingClientRect();
  const k = sr.width / slideWidth;
  const toSlide = (cx: number, cy: number): Point => ({ x: (cx - sr.left) / k, y: (cy - sr.top) / k });
  const ratios = new Map<string, number>();
  const glyphs: Glyph[] = [];
  const decorations: Decoration[] = [];
  const math: Measured['math'] = [];
  let skipped = 0;
  const range = document.createRange();
  const firstInLi = new Set<Element>();

  // Letters.
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || parent.closest('mjx-container, svg, .cd-qed-hidden')) continue;
    const cs = getComputedStyle(parent);
    if (cs.visibility === 'hidden') continue;
    const color = cssColor(cs.color);
    if (!color) continue;
    const scale = cssScale(parent);
    const size = (parseFloat(cs.fontSize) * scale) / k;
    const ratio = baselineRatio(box, cs, ratios);
    const decos = decorationsAt(parent, box);
    const li = parent.closest('li');
    let offset = 0;
    for (const ch of codePoints(node.data)) {
      const len = ch.length;
      range.setStart(node, offset);
      range.setEnd(node, offset + len);
      offset += len;
      const r = range.getClientRects()[0];
      if (!r || r.width <= 0) continue;
      const at = toSlide(r.left, r.top + ratio * r.height);
      const face = pickFace(cs.fontFamily, Number(cs.fontWeight) || 400, cs.fontStyle, ch.codePointAt(0)!);
      for (const d of decos) {
        const dc = cssColor(d.color) ?? color;
        decorations.push({ kind: d.kind, x0: at.x, x1: at.x + r.width / k, baseline: at.y, size, face, color: dc });
      }
      if (/\s/.test(ch)) continue;
      if (!face) {
        skipped++;
        continue;
      }
      const g: Glyph = { char: ch, face, x: at.x, baseline: at.y, size, color };
      if (li && !firstInLi.has(li)) {
        firstInLi.add(li);
        g.li = li;
      }
      glyphs.push(g);
    }
  }

  // Bullets and numbers of list items: drawn by CSS (`::before`) on the item's first line.
  for (const g of [...glyphs]) {
    if (!g.li) continue;
    const before = getComputedStyle(g.li, '::before');
    const text = markerText(g.li, before.content);
    if (!text) continue;
    const color = cssColor(before.color);
    const lr = g.li.getBoundingClientRect();
    const scale = cssScale(g.li);
    const x0 = (lr.left - sr.left) / k + (parseFloat(before.left) * scale) / k;
    const size = (parseFloat(before.fontSize) * scale) / k;
    let x = x0;
    for (const ch of codePoints(text)) {
      const face = pickFace(before.fontFamily, Number(before.fontWeight) || 400, before.fontStyle, ch.codePointAt(0)!);
      if (!face) {
        if (!/\s/.test(ch)) skipped++;
        continue;
      }
        glyphs.push({ char: ch, face, x, baseline: g.baseline, size, color: color ?? g.color });
      x = NaN; // placed after the previous letter (see `outlinesOf`)
    }
  }

  // Equations: MathJax SVG.
  for (const svg of Array.from(box.querySelectorAll('svg')).filter((s) => s.closest('mjx-container') && !s.parentElement?.closest('svg'))) {
    const root = svg as SVGSVGElement;
    // (SVG matrices lack `transformPoint`: copy them into DOM matrices.)
    const rootCtm = root.getScreenCTM();
    const inv = rootCtm ? DOMMatrix.fromMatrix(rootCtm).inverse() : null;
    const vb = root.viewBox.baseVal;
    const rr = root.getBoundingClientRect();
    if (!inv || !vb || vb.width <= 0 || vb.height <= 0) continue;
    const toClient = (p: DOMPoint) => ({ x: rr.left + ((p.x - vb.x) * rr.width) / vb.width, y: rr.top + ((p.y - vb.y) * rr.height) / vb.height });
    for (const el of Array.from(root.querySelectorAll('use, path, rect, text'))) {
      if (el.closest('defs')) continue;
      if (el.tagName.toLowerCase() === 'text') {
        skipped += (el.textContent ?? '').trim().length;
        continue;
      }
      const ctm = (el as SVGGraphicsElement).getScreenCTM();
      if (!ctm) continue;
      let m = inv.multiply(DOMMatrix.fromMatrix(ctm));
      let d: string | null = null;
      if (el.tagName.toLowerCase() === 'use') {
        const use = el as SVGUseElement;
        const ref = use.href.baseVal.replace(/^#/, '');
        const target = root.querySelector(`[id="${CSS.escape(ref)}"]`);
        d = target?.getAttribute('d') ?? null;
        m = m.translate(use.x.baseVal.value, use.y.baseVal.value);
      } else if (el.tagName.toLowerCase() === 'path') d = el.getAttribute('d');
      else {
        const r = el as SVGRectElement;
        const [x, y, w, h] = [r.x.baseVal.value, r.y.baseVal.value, r.width.baseVal.value, r.height.baseVal.value];
        if (w > 0 && h > 0) d = `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      }
      const color = cssColor(getComputedStyle(el).fill);
      if (!d || !color) continue;
      const contours = svgPathToContours(d, (p) => {
        const c = toClient(m.transformPoint(new DOMPoint(p.x, p.y)));
        return toSlide(c.x, c.y);
      });
      if (contours.length) math.push({ d: contours.map((c) => pathData(c, true, false)).join(' '), color });
    }
  }
  return { glyphs, decorations, math, skipped };
}

// --- outlines ---------------------------------------------------------------------------------------

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

function commandsToD(commands: readonly PathCommand[], t: (p: Point) => Point): string {
  const P = (x?: number, y?: number) => {
    const p = t({ x: x ?? 0, y: y ?? 0 });
    return `${fmt(p.x)} ${fmt(p.y)}`;
  };
  return commands
    .map((c) => {
      switch (c.type) {
        case 'M':
          return `M${P(c.x, c.y)}`;
        case 'L':
          return `L${P(c.x, c.y)}`;
        case 'C':
          return `C${P(c.x1, c.y1)} ${P(c.x2, c.y2)} ${P(c.x, c.y)}`;
        case 'Q':
          return `Q${P(c.x1, c.y1)} ${P(c.x, c.y)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join('');
}

export interface Outline {
  d: string;
  fill: string;
  opacity?: number;
}

async function outlinesOf(o: TextBox, m: Measured): Promise<{ outlines: Outline[]; skipped: number }> {
  const c = { x: o.x + o.width / 2, y: o.y + o.height / 2 };
  const turn = (p: Point) => (o.rotation ? rotatePoint(p, c, o.rotation) : p);
  const groups = new Map<string, { color: { hex: string; opacity: number }; parts: string[] }>();
  const add = (color: { hex: string; opacity: number }, d: string) => {
    const key = `${color.hex}|${color.opacity}`;
    const g = groups.get(key) ?? { color, parts: [] };
    g.parts.push(d);
    groups.set(key, g);
  };
  let skipped = m.skipped;
  let pen = 0;
  for (const g of m.glyphs) {
    const font = await loadFont(g.face!.url);
    if (!font) {
      skipped++;
      continue;
    }
    const glyph = font.charToGlyph(g.char);
    // A bullet or number's later letters follow the one before.
    const x = Number.isNaN(g.x) ? pen : g.x;
    const path = glyph.getPath(x, g.baseline, g.size);
    pen = x + ((glyph as unknown as { advanceWidth?: number }).advanceWidth ?? 0) * (g.size / font.unitsPerEm);
    if (glyph.index === 0) {
      skipped++;
      continue;
    }
    const d = commandsToD(path.commands, turn);
    if (d) add(g.color, d);
  }
  // Underlines and strike-throughs: one bar per run on a line.
  const runs: Decoration[] = [];
  for (const d of m.decorations) {
    const last = runs[runs.length - 1];
    if (last && last.kind === d.kind && Math.abs(last.baseline - d.baseline) < 0.01 && Math.abs(last.x1 - d.x0) < 0.5 && last.color.hex === d.color.hex) last.x1 = Math.max(last.x1, d.x1);
    else runs.push({ ...d });
  }
  for (const r of runs) {
    const font = r.face ? await loadFont(r.face.url) : null;
    const em = r.size / (font?.unitsPerEm ?? 1000);
    const post = font?.tables.post;
    const os2 = font?.tables.os2;
    const [offset, thick] =
      r.kind === 'underline'
        ? [-(post?.underlinePosition ?? -100) * em, (post?.underlineThickness ?? 50) * em]
        : [-(os2?.yStrikeoutPosition ?? 280) * em, (os2?.yStrikeoutSize ?? 50) * em];
    // The fonts' tables give the top of the bar.
    const top = r.baseline + offset;
    const pts = [
      { x: r.x0, y: top },
      { x: r.x1, y: top },
      { x: r.x1, y: top + thick },
      { x: r.x0, y: top + thick },
    ].map(turn);
    add(r.color, `M${pts.map((p) => `${fmt(p.x)} ${fmt(p.y)}`).join('L')}Z`);
  }
  for (const eq of m.math) {
    const contours = svgPathToContours(eq.d, turn);
    if (contours.length) add(eq.color, contours.map((ct) => pathData(ct, true, false)).join(' '));
  }
  const outlines = [...groups.values()].map((g) => ({ d: g.parts.join(' '), fill: g.color.hex, ...(g.color.opacity < 1 ? { opacity: g.color.opacity } : {}) }));
  return { outlines, skipped };
}

/** The text boxes in the selection on the current slide. */
export function selectedTextBoxes(s = useEditor.getState()): TextBox[] {
  const slide = s.deck.slides.find((x) => x.id === s.currentSlideId);
  return slide ? [...walkObjects(slide.objects)].filter((o): o is TextBox => o.type === 'text' && s.selection.includes(o.id)) : [];
}

/**
 * The outlines of text box `o`, drawn as element `el` inside the slide element `slideEl` (whose
 * width is `slideWidth` points), and how many letters had to be left out.
 */
export async function measureTextOutlines(o: TextBox, el: HTMLElement, slideEl: Element, slideWidth: number): Promise<{ outlines: Outline[]; skipped: number }> {
  await document.fonts.ready;
  // Measure the box unrotated; the outlines are turned back afterwards.
  const saved = el.style.transform;
  el.style.transform = saved.replace(/\s*rotate\([^)]*\)/, '');
  let measured: Measured;
  try {
    measured = measure(el, slideEl, slideWidth);
  } finally {
    el.style.transform = saved;
  }
  return outlinesOf(o, measured);
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** Convert the selected text boxes to outlines (each one undo step). */
export async function convertTextToOutlines(): Promise<void> {
  if (useEditor.getState().editingId) {
    stopEditing();
    await nextFrame();
  }
  const s = useEditor.getState();
  const slideId = s.currentSlideId;
  const boxes = selectedTextBoxes(s);
  if (!slideId || !boxes.length) return;
  await document.fonts.ready;
  const canvas = document.querySelector('[data-testid="slide-canvas"]');
  const slideEl = canvas?.querySelector('.cd-slide');
  if (!canvas || !slideEl) return;
  const done: string[] = [];
  let skipped = 0;
  for (const o of boxes) {
    const el = canvas.querySelector(`.cd-textbox[data-object-id="${CSS.escape(o.id)}"]`);
    if (!(el instanceof HTMLElement)) continue;
    const { outlines, skipped: n } = await measureTextOutlines(o, el, slideEl, s.deck.slideSize.width);
    skipped += n;
    if (!outlines.length) {
      notify(`The text box "${o.name ?? o.id}" has no letters to convert.`, 'error');
      continue;
    }
    if (dispatch('text.toOutlines', { slide: slideId, id: o.id, outlines }, { label: 'Convert Text to Outlines' }) !== undefined) done.push(o.id);
  }
  if (done.length) select(done);
  if (skipped) notify(`${skipped} ${skipped === 1 ? 'letter was' : 'letters were'} left out because ComboDeck has no outline for ${skipped === 1 ? 'it' : 'them'} (a font from the system, not one of ComboDeck's fonts).`, 'error');
}
