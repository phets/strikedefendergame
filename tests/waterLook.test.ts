/**
 * The water look study (a video game; src/render/ground/waterLook.ts): the switch's reading, the waves' slope map
 * (gentle, from the swell to the ripples), and that today's look gives no rival surface.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { float } from 'three/tsl';
import { WAVES, waterLookOf, waterSurface } from '../src/render/ground/waterLook';

describe('the water look study', () => {
  it('reads ?water=1..4 and nothing else', () => {
    expect(waterLookOf('?water=3')).toBe(3);
    expect(waterLookOf('?rung=0&water=1')).toBe(1);
    expect(waterLookOf('')).toBe(0);
    expect(waterLookOf('?water=5')).toBe(0);
    expect(waterLookOf('?water=2.5')).toBe(0);
  });

  it('keeps the waves gentle and runs from the swell down to the ripples', () => {
    // (Summed, the steepest slope stays under about 35 degrees: no wave folds over.)
    expect(WAVES.reduce((a, w) => a + w.slope, 0)).toBeLessThan(0.7);
    for (let k = 1; k < WAVES.length; k++) expect(WAVES[k]!.length).toBeLessThan(WAVES[k - 1]!.length);
  });

  it('leaves today\'s water to hardEdges.ts', () => {
    expect(waterSurface(float(0), float(0), float(-5), 0)).toBeNull();
    expect(waterSurface(float(0), float(0), float(-5), 2)).not.toBeNull();
  });
});
