// Measure a PDF with pdf.js: page sizes and every stroked path's bounds and line width, in points
// with y measured from the top (like CSS).
import { readFile } from 'node:fs/promises';
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export async function measurePdf(file) {
  const raw = await readFile(file);
  const pdf = await getDocument({ data: new Uint8Array(raw), verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const [x0, y0, x1, y1] = page.view;
    const H = y1 - y0;
    const ops = await page.getOperatorList();
    let ctm = [1, 0, 0, 1, 0, 0];
    let lineWidth = 1;
    const stack = [];
    const strokes = [];
    let images = 0;
    let fills = 0;
    const fontIds = new Set();
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === OPS.save) stack.push({ ctm, lineWidth });
      else if (fn === OPS.restore) ({ ctm, lineWidth } = stack.pop() ?? { ctm, lineWidth });
      else if (fn === OPS.transform) ctm = mul(ctm, args);
      else if (fn === OPS.setLineWidth) lineWidth = args[0];
      else if (fn === OPS.setGState) {
        for (const [k, v] of args[0]) if (k === 'LW') lineWidth = v;
      } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) images++;
      else if (fn === OPS.setFont) fontIds.add(args[0]);
      else if (fn === OPS.constructPath) {
        const isStroke = args[0] === OPS.stroke || args[0] === OPS.closeStroke;
        if (args[0] === OPS.fill || args[0] === OPS.eoFill) fills++;
        if (!isStroke) continue;
        const [mnx, mny, mxx, mxy] = args[2];
        const a = apply(ctm, mnx, mny);
        const b = apply(ctm, mxx, mxy);
        const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]));
        strokes.push({
          x: Math.min(a[0], b[0]) - x0,
          y: H - (Math.max(a[1], b[1]) - y0),
          w: Math.abs(b[0] - a[0]),
          h: Math.abs(b[1] - a[1]),
          lineWidth: lineWidth * scale,
        });
      }
    }
    const content = await page.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    const fonts = [...fontIds].map((id) => {
      const font = page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
      return { name: font?.name ?? String(id), embedded: font ? !font.missingFile : false };
    });
    pages.push({ width: x1 - x0, height: H, strokes, images, fills, text, fonts });
  }
  return pages;
}
