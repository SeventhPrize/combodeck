// Build the icon files from the brand SVGs in brand/:
//   resources/icon.png  512 px app icon, for the window on Linux and for .desktop files
//   resources/icon.ico  16 to 256 px app icon, for the window and shortcuts on Windows
//   resources/file.ico  16 to 256 px deck-file icon (a stack of slides), for .cdh files on Windows
// Electron draws each size, so no image library is needed. Run from packages/app:
//   pnpm icons
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const brand = join(__dirname, '..', '..', '..', 'brand');
const out = join(__dirname, '..', 'resources');
const svg = (name) => readFileSync(join(brand, name), 'utf8');

const appSmall = svg('combodeck-icon-small.svg');
// At 16 and 24 px the mark takes more of the tile, or its thin arc falls below one pixel.
const appTiny = appSmall
  .replace('viewBox="-150 -150 300 300"', 'viewBox="-125 -125 250 250"')
  .replace('<rect x="-150" y="-150" width="300" height="300" rx="66"', '<rect x="-125" y="-125" width="250" height="250" rx="48"');

/** Which drawing each size uses: [largest size, svg]; the first that fits wins. */
const icons = {
  app: [[24, appTiny], [32, appSmall], [Infinity, svg('combodeck-icon.svg')]],
  file: [[24, svg('combodeck-file-tiny.svg')], [32, svg('combodeck-file-small.svg')], [Infinity, svg('combodeck-file.svg')]],
};
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

/** PNG entries in an ICO container (Windows Vista and later read PNG at every size). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); // colour planes
    head.writeUInt16LE(32, e + 6); // bits per pixel
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><body></body>');
  /** One size of one icon, as PNG bytes. */
  async function png(kind, size) {
    const source = icons[kind].find(([max]) => size <= max)[1];
    const url = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(source).toString('base64'))};
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = ${size};
      c.getContext('2d').drawImage(img, 0, 0, ${size}, ${size});
      return c.toDataURL('image/png');
    })()`);
    return { size, data: Buffer.from(url.split(',')[1], 'base64') };
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'icon.png'), (await png('app', 512)).data);
  for (const kind of ['app', 'file']) {
    const pngs = [];
    for (const size of ICO_SIZES) pngs.push(await png(kind, size));
    writeFileSync(join(out, kind === 'app' ? 'icon.ico' : 'file.ico'), ico(pngs));
  }
  console.log(`Wrote icon.png, icon.ico and file.ico (${ICO_SIZES.join(', ')} px) in ${out}`);
  app.quit();
});
