/**
 * @module
 * The picture's seeded hashes: the same number for the same inputs, every run (no draw from a stream, so nothing
 * else moves). Each is the classic `fract(sin(dot) × 43758.5453)`; the constants are the ones the picture was tuned
 * with, kept bit-exact (tests/render/hash.test.ts pins them).
 */

/** A seeded number in 0 … 1 from two numbers (a source and a puff, a piece and a seed, ...). */
export function sineHash(a: number, b: number): number {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** A seeded number in 0 … 1 from three numbers (a place and a salt). */
export function sineHash3(a: number, b: number, c: number): number {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** A seeded number in 0 … 1 at a lattice cell (`i`, `j`), `salt` picking one of several lattices (0 by default). */
export function gridHash(i: number, j: number, salt = 0): number {
  const v = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
