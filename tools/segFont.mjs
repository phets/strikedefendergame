/**
 * The HUD's seven-segment face (a video game's "console" style, src/ui/fonts/kit-segments.ttf): the numerals of a
 * monospaced TrueType font redrawn as seven-segment figures, slanted as on a period display, in the font's own cell
 * (its advance and hinting kept, so the figures stay tabular): 0 to 9, the minus (both signs), the plus, the colon, the
 * point, the multiplication sign and the letter x as a small cross; the dollar sign takes no room (a display shows the
 * figure alone). The outlines are drawn here; the tables are the base font's, so its notice and licence go with it.
 *
 *   node tools/segFont.mjs <base.ttf> <out.ttf> <family> <copyright>
 *
 * @module
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , from, to, family, copyright] = process.argv;
if (!copyright) throw new Error('segFont: node tools/segFont.mjs <base.ttf> <out.ttf> <family> <copyright>');
const font = readFileSync(from);
/** The font's tables by tag. */
const tables = new Map();
for (let k = 0; k < font.readUInt16BE(4); k++) {
  const at = 12 + 16 * k, offset = font.readUInt32BE(at + 8);
  tables.set(font.toString('latin1', at, at + 4), Buffer.from(font.subarray(offset, offset + font.readUInt32BE(at + 12))));
}
const head = tables.get('head'), maxp = tables.get('maxp'), hmtx = tables.get('hmtx'), loca = tables.get('loca'), glyf = tables.get('glyf'), cmap = tables.get('cmap');
const count = maxp.readUInt16BE(4), isLong = head.readInt16BE(50) === 1, wide = tables.get('hhea').readUInt16BE(34);
const placeOf = g => (isLong ? loca.readUInt32BE(4 * g) : 2 * loca.readUInt16BE(2 * g));

/** The glyph of character `code` (the font's Unicode map, format 4 with plain deltas, as tools/fontSubset.mjs writes it). */
function glyphOf(code) {
  const sub = cmap.readUInt32BE(8), n = cmap.readUInt16BE(sub + 6) / 2, ends = sub + 14, starts = ends + 2 * n + 2, deltas = starts + 2 * n;
  for (let k = 0; k < n; k++) if (code <= cmap.readUInt16BE(ends + 2 * k) && code >= cmap.readUInt16BE(starts + 2 * k)) return (code + cmap.readUInt16BE(deltas + 2 * k)) & 0xffff;
  return 0;
}

// The cell: the figure's box in font units, its segments' thickness, the gap between segments, the slant.
const advance = hmtx.readUInt16BE(4 * Math.min(glyphOf(0x38), wide - 1)), em = head.readUInt16BE(18);
const X0 = Math.round(advance * 0.1), X1 = Math.round(advance * 0.86), Y0 = 0, Y2 = Math.round(em * 0.7), YM = (Y0 + Y2) / 2, T = Math.round(em * 0.094), GAP = Math.round(em * 0.014), SLANT = 0.1;

/** A horizontal segment centred on height `c`, a vertical one centred on `x` from `a` up to `b`: six points, the ends pointed. */
const across = c => [[X0 + T / 2 + GAP, c], [X0 + T + GAP, c + T / 2], [X1 - T - GAP, c + T / 2], [X1 - T / 2 - GAP, c], [X1 - T - GAP, c - T / 2], [X0 + T + GAP, c - T / 2]];
const up = (x, a, b) => [[x, a + GAP], [x + T / 2, a + T / 2 + GAP], [x + T / 2, b - T / 2 - GAP], [x, b - GAP], [x - T / 2, b - T / 2 - GAP], [x - T / 2, a + T / 2 + GAP]];
const box = (x, y, s) => [[x - s, y - s], [x - s, y + s], [x + s, y + s], [x + s, y - s]];
/** The seven segments, by their letter. */
const SEG = {
  a: across(Y2 - T / 2), g: across(YM), d: across(Y0 + T / 2),
  f: up(X0 + T / 2, YM, Y2 - T / 2), b: up(X1 - T / 2, YM, Y2 - T / 2), e: up(X0 + T / 2, Y0 + T / 2, YM), c: up(X1 - T / 2, Y0 + T / 2, YM),
};
const CX = (X0 + X1) / 2, bar = (a, b, w) => [[a[0] - w, a[1]], [b[0] - w, b[1]], [b[0] + w, b[1]], [a[0] + w, a[1]]];
/** Each character's contours. */
const FIGURES = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgecd', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', '−': 'g',
};
const drawn = new Map(Object.entries(FIGURES).map(([ch, segs]) => [ch, [...segs].map(s => SEG[s])]));
drawn.set('+', [SEG.g, up(CX, YM - Y2 * 0.3, YM + Y2 * 0.3)]);
drawn.set(':', [box(CX, YM + Y2 * 0.2, T * 0.55), box(CX, YM - Y2 * 0.2, T * 0.55)]);
drawn.set('.', [box(CX, Y0 + T * 0.55, T * 0.55)]);
const cross = [bar([X0 + T, Y0 + T * 0.4], [X1 - T, YM + T * 0.4], T * 0.42), bar([X1 - T, Y0 + T * 0.4], [X0 + T, YM + T * 0.4], T * 0.42)];
drawn.set('x', cross).set('×', cross).set('$', []);

/** A simple glyph's data from its contours (every point on the curve), slanted. */
function glyphData(contours) {
  if (!contours.length) return Buffer.alloc(0);
  const pts = contours.flat().map(([x, y]) => [Math.round(x + y * SLANT), Math.round(y)]), ends = [];
  let n = 0;
  for (const c of contours) { n += c.length; ends.push(n - 1); }
  const out = Buffer.alloc(10 + 2 * ends.length + 2 + pts.length + 4 * pts.length);
  out.writeInt16BE(contours.length, 0);
  out.writeInt16BE(Math.min(...pts.map(p => p[0])), 2); out.writeInt16BE(Math.min(...pts.map(p => p[1])), 4);
  out.writeInt16BE(Math.max(...pts.map(p => p[0])), 6); out.writeInt16BE(Math.max(...pts.map(p => p[1])), 8);
  ends.forEach((e, k) => out.writeUInt16BE(e, 10 + 2 * k));
  let at = 10 + 2 * ends.length + 2;
  for (let k = 0; k < pts.length; k++) out.writeUInt8(1, at++);
  for (const axis of [0, 1]) pts.forEach((p, k) => { out.writeInt16BE(p[axis] - (k ? pts[k - 1][axis] : 0), at); at += 2; });
  return out;
}

const redrawn = new Map([...drawn].map(([ch, contours]) => [glyphOf(ch.codePointAt(0)), glyphData(contours)]).filter(([g]) => g > 0));
// The metrics, one whole entry a glyph (the base font shares its last advance among its later glyphs): every redrawn
// figure takes the cell's whole advance, so the figures stand on one fixed pitch (a 1 at the right of its cell, as on
// a display), and is set by its own left edge; the dollar sign takes no room.
const metrics = Buffer.alloc(4 * count), dollar = glyphOf(0x24);
for (let g = 0; g < count; g++) {
  const data = redrawn.get(g);
  metrics.writeUInt16BE(g === dollar ? 0 : data ? advance : hmtx.readUInt16BE(4 * Math.min(g, wide - 1)), 4 * g);
  metrics.writeInt16BE(data ? (data.length ? data.readInt16BE(2) : 0) : g < wide ? hmtx.readInt16BE(4 * g + 2) : hmtx.readInt16BE(4 * wide + 2 * (g - wide)), 4 * g + 2);
}
tables.set('hmtx', metrics);
tables.get('hhea').writeUInt16BE(count, 34);
const outlines = [], places = Buffer.alloc(4 * (count + 1));
let size = 0;
for (let g = 0; g < count; g++) {
  places.writeUInt32BE(size, 4 * g);
  const data = redrawn.get(g) ?? glyf.subarray(placeOf(g), placeOf(g + 1)), padded = Buffer.alloc((data.length + 3) & ~3);
  data.copy(padded);
  outlines.push(padded);
  size += padded.length;
}
places.writeUInt32BE(size, 4 * count);
head.writeInt16BE(1, 50);
head.writeUInt32BE(0, 8);
maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(6), 48), 6);
maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(8), 8), 8);

/** The name table: the copyright, the family and style, the licence. */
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
tables.set('loca', places).set('glyf', Buffer.concat(outlines));
tables.set('name', namesOf([[0, copyright], [1, family], [2, 'Regular'], [4, family], [6, family.replace(/\s/g, '')], [13, 'This Font Software is licensed under the SIL Open Font License, Version 1.1.'], [14, 'https://openfontlicense.org']]));

// The file: the directory, then each table on a four-byte boundary, each with its checksum, and the whole file's in head.
const sum = b => { let s = 0; for (let k = 0; k + 3 < b.length; k += 4) s = (s + b.readUInt32BE(k)) >>> 0; return s; };
const tags = [...tables.keys()].sort(), search = 16 * 2 ** Math.floor(Math.log2(tags.length));
const dir = Buffer.alloc(12 + 16 * tags.length), parts = [];
dir.writeUInt32BE(0x00010000, 0); dir.writeUInt16BE(tags.length, 4); dir.writeUInt16BE(search, 6); dir.writeUInt16BE(Math.log2(search / 16), 8); dir.writeUInt16BE(16 * tags.length - search, 10);
let offset = dir.length, headAt = 0;
tags.forEach((tag, k) => {
  const data = tables.get(tag), padded = Buffer.alloc((data.length + 3) & ~3);
  data.copy(padded);
  dir.write(tag, 12 + 16 * k, 'latin1'); dir.writeUInt32BE(sum(padded), 16 + 16 * k); dir.writeUInt32BE(offset, 20 + 16 * k); dir.writeUInt32BE(data.length, 24 + 16 * k);
  if (tag === 'head') headAt = offset;
  parts.push(padded);
  offset += padded.length;
});
const file = Buffer.concat([dir, ...parts]);
file.writeUInt32BE((0xb1b0afba - sum(file)) >>> 0, headAt + 8);
writeFileSync(to, file);
console.log(`segFont: ${to}, ${file.length} bytes, ${redrawn.size} figures redrawn in a ${advance} / ${em} cell`);
