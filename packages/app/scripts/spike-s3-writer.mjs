// Spike S3 adversarial writer: rewrites a ~1 MB PNG every 500 ms, in three chunks with pauses,
// so a watcher regularly sees half-written files. Logs when each frame finished writing.
// Usage: node spike-s3-writer.mjs <target.png> <log.json> [frames=30] [pauseMs=40]
import { open, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const [target, logFile, framesArg, pauseArg] = process.argv.slice(2);
const PAUSE = Number(pauseArg ?? 40);
const FRAMES = Number(framesArg ?? 30);
const W = 800;
const H = 500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function png(frame) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((W * 3 + 1) * H);
  const hue = (frame * 37) % 255;
  const barEnd = Math.round(((frame + 1) / FRAMES) * W);
  for (let y = 0; y < H; y++) {
    const row = y * (W * 3 + 1);
    for (let x = 0; x < W; x++) {
      const i = row + 1 + x * 3;
      const noise = (Math.random() * 40) | 0; // defeats compression so files stay large
      const inBar = y > H - 60 && x < barEnd;
      raw[i] = inBar ? 30 : (hue + noise) & 0xff;
      raw[i + 1] = inBar ? 30 : (180 + noise) & 0xff;
      raw[i + 2] = inBar ? 30 : (255 - hue + noise) & 0xff;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('tEXt', Buffer.from(`frame\0${frame}`, 'latin1')),
    chunk('IDAT', deflateSync(raw, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const log = [];
for (let frame = 0; frame < FRAMES; frame++) {
  const bytes = png(frame);
  const fh = await open(target, 'w');
  const third = Math.floor(bytes.length / 3);
  await fh.write(bytes.subarray(0, third));
  await sleep(PAUSE);
  await fh.write(bytes.subarray(third, 2 * third));
  await sleep(PAUSE);
  await fh.write(bytes.subarray(2 * third));
  await fh.close();
  log.push({ frame: String(frame), doneAt: Date.now(), bytes: bytes.length });
  await sleep(500);
}
await writeFile(logFile, JSON.stringify(log));
