/**
 * A TrueType font cut down to the few glyphs the HUD writes (a video game's kit faces, src/ui/fonts): the outlines of
 * the characters asked for (and the parts a composite glyph is made of) are kept, every other glyph is emptied, the
 * character map is made again for those characters only (so any other character falls through to the next font), the
 * layout tables are dropped (the HUD's short names and numbers need none), the hinting kept, and the name table is made
 * again under the new family name with the font's copyright and licence lines (the SIL Open Font License asks that a
 * changed font keeps its notice and does not carry a reserved name).
 *
 *   node tools/fontSubset.mjs <in.ttf> <out.ttf> <family> <characters> <copyright>
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , from, to, family, chars, copyright] = process.argv;
if (!copyright) throw new Error('fontSubset: node tools/fontSubset.mjs <in.ttf> <out.ttf> <family> <characters> <copyright>');
const font = readFileSync(from);
/** The font's tables by tag. */
const tables = new Map();
for (let k = 0; k < font.readUInt16BE(4); k++) {
  const at = 12 + 16 * k, offset = font.readUInt32BE(at + 8);
  tables.set(font.toString('latin1', at, at + 4), font.subarray(offset, offset + font.readUInt32BE(at + 12)));
}

/** The glyph of each character asked for, from the font's Unicode map (format 4, Windows BMP). */
function glyphsOf(cmap, codes) {
  let sub = -1;
  for (let k = 0; k < cmap.readUInt16BE(2); k++) if (cmap.readUInt16BE(4 + 8 * k) === 3 && cmap.readUInt16BE(6 + 8 * k) === 1) sub = cmap.readUInt32BE(8 + 8 * k);
  if (sub < 0 || cmap.readUInt16BE(sub) !== 4) throw new Error('fontSubset: no format 4 Unicode map');
  const n = cmap.readUInt16BE(sub + 6) / 2, ends = sub + 14, starts = ends + 2 * n + 2, deltas = starts + 2 * n, ranges = deltas + 2 * n;
  const found = new Map();
  for (const code of codes) {
    for (let k = 0; k < n; k++) {
      if (code > cmap.readUInt16BE(ends + 2 * k) || code < cmap.readUInt16BE(starts + 2 * k)) continue;
      const range = cmap.readUInt16BE(ranges + 2 * k), delta = cmap.readUInt16BE(deltas + 2 * k);
      const glyph = range === 0 ? (code + delta) & 0xffff : cmap.readUInt16BE(ranges + 2 * k + range + 2 * (code - cmap.readUInt16BE(starts + 2 * k)));
      if (glyph) found.set(code, range === 0 ? glyph : (glyph + delta) & 0xffff);
      break;
    }
  }
  return found;
}

const codes = [...new Set([...chars].map(c => c.codePointAt(0)))].sort((a, b) => a - b);
const glyphOf = glyphsOf(tables.get('cmap'), codes);
const missing = codes.filter(c => !glyphOf.has(c));
if (missing.length) console.warn(`fontSubset: ${from} has no glyph for ${missing.map(c => `U+${c.toString(16)}`).join(' ')}`);

// The outlines kept: the glyphs asked for, the missing-glyph box, and a composite's parts.
const head = Buffer.from(tables.get('head')), loca = tables.get('loca'), glyf = tables.get('glyf');
const count = tables.get('maxp').readUInt16BE(4), isLong = head.readInt16BE(50) === 1;
const placeOf = g => (isLong ? loca.readUInt32BE(4 * g) : 2 * loca.readUInt16BE(2 * g));
const kept = new Set([0, ...glyphOf.values()]);
for (const g of kept) {
  const a = placeOf(g), b = placeOf(g + 1);
  if (b <= a || glyf.readInt16BE(a) >= 0) continue;
  // A composite glyph: each part's flags and glyph, then its arguments and transform, while MORE_COMPONENTS is set.
  for (let at = a + 10; ;) {
    const flags = glyf.readUInt16BE(at);
    kept.add(glyf.readUInt16BE(at + 2));
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    if (!(flags & 0x20)) break;
  }
}
const outlines = [], places = Buffer.alloc(4 * (count + 1));
let size = 0;
for (let g = 0; g < count; g++) {
  places.writeUInt32BE(size, 4 * g);
  if (!kept.has(g)) continue;
  const data = glyf.subarray(placeOf(g), placeOf(g + 1)), padded = Buffer.alloc((data.length + 3) & ~3);
  data.copy(padded);
  outlines.push(padded);
  size += padded.length;
}
places.writeUInt32BE(size, 4 * count);
head.writeInt16BE(1, 50);
head.writeUInt32BE(0, 8);

/** The Unicode map made again: one segment a character kept, then the closing one. */
function mapOf(pairs) {
  const n = pairs.length + 1, sub = Buffer.alloc(16 + 8 * n), search = 2 * 2 ** Math.floor(Math.log2(n));
  sub.writeUInt16BE(4, 0); sub.writeUInt16BE(sub.length, 2); sub.writeUInt16BE(2 * n, 6);
  sub.writeUInt16BE(search, 8); sub.writeUInt16BE(Math.log2(search / 2), 10); sub.writeUInt16BE(2 * n - search, 12);
  [...pairs, [0xffff, 0]].forEach(([code, glyph], k) => {
    sub.writeUInt16BE(code, 14 + 2 * k);
    sub.writeUInt16BE(code, 16 + 2 * n + 2 * k);
    sub.writeUInt16BE(code === 0xffff ? 1 : (glyph - code) & 0xffff, 16 + 4 * n + 2 * k);
  });
  const header = Buffer.alloc(12);
  header.writeUInt16BE(1, 2); header.writeUInt16BE(3, 4); header.writeUInt16BE(1, 6); header.writeUInt32BE(12, 8);
  return Buffer.concat([header, sub]);
}

/** The name table made again: the copyright, the family and style, the licence. */
function namesOf(names) {
  const texts = names.map(([, text]) => Buffer.from(text, 'utf16le').swap16()), header = Buffer.alloc(6 + 12 * names.length);
  header.writeUInt16BE(names.length, 2); header.writeUInt16BE(header.length, 4);
  let at = 0;
  names.forEach(([id], k) => {
    const r = 6 + 12 * k;
    header.writeUInt16BE(3, r); header.writeUInt16BE(1, r + 2); header.writeUInt16BE(0x409, r + 4); header.writeUInt16BE(id, r + 6);
    header.writeUInt16BE(texts[k].length, r + 8); header.writeUInt16BE(at, r + 10);
    at += texts[k].length;
  });
  return Buffer.concat([header, ...texts]);
}

const post = Buffer.alloc(32);
tables.get('post').copy(post, 0, 0, 32);
post.writeUInt32BE(0x00030000, 0);
const out = new Map([...tables].filter(([tag]) => ['OS/2', 'cvt ', 'fpgm', 'gasp', 'hhea', 'hmtx', 'maxp', 'prep'].includes(tag)));
out.set('head', head).set('loca', places).set('glyf', Buffer.concat(outlines)).set('post', post).set('cmap', mapOf([...glyphOf]));
out.set('name', namesOf([[0, copyright], [1, family], [2, 'Regular'], [4, family], [6, family.replace(/\s/g, '')], [13, 'This Font Software is licensed under the SIL Open Font License, Version 1.1.'], [14, 'https://openfontlicense.org']]));

// The file: the directory, then each table on a four-byte boundary, each with its checksum, and the whole file's in head.
const sum = b => { let s = 0; for (let k = 0; k + 3 < b.length; k += 4) s = (s + b.readUInt32BE(k)) >>> 0; return s; };
const tags = [...out.keys()].sort(), search = 16 * 2 ** Math.floor(Math.log2(tags.length));
const dir = Buffer.alloc(12 + 16 * tags.length), parts = [];
dir.writeUInt32BE(0x00010000, 0); dir.writeUInt16BE(tags.length, 4); dir.writeUInt16BE(search, 6); dir.writeUInt16BE(Math.log2(search / 16), 8); dir.writeUInt16BE(16 * tags.length - search, 10);
let offset = dir.length, headAt = 0;
tags.forEach((tag, k) => {
  const data = out.get(tag), padded = Buffer.alloc((data.length + 3) & ~3);
  data.copy(padded);
  dir.write(tag, 12 + 16 * k, 'latin1'); dir.writeUInt32BE(sum(padded), 16 + 16 * k); dir.writeUInt32BE(offset, 20 + 16 * k); dir.writeUInt32BE(data.length, 24 + 16 * k);
  if (tag === 'head') headAt = offset;
  parts.push(padded);
  offset += padded.length;
});
const file = Buffer.concat([dir, ...parts]);
file.writeUInt32BE((0xb1b0afba - sum(file)) >>> 0, headAt + 8);
writeFileSync(to, file);
console.log(`fontSubset: ${to}, ${file.length} bytes, ${glyphOf.size} characters, ${kept.size} glyphs`);
