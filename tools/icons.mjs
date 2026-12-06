// Daily Dungeon Runner: the app icons (the favicon's glowing doorway), drawn as PNGs at build time so there are no
// binary files to keep: icon(size, {maskable}) returns a PNG buffer. Maskable icons keep the door inside the middle 80%
// (Android crops them to a circle or a squircle) and fill the corners; the others have rounded corners of their own.
import zlib from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// an arch: a rectangle from y=top+r down to bottom, with a half circle of radius r on top, centred on cx
function inArch(x, y, cx, top, r, bottom) {
  if (y > bottom || Math.abs(x - cx) > r) return false;
  if (y >= top + r) return true;
  return (x - cx) ** 2 + (y - top - r) ** 2 <= r * r;
}

// the colour at (x, y) on the favicon's 64x64 grid
function paint(x, y, maskable) {
  const bg = mix(hex('#2a2230'), hex('#0c0a10'), Math.min(1, y / 64));
  if (!maskable) {                                             // rounded corners, radius 12
    const qx = Math.max(12 - x, x - 52, 0), qy = Math.max(12 - y, y - 52, 0);
    if (qx * qx + qy * qy > 144) return null;
  }
  let c = bg;
  // the torchlight spilling round the door
  const d = Math.hypot(x - 32, y - 40);
  c = mix(c, hex('#f59e0b'), Math.max(0, 0.28 * (1 - d / 30)));
  if (inArch(x, y, 32, 12, 18, 58)) {                          // the stone frame, lit along its top
    c = hex('#57534e');
    if (!inArch(x, y, 32, 14, 16, 58)) c = hex('#78716c');
  }
  if (inArch(x, y, 32, 19, 12, 58)) {                          // the doorway's glow
    c = mix(hex('#fde68a'), hex('#f59e0b'), Math.min(1, Math.max(0, (y - 22) / 34)));
    // the portcullis: three bars and a crossbar
    if (y >= 20 && y <= 40 && ((x >= 23 && x <= 26) || (x >= 30.5 && x <= 33.5) || (x >= 38 && x <= 41))) c = hex('#3f3f46');
    if (y >= 30 && y <= 32.5 && x >= 21 && x <= 43) c = hex('#3f3f46');
  }
  if (y > 58 && y <= 60 && x > 8 && x < 56) c = hex('#44403c');  // the threshold
  return c;
}

export function icon(size, opts) {
  const maskable = !!(opts && opts.maskable), S = 4, buf = Buffer.alloc(size * size * 4);
  // maskable: the 64 grid shrunk into the middle 80%, the background carried to the edges
  const scale = maskable ? 64 / (size * 0.8) : 64 / size, off = maskable ? size * 0.1 : 0;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const x = (px + (sx + 0.5) / S - off) * scale, y = (py + (sy + 0.5) / S - off) * scale;
      const c = maskable && (x < 0 || y < 0 || x > 64 || y > 64)
        ? mix(hex('#2a2230'), hex('#0c0a10'), Math.min(1, Math.max(0, y / 64)))
        : paint(x, y, maskable);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const i = (py * size + px) * 4;
    if (a) { buf[i] = Math.round(r / a); buf[i + 1] = Math.round(g / a); buf[i + 2] = Math.round(b / a); }
    buf[i + 3] = Math.round(255 * a / (S * S));
  }
  return png(size, buf);
}
