/**
 * The puff atlas of the video game's smoke layer (smoke.ts): SMOKE_SHAPES.n soft, irregular puffs of smoke and dust,
 * drawn once at load by code (no file), for the puffs that would otherwise be the same soft round stamped over and
 * over (the anti-aircraft's spurts along its reach's edge and its flak, aaReach.ts, now aaFire.ts; the owner, 2026-12-14, after the
 * dirt's PR: "Yes, vary them"). Four kinds, two of each: a cauliflower of lobes, a wisp drawn out along the card's x,
 * a double puff, and a ragged spread. Deterministic: the same texels every load.
 *
 * Channels: R its grain (where it thins first as it fades), A its coverage, soft and wide at the edge, nothing within
 * a cell's rim (so the mipmaps do not bleed one cell into the next).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { fbm, randomOf, smooth } from './atlasNoise';

/** The atlas: its cells a row and rows, how many shapes, each cell's side, px. */
export const SMOKE_SHAPES = { cols: 4, rows: 2, n: 8, cell: 64 } as const;

/** A lobe of a shape: its centre (the cell's −1 … 1, y up), its radius, its weight. */
interface Lobe { x: number; y: number; r: number; w: number }

/** The lobes of shape `v`: its kind (v mod 4) laid out by its own random numbers. */
function lobesOf(v: number): Lobe[] {
  const rnd = randomOf(4099 + v * 6151), kind = v % 4, lobes: Lobe[] = [];
  const add = (x: number, y: number, r: number, w = 1) => lobes.push({ x, y, r, w });
  if (kind === 0) {
    // A cauliflower: a body and lobes bulging round it.
    add(0, 0, 0.28);
    for (let k = 0; k < 6; k++) { const a = (k / 6 + rnd() * 0.12) * Math.PI * 2, d = 0.25 + 0.15 * rnd(); add(Math.cos(a) * d, Math.sin(a) * d, 0.14 + 0.1 * rnd()); }
  } else if (kind === 1) {
    // A wisp drawn out along +x, thinning toward its tail.
    for (let k = 0; k < 6; k++) { const s = k / 5; add(-0.36 + 0.72 * s, (rnd() - 0.5) * 0.2, 0.26 - 0.11 * s, 1 - 0.35 * s); }
  } else if (kind === 2) {
    // A double puff: two bodies, one smaller, overlapping.
    const a = rnd() * Math.PI * 2;
    add(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.3);
    add(-Math.cos(a) * 0.25, -Math.sin(a) * 0.25, 0.2 + 0.06 * rnd());
  } else {
    // A ragged spread: a few small lobes scattered round a thin middle.
    add(0, 0, 0.2, 0.7);
    for (let k = 0; k < 5; k++) { const a = rnd() * Math.PI * 2, d = 0.2 + 0.3 * rnd(); add(Math.cos(a) * d, Math.sin(a) * d, 0.12 + 0.1 * rnd()); }
  }
  return lobes;
}

/** The field of `lobes` at (x, y): their weights summed, each a Gaussian of its radius. */
const fieldAt = (lobes: readonly Lobe[], x: number, y: number) => lobes.reduce((s, b) => s + b.w * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (b.r * b.r)), 0);

/** Shape `v`'s texel (i, j) of its cell (row 0 at the top) into `out` at `o`. */
function texelOf(v: number, lobes: readonly Lobe[], i: number, j: number, out: Uint8Array, o: number): void {
  const C = SMOKE_SHAPES.cell, x = ((i + 0.5) / C) * 2 - 1, y = 1 - ((j + 0.5) / C) * 2;
  // (The domain warped by noise: billowed, uneven edges, never a disc's.)
  const wx = x + (fbm(x * 2.2, y * 2.2, v * 5 + 1) - 0.5) * 0.35, wy = y + (fbm(x * 2.2 + 9, y * 2.2, v * 5 + 2) - 0.5) * 0.35;
  const f = fieldAt(lobes, wx / 1.35, wy / 1.35), n = fbm(x * 4, y * 4, v * 5 + 3), rim = 1 - smooth(0.78, 0.96, Math.hypot(x, y));
  const cover = smooth(0.08, 0.7, f + (n - 0.5) * 0.45) * rim * (0.85 + 0.15 * fbm(x * 7, y * 7, v * 5 + 4));
  out[o] = Math.round(Math.min(1, 0.5 * Math.min(1, f) + 0.5 * n) * 255);
  out[o + 3] = Math.round(cover * 255);
}

/** The atlas's texels (RGBA, SMOKE_SHAPES.cols × rows cells of SMOKE_SHAPES.cell px, row 0 at the top). */
export function smokeAtlasPixels(): Uint8Array {
  const C = SMOKE_SHAPES.cell, W = C * SMOKE_SHAPES.cols, out = new Uint8Array(W * C * SMOKE_SHAPES.rows * 4);
  for (let v = 0; v < SMOKE_SHAPES.n; v++) {
    const lobes = lobesOf(v), x0 = (v % SMOKE_SHAPES.cols) * C, y0 = Math.floor(v / SMOKE_SHAPES.cols) * C;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) texelOf(v, lobes, i, j, out, ((y0 + j) * W + x0 + i) * 4);
  }
  return out;
}

/** The atlas as a texture, mipmapped (drawn at load: a millisecond or two). */
export function smokeAtlas(): THREE.DataTexture {
  const t = new THREE.DataTexture(smokeAtlasPixels(), SMOKE_SHAPES.cell * SMOKE_SHAPES.cols, SMOKE_SHAPES.cell * SMOKE_SHAPES.rows, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
