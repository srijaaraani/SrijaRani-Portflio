/* Makes the link-preview thumbnail (assets/og-image.png) from the dark favicon.
   Preview bots (WhatsApp, LinkedIn, …) don't accept .ico files, so this turns
   the icon into a PNG. Run it again after replacing the favicon:

     node scripts/make-og-image.js

   The icon is centred on a square with room around it. The background is the
   site's dark colour behind a light icon, or its light colour behind a dark
   icon, so the thumbnail shows in every app.

   No dependencies. Reads .ico files holding a PNG or a 32-bit bitmap. */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const root = path.resolve(__dirname, "..");
const src = path.join(root, "assets", "favicon_dark.ico");
const out = path.join(root, "assets", "og-image.png");
const SIDE = 400;
const DARK_BG = [0x10, 0x13, 0x15];  // site background, dark theme
const LIGHT_BG = [0xf3, 0xf4, 0xf4]; // site background, light theme
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/* ---------- read the .ico: returns { w, h, rgba } ---------- */
function readIco(file) {
  const ico = fs.readFileSync(file);
  if (ico.readUInt16LE(2) !== 1) throw new Error("Not an .ico file: " + file);
  let best = null;
  for (let i = 0, n = ico.readUInt16LE(4); i < n; i++) {
    const e = 6 + i * 16;
    const w = ico[e] || 256, h = ico[e + 1] || 256;
    if (!best || w * h > best.w * best.h) best = { w, h, size: ico.readUInt32LE(e + 8), offset: ico.readUInt32LE(e + 12) };
  }
  const img = ico.subarray(best.offset, best.offset + best.size);
  return img.subarray(0, 8).equals(PNG_SIG) ? readPng(img) : readBmp(img);
}

function readBmp(img) {
  // 32-bit bitmap: rows stored bottom-up as blue, green, red, alpha
  const header = img.readUInt32LE(0), w = img.readInt32LE(4), h = img.readInt32LE(8) / 2; // height counts the mask too
  const bpp = img.readUInt16LE(14);
  if (bpp !== 32) throw new Error(`Only 32-bit bitmap icons are supported (this one is ${bpp}-bit)`);
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = header + ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4;
      rgba[d] = img[s + 2]; rgba[d + 1] = img[s + 1]; rgba[d + 2] = img[s]; rgba[d + 3] = img[s + 3];
    }
  return { w, h, rgba };
}

function readPng(buf) {
  let p = 8, w, h, depth, type, interlace;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString("ascii", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (kind === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; interlace = data[12]; }
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    p += 12 + len;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !channels || interlace) throw new Error("Only 8-bit, non-interlaced grey/RGB/RGBA PNG icons are supported");
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * channels, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? px[y * stride + i - channels] : 0;
      const b = y ? px[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? px[(y - 1) * stride + i - channels] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + i] = v & 255;
    }
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = i * channels, d = i * 4;
    if (channels >= 3) { rgba[d] = px[s]; rgba[d + 1] = px[s + 1]; rgba[d + 2] = px[s + 2]; }
    else rgba[d] = rgba[d + 1] = rgba[d + 2] = px[s];
    rgba[d + 3] = channels === 4 ? px[s + 3] : channels === 2 ? px[s + 1] : 255;
  }
  return { w, h, rgba };
}

/* ---------- write a PNG ---------- */
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};

/* ---------- build the thumbnail ---------- */
const icon = readIco(src);
// How light is the icon itself (its visible pixels)? Pick the opposite background.
let lum = 0, weight = 0;
for (let i = 0; i < icon.w * icon.h; i++) {
  const a = icon.rgba[i * 4 + 3] / 255;
  lum += a * (0.2126 * icon.rgba[i * 4] + 0.7152 * icon.rgba[i * 4 + 1] + 0.0722 * icon.rgba[i * 4 + 2]);
  weight += a;
}
const iconIsLight = weight && lum / weight > 128;
const BG = iconIsLight ? DARK_BG : LIGHT_BG;

const side = Math.max(SIDE, icon.w, icon.h);
const ox = Math.floor((side - icon.w) / 2), oy = Math.floor((side - icon.h) / 2);
const raw = Buffer.alloc(side * (1 + side * 3));
for (let y = 0; y < side; y++) {
  const row = y * (1 + side * 3); // first byte of each row: filter 0 (none)
  for (let x = 0; x < side; x++) {
    let [r, g, b] = BG;
    const ix = x - ox, iy = y - oy;
    if (ix >= 0 && ix < icon.w && iy >= 0 && iy < icon.h) {
      const s = (iy * icon.w + ix) * 4, a = icon.rgba[s + 3] / 255;
      r = Math.round(icon.rgba[s] * a + r * (1 - a));
      g = Math.round(icon.rgba[s + 1] * a + g * (1 - a));
      b = Math.round(icon.rgba[s + 2] * a + b * (1 - a));
    }
    const d = row + 1 + x * 3;
    raw[d] = r; raw[d + 1] = g; raw[d + 2] = b;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(side, 0); ihdr.writeUInt32BE(side, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
fs.writeFileSync(out, Buffer.concat([PNG_SIG, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
console.log(`Wrote ${path.relative(root, out)} (${side}×${side}) from a ${icon.w}×${icon.h} ${iconIsLight ? "light" : "dark"} icon, on a ${iconIsLight ? "dark" : "light"} background`);
