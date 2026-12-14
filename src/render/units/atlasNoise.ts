/**
 * The noise the video game's effect atlases are drawn with at load (explosions/dirtAtlas.ts, smokeAtlas.ts): a seeded
 * random, smooth value noise and its octaves, and a smoothstep. Deterministic: the same numbers every load.
 *
 * @module
 */

/** A small seeded random (mulberry32): the same numbers for the same seed. */
export function randomOf(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A lattice value at (i, j) for seed `k`, 0 to 1. */
const lattice = (i: number, j: number, k: number) => { const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return h - Math.floor(h); };
/** Smooth value noise at (x, y), 0 to 1. */
function valueNoise(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lattice(i, j, k), b = lattice(i + 1, j, k), c = lattice(i, j + 1, k), d = lattice(i + 1, j + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Four octaves of value noise at (x, y), 0 to 1. */
export function fbm(x: number, y: number, k: number): number {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++, amp *= 0.5, f *= 2.03) sum += amp * valueNoise(x * f, y * f, k + o * 13);
  return sum / 0.9375;
}

/** Hermite smoothstep. */
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
