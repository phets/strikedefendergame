/**
 * The marks' faces (a video game): the kit's fonts turned into one signed-distance atlas at start-up, so text and
 * signs drawn by the renderer (markLayer.ts's `screen.text`, printOn.ts's boards) stay crisp from about 10 to 45 px
 * with one sample. Nothing is downloaded: each character is drawn by the page's canvas from the bundled faces
 * (src/ui/fonts), and a distance transform (Felzenszwalb and Huttenlocher's) turns its coverage into distances.
 *
 * - A cell is CELL px square, the character drawn at FONT_PX with its baseline at BASE and its pen at PAD.
 * - A texel holds 0.5 minus the distance to the character's edge over 2 × RADIUS (0.5 on the edge, more inside).
 * - `layoutText` places a string's cells at a size and alignment; the marks and the boards draw them.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import digitsFont from '../../ui/fonts/kit-digits.ttf?url';
import typedFont from '../../ui/fonts/special-elite.woff?url';
import stencilFont from '../../ui/fonts/kit-stencil.ttf?url';

/** The atlas's size, px, a cell's, the size a character is drawn at, its pen's left and baseline in its cell, and the
 * reach of the distances, px. */
export const ATLAS_W = 1024, CELL = 48, PAD = 8, BASE = 36, RADIUS = 8;
const ATLAS_H = 512, FONT_PX = 32;
/** The height of a capital, of the size (the text's middle is held half of it over the baseline). */
export const CAP = 0.7;

/** The faces: bold numerals (counts, the clock's "m:ss"), stencil capitals (tags), and the typed face (everything
 * else: Special Elite, the wall sheets' typed hand, src/ui/board/boardLayout.ts HANDS; the owner, 2026-12-13: every
 * projected text in the sheets' two faces). */
export const FACES = {
  digits: { family: 'Marks Digits', url: digitsFont, chars: '0123456789:.%+-x$' },
  stencil: { family: 'Marks Stencil', url: stencilFont, chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ -!' },
  typed: { family: 'Marks Typed', url: typedFont, chars: Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)).join('') },
} as const;
/** A face's name. */
type Face = keyof typeof FACES;

/** A character's cell in the atlas (uv, v down) and its advance, of the size. */
interface GlyphCell { u0: number; v0: number; u1: number; v1: number; advance: number }
/** A character placed: its box, px from the text's point (y down), its cell, and how much bolder it is drawn, px (a
 * character from another face, matched to its host's weight). */
interface PlacedGlyph { x0: number; y0: number; x1: number; y1: number; cell: GlyphCell; bold: number }

/** A face's measures, px at FONT_PX: its capitals' (or numerals') height and its strokes' width (from its reference
 * character: H, or 0 for the numerals). */
interface FaceMeasure { cap: number; stroke: number }
/** Each face's reference character. */
const REFERENCE: Readonly<Record<string, string>> = { digits: '0', stencil: 'H', typed: 'H' };
/** How a text is set: its face, its size (px: a capital's height is CAP of it), and which end is at its point. */
export interface TextSet { face: Face; px: number; align?: 'left' | 'centre' | 'right' }

/** A character drawn: its coverage, CELL × CELL (0 to 1, rows from the top), and its advance, px at FONT_PX. */
export type Raster = (face: Face, char: string) => { alpha: Float32Array; advance: number };

/** The atlas: its texture (red, 8 bits), its characters' cells by face and character and its pictures' by `pic:` and
 * name, and how many cells are taken. */
export interface Atlas { texture: THREE.DataTexture; cells: Map<string, GlyphCell>; ready: boolean; used: number; measures: Partial<Record<Face, FaceMeasure>> }

/** A picture's room in its cell, px: it is drawn to fit this square, centred (the rest is the distances' reach). */
export const PICTURE_PX = CELL - 2 * RADIUS;

/** An empty atlas (its texture allocated at full size, so a material reading it never needs building again). */
export function emptyAtlas(): Atlas {
  const texture = new THREE.DataTexture(new Uint8Array(ATLAS_W * ATLAS_H), ATLAS_W, ATLAS_H, THREE.RedFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, cells: new Map(), ready: false, used: 0, measures: {} };
}

let shared: Atlas | undefined;
/** The one atlas the game's marks and boards share. */
export const sharedAtlas = (): Atlas => (shared ??= emptyAtlas());

/** `atlas` filled with every face's characters drawn by `raster`, cell by cell, rows from the top. */
export function fillAtlas(atlas: Atlas, raster: Raster): void {
  for (const face of Object.keys(FACES) as Face[]) for (const char of FACES[face].chars) {
    const { alpha, advance } = raster(face, char);
    addCell(atlas, face + char, alpha, advance / FONT_PX);
    if (char === REFERENCE[face]) atlas.measures[face] = measureOf(alpha);
  }
  atlas.ready = true;
}

/** A cell's coverage (CELL × CELL, rows from the top) added to `atlas` as `key`'s distances; false when it is full. */
function addCell(atlas: Atlas, key: string, alpha: Float32Array, advance = 1): boolean {
  const data = atlas.texture.image.data as Uint8Array, cols = Math.floor(ATLAS_W / CELL), column = atlas.used % cols, row = Math.floor(atlas.used / cols);
  if ((row + 1) * CELL > ATLAS_H) return false;
  const sdf = sdfOf(alpha, CELL, CELL, RADIUS);
  for (let y = 0; y < CELL; y++) data.set(sdf.subarray(y * CELL, (y + 1) * CELL), (row * CELL + y) * ATLAS_W + column * CELL);
  atlas.cells.set(key, { u0: (column * CELL) / ATLAS_W, v0: (row * CELL) / ATLAS_H, u1: ((column + 1) * CELL) / ATLAS_W, v1: ((row + 1) * CELL) / ATLAS_H, advance });
  atlas.used++;
  atlas.texture.needsUpdate = true;
  return true;
}

/** Pictures (`name` to an image's URL: the enemy's side-on portraits, for the ghosts) added to `atlas` as `pic:<name>`,
 * each its alpha fitted into PICTURE_PX square; one that fails to load is left out. */
export async function loadPictures(atlas: Atlas, urls: Readonly<Record<string, string>>): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  for (const [name, url] of Object.entries(urls)) {
    if (atlas.cells.has(`pic:${name}`)) continue;
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = PICTURE_PX / Math.max(img.width, img.height), w = img.width * k, h = img.height * k;
      g.clearRect(0, 0, CELL, CELL);
      g.drawImage(img, (CELL - w) / 2, (CELL - h) / 2, w, h);
      const rgba = g.getImageData(0, 0, CELL, CELL).data, alpha = new Float32Array(CELL * CELL);
      for (let j = 0; j < alpha.length; j++) alpha[j] = rgba[j * 4 + 3]! / 255;
      addCell(atlas, `pic:${name}`, alpha, h / PICTURE_PX);
    } catch { /* That ghost is drawn as a plain mark. */ }
  }
}

/** `atlas` filled from the bundled faces, drawn by the page's canvas (once; a face that fails draws in the system's). */
export async function loadFaces(atlas: Atlas = sharedAtlas()): Promise<void> {
  if (atlas.ready) return;
  await Promise.all(Object.values(FACES).map(async f => { try { document.fonts.add(await new FontFace(f.family, `url(${f.url})`).load()); } catch { /* The system's face draws it. */ } }));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  fillAtlas(atlas, (face, char) => {
    g.clearRect(0, 0, CELL, CELL);
    g.font = `${FONT_PX}px "${FACES[face].family}", monospace`;
    g.fillStyle = '#fff';
    g.fillText(char, PAD, BASE);
    const rgba = g.getImageData(0, 0, CELL, CELL).data, alpha = new Float32Array(CELL * CELL);
    for (let k = 0; k < alpha.length; k++) alpha[k] = rgba[k * 4 + 3]! / 255;
    return { alpha, advance: g.measureText(char).width };
  });
}

/** A reference character's measures from its coverage: the rows it inks, and twice its deepest inside distance. */
function measureOf(alpha: Float32Array): FaceMeasure {
  let top = CELL, bottom = -1;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (alpha[y * CELL + x]! > 0.5) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const sdf = sdfOf(alpha, CELL, CELL, RADIUS);
  return { cap: Math.max(1, bottom - top + 1), stroke: 2 * ((Math.max(...sdf) / 255 - 0.5) * 2 * RADIUS) };
}

/** `text`'s characters placed by `set`, px from its point (the middle of a capital's height at the point, y down); a
 * character its face lacks is taken from the numerals, then the typed face (the stencil has no digits: "HOG 2"), drawn at the
 * host's capital height and stroke weight (scaled, and made bolder by the difference), so a mixed tag reads as one word;
 * one none has is left out (its space kept). */
export function layoutText(atlas: Atlas, text: string, set: TextSet): PlacedGlyph[] {
  const k = set.px / FONT_PX, placed: PlacedGlyph[] = [], host = atlas.measures[set.face];
  let pen = 0;
  for (const char of text) {
    const from = ([set.face, 'digits', 'typed'] as Face[]).find(f => atlas.cells.has(f + char)), cell = from ? atlas.cells.get(from + char) : undefined;
    const own = from ? atlas.measures[from] : undefined, s = from !== set.face && host && own ? host.cap / own.cap : 1;
    const bold = from !== set.face && host && own ? Math.max(0, (host.stroke - own.stroke * s) / 2) * k : 0;
    if (cell && char !== ' ') placed.push({ x0: pen - PAD * k * s, y0: -BASE * k * s, x1: pen + (CELL - PAD) * k * s, y1: (CELL - BASE) * k * s, cell, bold });
    pen += (cell?.advance ?? 0.6) * set.px * s;
  }
  const dx = set.align === 'right' ? -pen : set.align === 'centre' ? -pen / 2 : 0, dy = (CAP * set.px) / 2;
  for (const g of placed) { g.x0 += dx; g.x1 += dx; g.y0 += dy; g.y1 += dy; }
  return placed;
}

/** How wide `text` is set by `set`, px (its advances; a character no face has is 0.6 of the size, as layoutText). */
export function textWidth(atlas: Atlas, text: string, set: TextSet): number {
  let w = 0;
  for (const char of text) { const from = ([set.face, 'digits', 'typed'] as Face[]).find(f => atlas.cells.has(f + char)); w += (from ? atlas.cells.get(from + char)!.advance : 0.6) * set.px; }
  return w;
}

/** Signed distances (8 bits: 0.5 on the edge, 0.5 + d / 2r inside, clamped) of a `w` × `h` coverage, `r` px reach. */
export function sdfOf(alpha: Float32Array, w: number, h: number, r: number): Uint8Array {
  const n = w * h, outside = new Float64Array(n), inside = new Float64Array(n), out = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const a = alpha[k]!;
    outside[k] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, 0.5 - a) ** 2;
    inside[k] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  edt2(outside, w, h);
  edt2(inside, w, h);
  for (let k = 0; k < n; k++) out[k] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - (Math.sqrt(outside[k]!) - Math.sqrt(inside[k]!)) / (2 * r))));
  return out;
}

/** Far, squared (an "infinite" distance that stays finite in the transform's sums). */
const FAR = 1e20;

/** A grid of squared distances (0 on the shape) turned into each texel's squared distance to the nearest 0: columns,
 * then rows. */
function edt2(grid: Float64Array, w: number, h: number): void {
  const size = Math.max(w, h), f = new Float64Array(size), d = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]!;
    edt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]!;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x]!;
    edt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x]!;
  }
}

/** One line's squared distances `f` (n long) into `d`: the lower envelope of parabolas (`v` their feet, `z` their
 * bounds). */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  const meet = (q: number, p: number) => (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = meet(q, v[k]!);
    while (s <= z[k]!) { k--; s = meet(q, v[k]!); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1]! < q) k++; d[q] = (q - v[k]!) ** 2 + f[v[k]!]!; }
}
