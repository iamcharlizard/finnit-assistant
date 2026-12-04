#!/usr/bin/env node
// Draws the "Finnit Dev" and "Finnit Beta" icons: the brand icons with a
// "DEV" (amber) or "BETA" (pink) band, so the development and beta variants
// (APP_VARIANT, see app.config.ts) are easy to tell apart from each other and
// from the App Store app on the same phone.
//
//   node scripts/dev-icon.mjs
//
// Reads assets/images/brand/finnit-icon-1024.png (RGB, no alpha: what the
// App Store asks for) and finnit-adaptive-icon-1024.png (Android's adaptive
// foreground, RGBA) and writes each variant's copies to
// assets/images/brand/dev/ and assets/images/brand/beta/.
// The results are committed (EAS builds them too); run it again only when the
// brand icons change. No dependencies: PNGs are read and written with zlib and
// the letters are drawn from strokes.

import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const BRAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images', 'brand');

// The letters take the icon's own dark background color.
const INK = [18, 19, 26];

// One band per variant: amber (the usual "not production" color) for Dev,
// pink for Beta (far from the logo's cyan and violet), so the two local
// apps don't look alike either.
const BADGES = [
  { folder: 'dev', text: 'DEV', band: [255, 176, 32] },
  { folder: 'beta', text: 'BETA', band: [244, 114, 182] },
];

/* ---------- PNG (8-bit RGB / RGBA, not interlaced) ---------- */

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPng(file) {
  const data = readFileSync(file);
  if (!data.subarray(0, 8).equals(SIGNATURE)) throw new Error(`${file}: not a PNG`);
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let pos = 8; pos < data.length; ) {
    const length = data.readUInt32BE(pos);
    const type = data.toString('latin1', pos + 4, pos + 8);
    const body = data.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, color, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) {
        throw new Error(`${file}: only 8-bit RGB/RGBA PNGs without interlacing`);
      }
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[row + x - channels] : 0;
      const b = y > 0 ? pixels[row - stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[row - stride + x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[row + x] = (line[x] + predictor) & 0xff;
    }
  }
  return { width, height, channels, pixels };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

function writePng(file, { width, height, channels, pixels }) {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // no filter
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  writeFileSync(
    file,
    Buffer.concat([
      SIGNATURE,
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/* ---------- drawing ---------- */

/** Paints `color` over the pixel with `coverage` (0..1); RGBA becomes opaque by it. */
function blend(image, x, y, color, coverage) {
  if (coverage <= 0 || x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * image.channels;
  const alpha = image.channels === 4 ? image.pixels[i + 3] / 255 : 1;
  const out = coverage + alpha * (1 - coverage);
  for (let k = 0; k < 3; k++) {
    const under = image.pixels[i + k] * alpha * (1 - coverage);
    image.pixels[i + k] = Math.round(out > 0 ? (color[k] * coverage + under) / out : 0);
  }
  if (image.channels === 4) image.pixels[i + 3] = Math.round(out * 255);
}

const SAMPLES = 4; // 4×4 samples per pixel: smooth edges

/** Fills the shape `inside(x, y)` within the box, antialiased. */
function fill(image, box, color, inside) {
  for (let y = Math.floor(box.y0); y < Math.ceil(box.y1); y++) {
    for (let x = Math.floor(box.x0); x < Math.ceil(box.x1); x++) {
      let hits = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          if (inside(x + (sx + 0.5) / SAMPLES, y + (sy + 0.5) / SAMPLES)) hits++;
        }
      }
      blend(image, x, y, color, hits / (SAMPLES * SAMPLES));
    }
  }
}

function roundedRect(image, { x0, y0, x1, y1, radius }, color) {
  fill(image, { x0, y0, x1, y1 }, color, (x, y) => {
    const dx = Math.max(x0 + radius - x, 0, x - (x1 - radius));
    const dy = Math.max(y0 + radius - y, 0, y - (y1 - radius));
    return dx * dx + dy * dy <= radius * radius;
  });
}

/*
 * "DEV" and "BETA" in strokes on a 100-unit cap height, stroke 20 (round
 * ends): each stroke is a segment or a right half ring (D's and B's bowls).
 */
const STROKE = 20;
const GLYPHS = {
  A: {
    width: 80,
    segments: [
      [10, 90, 40, 10],
      [40, 10, 70, 90],
      [21, 62, 59, 62],
    ],
  },
  B: {
    width: 74,
    segments: [
      [10, 10, 10, 90],
      [10, 10, 40, 10],
      [10, 50, 44, 50],
      [10, 90, 44, 90],
    ],
    arcs: [
      { cx: 40, cy: 30, r: 20 },
      { cx: 44, cy: 70, r: 20 },
    ],
  },
  D: {
    width: 80,
    segments: [
      [10, 10, 10, 90],
      [10, 10, 30, 10],
      [10, 90, 30, 90],
    ],
    arcs: [{ cx: 30, cy: 50, r: 40 }],
  },
  E: {
    width: 70,
    segments: [
      [10, 10, 10, 90],
      [10, 10, 60, 10],
      [10, 50, 52, 50],
      [10, 90, 60, 90],
    ],
  },
  T: {
    width: 80,
    segments: [
      [10, 10, 70, 10],
      [40, 10, 40, 90],
    ],
  },
  V: {
    width: 84,
    segments: [
      [10, 10, 42, 90],
      [42, 90, 74, 10],
    ],
  },
};
const GAP = 16;
const textWidth = (word) => [...word].reduce((sum, ch) => sum + GLYPHS[ch].width, 0) + GAP * (word.length - 1);

function segmentDistance(px, py, [ax, ay, bx, by]) {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}
function arcDistance(px, py, { cx, cy, r }) {
  // The right half of the ring; left of its center, its ends.
  if (px >= cx) return Math.abs(Math.hypot(px - cx, py - cy) - r);
  return Math.min(Math.hypot(px - cx, py - (cy - r)), Math.hypot(px - cx, py - (cy + r)));
}

/** Writes `word` with its cap height `size`, centered on (cx, cy). */
function text(image, word, { cx, cy, size }, color) {
  const scale = size / 100;
  const width = textWidth(word);
  const x0 = cx - (width * scale) / 2;
  const y0 = cy - size / 2;
  let left = 0;
  const placed = [...word].map((ch) => {
    const glyph = { ...GLYPHS[ch], left };
    left += GLYPHS[ch].width + GAP;
    return glyph;
  });
  fill(image, { x0, y0, x1: x0 + width * scale, y1: y0 + size }, color, (x, y) => {
    const u = (x - x0) / scale;
    const v = (y - y0) / scale;
    return placed.some((glyph) => {
      const gx = u - glyph.left;
      if (gx < -STROKE || gx > glyph.width + STROKE) return false;
      if (glyph.segments.some((s) => segmentDistance(gx, v, s) <= STROKE / 2)) return true;
      return (glyph.arcs ?? []).some((arc) => arcDistance(gx, v, arc) <= STROKE / 2);
    });
  });
}

/* ---------- the icons ---------- */

for (const { folder, text: word, band } of BADGES) {
  const out = join(BRAND, folder);
  mkdirSync(out, { recursive: true });

  // iOS (and Android's legacy icon): a band across the bottom, below the
  // logo, inside the rounded corners' reach only at its ends.
  {
    const icon = readPng(join(BRAND, 'finnit-icon-1024.png'));
    const top = Math.round(icon.height * 0.82);
    roundedRect(icon, { x0: 0, y0: top, x1: icon.width, y1: icon.height, radius: 0 }, band);
    text(icon, word, { cx: icon.width / 2, cy: (top + icon.height) / 2 - 8, size: 96 }, INK);
    if (icon.channels !== 3) throw new Error('finnit-icon-1024.png must have no alpha channel');
    writePng(join(out, `finnit-icon-${folder}-1024.png`), icon);
  }

  // Android's adaptive foreground: launchers crop it to a shape inside the
  // central 66%, so a pill with the word sits under the logo, within that zone.
  {
    const icon = readPng(join(BRAND, 'finnit-adaptive-icon-1024.png'));
    const size = 44;
    const width = (textWidth(word) * size) / 100 + 72;
    const cx = icon.width / 2;
    const box = { x0: cx - width / 2, y0: 722, x1: cx + width / 2, y1: 800 };
    roundedRect(icon, { ...box, radius: (box.y1 - box.y0) / 2 }, band);
    text(icon, word, { cx, cy: (box.y0 + box.y1) / 2, size }, INK);
    writePng(join(out, `finnit-adaptive-icon-${folder}-1024.png`), icon);
  }

  console.log(`Wrote ${out}/finnit-icon-${folder}-1024.png and finnit-adaptive-icon-${folder}-1024.png`);
}
