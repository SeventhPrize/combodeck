// A tiny WebM writer for tests: VP8 frames (from WebCodecs' VideoEncoder) in one cluster.

/** An EBML element: its id bytes, an 8-byte size and the content. */
function el(id, ...content) {
  const body = Buffer.concat(content.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(c))));
  const size = Buffer.alloc(8);
  size[0] = 0x01;
  size.writeUIntBE(body.length, 2, 6);
  return Buffer.concat([Buffer.from(id), size, body]);
}

const uint = (id, v) => {
  const b = [];
  do {
    b.unshift(v & 0xff);
    v = Math.floor(v / 256);
  } while (v > 0);
  return el(id, Buffer.from(b));
};
const str = (id, s) => el(id, Buffer.from(s, 'latin1'));
const float = (id, v) => {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(v);
  return el(id, b);
};

/**
 * A WebM file of VP8 `frames` (`{ data: number[], timestamp: µs, key: boolean }`) of the given
 * size, `durationMs` long.
 */
export function webm(frames, width, height, durationMs) {
  const header = el([0x1a, 0x45, 0xdf, 0xa3], uint([0x42, 0x86], 1), uint([0x42, 0xf7], 1), uint([0x42, 0xf2], 4), uint([0x42, 0xf3], 8), str([0x42, 0x82], 'webm'), uint([0x42, 0x87], 2), uint([0x42, 0x85], 2));
  const info = el([0x15, 0x49, 0xa9, 0x66], uint([0x2a, 0xd7, 0xb1], 1_000_000), str([0x4d, 0x80], 'test'), str([0x57, 0x41], 'test'), float([0x44, 0x89], durationMs));
  const video = el([0xe0], uint([0xb0], width), uint([0xba], height));
  const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], uint([0xd7], 1), uint([0x73, 0xc5], 1), uint([0x83], 1), str([0x86], 'V_VP8'), video));
  const blocks = frames.map((f) => {
    const head = Buffer.alloc(4);
    head[0] = 0x81; // track 1
    head.writeInt16BE(Math.round(f.timestamp / 1000), 1);
    head[3] = f.key ? 0x80 : 0;
    return el([0xa3], head, Buffer.from(f.data));
  });
  const cluster = el([0x1f, 0x43, 0xb6, 0x75], uint([0xe7], 0), ...blocks);
  return Buffer.concat([header, el([0x18, 0x53, 0x80, 0x67], info, tracks, cluster)]);
}

/**
 * Encode solid-colour VP8 frames in the page (`colourAt(ms)` gives the colour), every frame a key
 * frame, `fps` frames per second for `durationMs`. Returns the WebM file.
 */
export async function solidWebm(page, { width = 64, height = 48, fps = 10, durationMs = 2000, switchMs = 1000 } = {}) {
  const frames = await page.evaluate(
    async ([w, h, rate, total, at]) => {
      const out = [];
      const encoder = new VideoEncoder({
        output: (chunk) => {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          out.push({ data: [...data], timestamp: chunk.timestamp, key: chunk.type === 'key' });
        },
        error: (e) => {
          throw e;
        },
      });
      encoder.configure({ codec: 'vp8', width: w, height: h, bitrate: 200_000, framerate: rate });
      const canvas = new OffscreenCanvas(w, h);
      const g = canvas.getContext('2d');
      for (let i = 0; i * (1000 / rate) < total; i++) {
        const ms = i * (1000 / rate);
        g.fillStyle = ms < at ? '#ff0000' : '#0000ff';
        g.fillRect(0, 0, w, h);
        const frame = new VideoFrame(canvas, { timestamp: Math.round(ms * 1000), duration: Math.round(1e6 / rate) });
        encoder.encode(frame, { keyFrame: true });
        frame.close();
      }
      await encoder.flush();
      encoder.close();
      return out;
    },
    [width, height, fps, durationMs, switchMs],
  );
  return webm(frames, width, height, durationMs);
}
