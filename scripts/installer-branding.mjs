/* Generate the Windows installer / uninstaller branding bitmaps.

   NSIS (MUI2) reads fixed-size BMPs, so the installer identity cannot be an
   SVG or a PNG: the welcome/finish panel is 164x314 and the page header strip
   is 150x57, both 24-bit BMP. This script derives them from the same brand
   wordmark the console ships (public/redesign/brand/nika-hub-dark.png), so the
   installer, the uninstaller and the app show one logo.

   Palette (the approved installer identity):
     chocolate brown  #3D2B1F  background of the panel and the header strip
     lime green       #C0D930  the signal bars of the mark, rule accents
     white            #FFFFFF  the NIKA Hub wordmark
     off-white        #F7F3EC  the installing page detail area (in the .nsi)

   The wordmark PNG carries the teal signal bars of the console palette; they
   are recoloured to lime here rather than redrawn, so the mark's geometry is
   exactly the shipped one.

   Usage: node scripts/installer-branding.mjs [--check]
   --check only verifies the committed files still match what this produces.
*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORDMARK = path.join(ROOT, 'public/redesign/brand/nika-hub-dark.png');
const OUT_DIR = path.join(ROOT, 'electron');

const BROWN = [0x3d, 0x2b, 0x1f];
const BROWN_DEEP = [0x2e, 0x1f, 0x16];
const LIME = [0xc0, 0xd9, 0x30];
const WHITE = [0xff, 0xff, 0xff];
const CHARCOAL = [0x2a, 0x23, 0x20];

/* ---------- PNG in ---------- */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  let palette = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG unsupported');
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error('bit depth ' + bitDepth + ' unsupported');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!ch) throw new Error('colour type ' + colorType + ' unsupported');
  const stride = w * ch;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? line[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      if (ft === 1) line[x] = (line[x] + a) & 255;
      else if (ft === 2) line[x] = (line[x] + b) & 255;
      else if (ft === 3) line[x] = (line[x] + ((a + b) >> 1)) & 255;
      else if (ft === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        line[x] = (line[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (colorType === 0) { const v = line[x]; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255; }
      else if (colorType === 2) { out[o] = line[x * 3]; out[o + 1] = line[x * 3 + 1]; out[o + 2] = line[x * 3 + 2]; out[o + 3] = 255; }
      else if (colorType === 3) {
        const i = line[x];
        out[o] = palette[i * 3]; out[o + 1] = palette[i * 3 + 1]; out[o + 2] = palette[i * 3 + 2];
        out[o + 3] = trns && i < trns.length ? trns[i] : 255;
      } else if (colorType === 4) { const v = line[x * 2]; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = line[x * 2 + 1]; }
      else { out[o] = line[x * 4]; out[o + 1] = line[x * 4 + 1]; out[o + 2] = line[x * 4 + 2]; out[o + 3] = line[x * 4 + 3]; }
    }
    prev = line;
  }
  return { w, h, data: out };
}

/* ---------- canvas ---------- */
function canvas(w, h, rgb) {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = rgb[0]; data[i * 4 + 1] = rgb[1]; data[i * 4 + 2] = rgb[2]; data[i * 4 + 3] = 255;
  }
  return { w, h, data };
}

function rect(c, x0, y0, w, h, rgb, alpha = 1) {
  for (let y = Math.max(0, y0); y < Math.min(c.h, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(c.w, x0 + w); x++) {
      const o = (y * c.w + x) * 4;
      for (let k = 0; k < 3; k++) c.data[o + k] = Math.round(c.data[o + k] * (1 - alpha) + rgb[k] * alpha);
    }
  }
}

/* Box-filter downscale with premultiplied alpha: crisp at these small sizes. */
function scale(img, dw, dh) {
  const out = Buffer.alloc(dw * dh * 4);
  const sx = img.w / dw, sy = img.h / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.ceil((y + 1) * sy));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.ceil((x + 1) * sx));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < Math.min(img.h, y1); yy++) {
        for (let xx = x0; xx < Math.min(img.w, x1); xx++) {
          const o = (yy * img.w + xx) * 4;
          const al = img.data[o + 3] / 255;
          r += img.data[o] * al; g += img.data[o + 1] * al; b += img.data[o + 2] * al;
          a += al; n++;
        }
      }
      const o = (y * dw + x) * 4;
      if (n === 0 || a === 0) { out[o] = out[o + 1] = out[o + 2] = 0; out[o + 3] = 0; continue; }
      out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a);
      out[o + 3] = Math.round((a / n) * 255);
    }
  }
  return { w: dw, h: dh, data: out };
}

function over(c, img, x0, y0) {
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const s = (y * img.w + x) * 4, a = img.data[s + 3] / 255;
      if (a <= 0) continue;
      const dx = x0 + x, dy = y0 + y;
      if (dx < 0 || dy < 0 || dx >= c.w || dy >= c.h) continue;
      const d = (dy * c.w + dx) * 4;
      for (let k = 0; k < 3; k++) c.data[d + k] = Math.round(c.data[d + k] * (1 - a) + img.data[s + k] * a);
    }
  }
}

/* The console wordmark is white text + teal bars; the installer identity is
   white text + lime bars, so only the teal pixels change. */
function toLime(wordmark) {
  const out = { w: wordmark.w, h: wordmark.h, data: Buffer.from(wordmark.data) };
  for (let i = 0; i < out.w * out.h; i++) {
    const o = i * 4;
    if (out.data[o + 3] < 8) continue;
    const [r, g, b] = [out.data[o], out.data[o + 1], out.data[o + 2]];
    const isTeal = g > 0x90 && b > 0x80 && r < 0x70;
    const isWhite = r > 0xd0 && g > 0xd0 && b > 0xd0;
    if (isTeal) { out.data[o] = LIME[0]; out.data[o + 1] = LIME[1]; out.data[o + 2] = LIME[2]; }
    else if (!isWhite) { out.data[o] = WHITE[0]; out.data[o + 1] = WHITE[1]; out.data[o + 2] = WHITE[2]; }
  }
  return out;
}

/* ---------- BMP / ICO out ---------- */
function encodeBmp24(c) {
  const rowSize = Math.floor((24 * c.w + 31) / 32) * 4;
  const pixels = Buffer.alloc(rowSize * c.h);
  for (let y = 0; y < c.h; y++) {
    const srcY = c.h - 1 - y; /* BMP rows are bottom-up */
    for (let x = 0; x < c.w; x++) {
      const s = (srcY * c.w + x) * 4, d = y * rowSize + x * 3;
      pixels[d] = c.data[s + 2]; pixels[d + 1] = c.data[s + 1]; pixels[d + 2] = c.data[s];
    }
  }
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(54 + pixels.length, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(c.w, 18);
  header.writeInt32LE(c.h, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(pixels.length, 34);
  header.writeInt32LE(2835, 38);
  header.writeInt32LE(2835, 42);
  return Buffer.concat([header, pixels]);
}

function encodeIcoPng(entries) {
  /* entries: [{size, png}] — PNG-compressed ICO entries (Vista+ and NSIS 3). */
  const count = entries.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(count, 4);
  let offset = header.length;
  const blobs = [];
  entries.forEach((e, i) => {
    const p = 6 + i * 16;
    header[p] = e.size >= 256 ? 0 : e.size;
    header[p + 1] = e.size >= 256 ? 0 : e.size;
    header[p + 2] = 0; header[p + 3] = 0;
    header.writeUInt16LE(1, p + 4);
    header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(e.png.length, p + 8);
    header.writeUInt32LE(offset, p + 12);
    offset += e.png.length;
    blobs.push(e.png);
  });
  return Buffer.concat([header, ...blobs]);
}

function encodePng(c) {
  const raw = Buffer.alloc(c.h * (c.w * 4 + 1));
  for (let y = 0; y < c.h; y++) c.data.copy(raw, y * (c.w * 4 + 1) + 1, y * c.w * 4, (y + 1) * c.w * 4);
  const idat = zlib.deflateSync(raw, { level: 9 });
  const chunks = [];
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
    chunks.push(len, t, data, crc);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0); ihdr.writeUInt32BE(c.h, 4); ihdr[8] = 8; ihdr[9] = 6;
  chunk('IHDR', ihdr); chunk('IDAT', idat); chunk('IEND', Buffer.alloc(0));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------- the artwork ---------- */
function welcomePanel(wordmark, opts) {
  const o = opts || {};
  const c = canvas(164, 314, BROWN);
  /* a deeper band behind the lockup keeps the wordmark off a flat field */
  rect(c, 0, 0, 164, 314, BROWN);
  rect(c, 0, 96, 164, 122, BROWN_DEEP);
  const logo = scale(wordmark, 132, 18);
  const logoY = o.logoY || 146;
  over(c, logo, 16, logoY);
  if (o.ruleAbove) {
    rect(c, 16, logoY - 14, 52, 3, LIME);
  } else {
    rect(c, 16, logoY + 26, 52, 3, LIME);
  }
  return c;
}

function headerStrip(wordmark) {
  const c = canvas(150, 57, BROWN);
  rect(c, 0, 0, 150, 57, BROWN);
  over(c, scale(wordmark, 120, 16), 15, 17);
  rect(c, 0, 53, 150, 4, LIME); /* lime base line under the strip */
  return c;
}

function iconCanvas(size) {
  /* Same mark geometry as public/redesign/icon.svg (bars at 42,50 of a 180
     box), on the installer's brown field with lime bars. */
  const c = canvas(size, size, BROWN);
  const s = size / 180;
  const bars = [[0, 56, 18, 24], [26, 36, 18, 44], [52, 18, 18, 62], [78, 0, 18, 80]];
  for (const [bx, by, bw, bh] of bars) {
    const x0 = Math.round((42 + bx) * s), y0 = Math.round((50 + by) * s);
    const w = Math.max(1, Math.round(bw * s)), h = Math.max(1, Math.round(bh * s));
    rect(c, x0, y0, w, h, LIME);
  }
  return c;
}

function build() {
  const wordmark = toLime(decodePng(fs.readFileSync(WORDMARK)));
  const files = {
    'welcome.bmp': encodeBmp24(welcomePanel(wordmark, { logoY: 146 })),
    'unwelcome.bmp': encodeBmp24(welcomePanel(wordmark, { logoY: 150, ruleAbove: true })),
    'header.bmp': encodeBmp24(headerStrip(wordmark)),
    'unheader.bmp': encodeBmp24(headerStrip(wordmark)),
    'installer-icon.ico': encodeIcoPng([16, 24, 32, 48, 64, 128, 256].map((size) => ({
      size, png: encodePng(iconCanvas(size)),
    }))),
  };
  return files;
}

const check = process.argv.includes('--check');
const files = build();
let stale = 0;
for (const [name, bytes] of Object.entries(files)) {
  const file = path.join(OUT_DIR, name);
  if (check) {
    const onDisk = fs.existsSync(file) ? fs.readFileSync(file) : null;
    const same = onDisk && onDisk.equals(bytes);
    if (!same) { stale++; console.error('stale: electron/' + name); }
    else console.log('ok: electron/' + name + ' (' + bytes.length + ' bytes)');
  } else {
    fs.writeFileSync(file, bytes);
    console.log('wrote electron/' + name + ' (' + bytes.length + ' bytes)');
  }
}
if (check && stale) process.exit(1);
