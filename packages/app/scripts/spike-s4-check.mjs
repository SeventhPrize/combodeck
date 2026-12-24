// Spike S4 checker: page sizes, the 25.4 × 10 mm test rectangle and its 0.1 mm stroke in page
// coordinates, embedded fonts, extractable text, vector math and raster images per page.
// Usage: node spike-s4-check.mjs file.pdf [...]
import { readFile } from 'node:fs/promises';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MM = 72 / 25.4;
const EXPECT = { x: 100, y: 100, w: 25.4 * MM, h: 10 * MM, stroke: 0.1 * MM };
const TOL_PT = 0.01 * MM; // 0.01 mm

const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

for (const file of process.argv.slice(2)) {
  const raw = await readFile(file);
  const pdf = await getDocument({ data: new Uint8Array(raw), verbosity: 0 }).promise;
  const report = { file: file.split(/[\\/]/).pop(), pages: pdf.numPages, embeddedFontStreams: (raw.toString('latin1').match(/\/FontFile[23]?\b/g) ?? []).length, perPage: [] };
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const [x0, y0, x1, y1] = page.view;
    const H = y1 - y0;
    const text = (await page.getTextContent()).items.map((i) => i.str ?? '').join('').trim();
    const ops = await page.getOperatorList();
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let lineWidth = 1;
    let images = 0;
    const strokes = [];
    let paths = 0;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === OPS.save) stack.push({ ctm, lineWidth });
      else if (fn === OPS.restore) ({ ctm, lineWidth } = stack.pop() ?? { ctm, lineWidth });
      else if (fn === OPS.transform) ctm = mul(ctm, args);
      else if (fn === OPS.setLineWidth) lineWidth = args[0];
      else if (fn === OPS.setGState) {
        for (const [k, v] of args[0]) if (k === 'LW') lineWidth = v;
      }
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) images++;
      else if (fn === OPS.constructPath) {
        paths++;
        const [mnx, mny, mxx, mxy] = args[2];
        const a = apply(ctm, mnx, mny);
        const b = apply(ctm, mxx, mxy);
        const scale = Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]));
        const isStroke = args[0] === OPS.stroke || args[0] === OPS.closeStroke;
        if (isStroke) {
          // page space, y measured from the top like CSS
          strokes.push({
            x: Math.min(a[0], b[0]),
            y: H - Math.max(a[1], b[1]),
            w: Math.abs(b[0] - a[0]),
            h: Math.abs(b[1] - a[1]),
            stroke: lineWidth * scale,
          });
        }
      }
    }
    const entry = { page: p, sizePt: [Number((x1 - x0).toFixed(4)), Number(H.toFixed(4))], sizeMm: [((x1 - x0) / MM).toFixed(3), (H / MM).toFixed(3)], text: text.slice(0, 60), images, paths };
    if (p === 1) {
      const r = strokes.find((s) => Math.abs(s.w - EXPECT.w) < 1 && Math.abs(s.h - EXPECT.h) < 1);
      entry.testRect = r
        ? {
            errMm: {
              x: ((r.x - EXPECT.x) / MM).toFixed(4),
              y: ((r.y - EXPECT.y) / MM).toFixed(4),
              w: ((r.w - EXPECT.w) / MM).toFixed(4),
              h: ((r.h - EXPECT.h) / MM).toFixed(4),
              stroke: ((r.stroke - EXPECT.stroke) / MM).toFixed(4),
            },
            withinTolerance: ['x', 'y', 'w', 'h', 'stroke'].every((k) => Math.abs(r[k] - EXPECT[k]) <= TOL_PT),
          }
        : 'not found';
    }
    report.perPage.push(entry);
  }
  console.log(JSON.stringify(report, null, 1));
}
