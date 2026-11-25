// Lifted from phets/merge src/sim/rng.ts @ c0918793, 2026-11-25; as it is.
/**
 * Seeded, deterministic random numbers (mulberry32). The simulation never uses Math.random.
 *
 * @module
 */

/** Seeded deterministic PRNG (mulberry32). Never use Math.random in the simulation. */
export interface Rng {
  /** The next number, 0 to 1 (1 never). */
  next(): number;
  /** The generator's state, which the next number comes from. */
  state: number;
}

/** A generator seeded with `seed` (0 is taken as 1): the same seed always gives the same numbers. */
export function createRng(seed: number): Rng {
  const r: Rng = {
    state: seed >>> 0 || 1,
    next() {
      r.state = (r.state + 0x6d2b79f5) | 0;
      let t = r.state;
      t = Math.imul(t ^ (t >>> 15), 1 | t);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
  return r;
}

/** A string's hash (32-bit FNV-1a), to seed by a name: an entity's id, so two ids of the same length differ. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  return h >>> 0;
}

/** Derive a stable seed from a few integers (mission seed, turn number, salt). */
export function mixSeed(...parts: number[]): number {
  let h = 2166136261;
  for (const p of parts) {
    h ^= p | 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
