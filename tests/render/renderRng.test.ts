/**
 * The picture's seeded generators (a video game): houseShapes.ts, wallFoot.ts, areaForest.ts and propPlan.ts draw from
 * the rules' createRng (src/rules/rng.ts) instead of four copies of mulberry32. The numbers below were worked out with
 * those copies before the change, and the copy itself is kept here to check createRng against it over the seeds the
 * picture uses, so no house, wall foot, tree or prop moves.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/rules/rng';

/** The render's old copy of mulberry32, as it was in the four files. */
function oldSeeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe('the picture\'s seeded generators', () => {
  it('createRng gives the old copies\' first numbers', () => {
    const forest = createRng(1985), house = createRng(1985 * 7919), foot = createRng(1985 * 31 + 7);
    expect([forest.next(), forest.next(), forest.next()]).toEqual([0.8213885903824121, 0.7247026411350816, 0.927214273950085]);
    expect([house.next(), house.next(), house.next()]).toEqual([0.9607132079545408, 0.3841988646890968, 0.5331512631382793]);
    expect([foot.next(), foot.next(), foot.next()]).toEqual([0.4999829998705536, 0.4949111472815275, 0.5658226094674319]);
  });

  it('createRng is the old copy, bit for bit, for every seed the picture uses', () => {
    // The houses (1985 and 1986 times 7919, plus the house's number), the wall feet (1985 × 31 plus the wall's), the
    // area forest and the props (1985): never 0, the one seed the two differ on (createRng takes 0 as 1).
    const seeds = [1985, 1986];
    for (let n = 0; n < 3000; n += 7) seeds.push(1985 * 7919 + n, 1986 * 7919 + n, 1985 * 31 + n);
    for (const seed of seeds) {
      const was = oldSeeded(seed), now = createRng(seed);
      for (let k = 0; k < 64; k++) expect(now.next()).toBe(was());
    }
  });
});
