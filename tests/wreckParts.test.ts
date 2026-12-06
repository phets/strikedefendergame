/**
 * The video game's tests: the near miss's wreck parts (src/render/units/wreckParts.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { nearHeat, NEAR } from '../src/render/units/debris';
import { PARTS, partOf, partScale } from '../src/render/units/wreckParts';

describe('the near miss wreck parts', () => {
  it('picks each part as often as the others', () => {
    const seen = new Map<string, number>();
    for (let k = 0; k < 300; k++) { const p = partOf(k / 300); seen.set(p, (seen.get(p) ?? 0) + 1); }
    expect([...seen.keys()].sort()).toEqual([...PARTS].sort());
    for (const n of seen.values()) expect(n).toBe(100);
    expect(partOf(1)).toBe(PARTS[PARTS.length - 1]);
  });
  it('scales a part evenly so its longest side is the chunk size', () => {
    expect(partScale([1.6, 0.41, 1.1], 3.2)).toBeCloseTo(2);
    expect(partScale([0.61, 0.83, 0.83], 0.83)).toBeCloseTo(1);
  });
  it('cools its torn edges from hottest to a third over the flight', () => {
    expect(nearHeat(0)).toBe(1);
    expect(nearHeat(-1)).toBe(1);
    expect(nearHeat(NEAR.rise + NEAR.ahead / NEAR.speed + 0.3)).toBeCloseTo(1 / 3);
    expect(nearHeat(60)).toBeCloseTo(1 / 3);
    expect(nearHeat(0.3)).toBeLessThan(1);
  });
});
