// Spike helper: report page size, extractable text, raster images and text rotation for PDFs.
// Usage: node scripts/spike-check-pdf.mjs a.pdf [b.pdf ...]
import { readFile } from 'node:fs/promises';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

for (const file of process.argv.slice(2)) {
  const data = new Uint8Array(await readFile(file));
  const pdf = await getDocument({ data, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  const [x0, y0, x1, y1] = page.view;
  const text = await page.getTextContent();
  const joined = text.items.map((i) => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ');
  const first = text.items.find((i) => 'str' in i && i.str.trim());
  const angle = first ? (Math.atan2(first.transform[1], first.transform[0]) * 180) / Math.PI : null;
  const ops = await page.getOperatorList();
  let images = 0;
  let paths = 0;
  for (const fn of ops.fnArray) {
    if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) images++;
    if (fn === OPS.constructPath) paths++;
  }
  console.log(
    JSON.stringify({
      file: file.split(/[\\/]/).pop(),
      pages: pdf.numPages,
      pageSizePt: [x1 - x0, y1 - y0],
      textItems: text.items.length,
      textSample: joined.slice(0, 90),
      firstTextAngleDeg: angle === null ? null : Number(angle.toFixed(2)),
      rasterImages: images,
      vectorPathOps: paths,
    }),
  );
}
