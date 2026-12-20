/**
 * The dirt atlas's texels (in the strike video game; dirtAtlas.ts makes the texture and the shader's read of it): DIRT.n
 * clumpy shapes of earth thrown up, drawn by code from seeded numbers, the same texels every load. Pure, with no three, so a
 * load worker can draw them (src/render/core/jobs.ts dirtAtlasJob) while the page loads the blasts' sheets.
 *
 * @module
 */

import { fbm, randomOf, smooth } from '../atlasNoise';

/** The atlas: its cells a row and rows, how many shapes, each cell's side, px. */
export const DIRT = { cols: 4, rows: 2, n: 8, cell: 128 } as const;

/** A blob of a shape: its centre (the cell's −1 … 1, y up), its radius, its weight. */
interface Blob { x: number; y: number; r: number; w: number }

/** The blobs of shape `v`: its kind (v mod 4) laid out by its own random numbers. */
function blobsOf(v: number): Blob[] {
  const rnd = randomOf(1013 + v * 7919), kind = v % 4, blobs: Blob[] = [];
  const add = (x: number, y: number, r: number, w = 1) => blobs.push({ x, y, r, w });
  if (kind === 0) {
    // A lumpy cloud: a few lobes round its middle, one side heavier.
    add(0, 0, 0.26);
    for (let k = 0; k < 8; k++) { const a = rnd() * Math.PI * 2, d = 0.22 + 0.32 * rnd(); add(Math.cos(a) * d, Math.sin(a) * d * 0.8, 0.12 + 0.14 * rnd()); }
  } else if (kind === 1) {
    // A spray thrown along +x: its foot at −x, fingers fanning out and thinning toward +x.
    add(-0.45, (rnd() - 0.5) * 0.15, 0.3, 1.1);
    for (let k = 0; k < 9; k++) { const s = k / 8, spread = (rnd() - 0.5) * (0.15 + 0.6 * s); add(-0.35 + 1.1 * s, spread, 0.22 - 0.13 * s, 1 - 0.3 * s); }
  } else if (kind === 2) {
    // A heap with clods broken off it.
    add((rnd() - 0.5) * 0.15, (rnd() - 0.5) * 0.15, 0.36, 1.1);
    add((rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4, 0.25);
    for (let k = 0; k < 8; k++) { const a = rnd() * Math.PI * 2, d = 0.5 + 0.3 * rnd(); add(Math.cos(a) * d, Math.sin(a) * d, 0.05 + 0.06 * rnd(), 1.4); }
  } else {
    // A torn sheet: two or three wide blobs, the noise tearing them (its threshold set higher in coverageAt).
    for (let k = 0; k < 4; k++) add((rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.6, 0.2 + 0.14 * rnd());
  }
  return blobs;
}

/** The field of `blobs` at (x, y): their weights summed, each a Gaussian of its radius. */
const fieldAt = (blobs: readonly Blob[], x: number, y: number) => blobs.reduce((s, b) => s + b.w * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (b.r * b.r)), 0);

/** Shape `v`'s coverage and thickness over its cell (DIRT.cell² each, row 0 at the top). */
function shapeOf(v: number): { cover: Float32Array; thick: Float32Array; grain: Float32Array } {
  const C = DIRT.cell, blobs = blobsOf(v), torn = v % 4 === 3, cover = new Float32Array(C * C), thick = new Float32Array(C * C), grain = new Float32Array(C * C);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const x = ((i + 0.5) / C) * 2 - 1, y = 1 - ((j + 0.5) / C) * 2, k = j * C + i;
    // (The domain warped by noise: ragged, clumpy edges, never a disc's.)
    const wx = x + (fbm(x * 2.5, y * 2.5, v * 3 + 1) - 0.5) * 0.3, wy = y + (fbm(x * 2.5 + 7, y * 2.5, v * 3 + 2) - 0.5) * 0.3;
    const f = fieldAt(blobs, wx / 1.2, wy / 1.2), n = fbm(x * 5, y * 5, v * 3 + 3), rim = 1 - smooth(0.8, 0.96, Math.hypot(x, y));
    // (A wide, soft edge and a cloudy inside: dust, its denser clumps showing, never a flat cut-out.)
    const c = smooth(torn ? 0.3 : 0.18, torn ? 0.85 : 0.8, f + (n - 0.5) * (torn ? 0.9 : 0.5)) * rim;
    cover[k] = c * (0.72 + 0.28 * fbm(x * 6 + 3, y * 6, v * 3 + 5));
    grain[k] = Math.min(1, 0.55 * Math.min(1, f) + 0.45 * fbm(x * 9, y * 9, v * 3 + 4));
    thick[k] = c * (0.55 + 0.45 * n);
  }
  return { cover, thick, grain };
}

/** The atlas's texels (RGBA, DIRT.cols × DIRT.rows cells of DIRT.cell px, row 0 at the top). */
export function dirtAtlasPixels(): Uint8Array {
  const C = DIRT.cell, W = C * DIRT.cols, out = new Uint8Array(W * C * DIRT.rows * 4);
  for (let v = 0; v < DIRT.n; v++) {
    const { cover, thick, grain } = shapeOf(v), x0 = (v % DIRT.cols) * C, y0 = Math.floor(v / DIRT.cols) * C;
    const at = (i: number, j: number) => thick[Math.min(C - 1, Math.max(0, j)) * C + Math.min(C - 1, Math.max(0, i))]!;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      // (The slope from the thickness, y up: row j + 1 is lower.)
      let nx = (at(i - 1, j) - at(i + 1, j)) * 9, ny = (at(i, j + 1) - at(i, j - 1)) * 9;
      const len = Math.hypot(nx, ny);
      if (len > 1) { nx /= len; ny /= len; }
      const o = ((y0 + j) * W + x0 + i) * 4, k = j * C + i;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255); out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(grain[k]! * 255); out[o + 3] = Math.round(cover[k]! * 255);
    }
  }
  return out;
}
