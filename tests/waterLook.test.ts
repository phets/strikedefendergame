/**
 * The water (a video game; src/render/ground/waterLook.ts): the waves stay gentle and run from the swell to the
 * ripples, the plain rungs keep the longest, and the surface is made with every part the ground needs.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { float } from 'three/tsl';
import { PLAIN_WAVES, WAVES, waterDetail, waterSurface } from '../src/render/ground/waterLook';

describe('the water', () => {
  it('keeps the waves gentle and runs from the swell down to the ripples', () => {
    // (Summed, the steepest slope stays under about 35 degrees: no wave folds over.)
    expect(WAVES.reduce((a, w) => a + w.slope, 0)).toBeLessThan(0.7);
    for (let k = 1; k < WAVES.length; k++) expect(WAVES[k]!.length).toBeLessThan(WAVES[k - 1]!.length);
  });

  it('keeps fewer, longer waves on the plain rungs', () => {
    expect(PLAIN_WAVES).toBeGreaterThan(0);
    expect(PLAIN_WAVES).toBeLessThan(WAVES.length / 2);
    // (The plain rungs' shortest wave still spans several of the laptop's pixels from the battle's camera.)
    expect(WAVES[PLAIN_WAVES - 1]!.length).toBeGreaterThan(5);
    expect(waterDetail.value).toBe(1);
  });

  it('gives the ground its colour, light, roughness and slope', () => {
    const w = waterSurface(float(0), float(0), float(-5));
    expect(w.color).toBeTruthy();
    expect(w.light).toBeTruthy();
    expect(w.rough).toBeTruthy();
    expect(w.slope).toBeTruthy();
  });
});
