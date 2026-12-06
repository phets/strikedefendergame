/**
 * The ground's near and far (in the strike video game; G5, src/render/ground/nearFar.ts): the full ground alone within
 * NEAR_M of the camera, its bake alone beyond the band, a smooth blend across it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { BAND_M, NEAR_M, groundDrawnOf, nearShare, needsFull } from '../../src/render/ground/nearFar';

describe('the ground\'s near and far', () => {
  it('is the plan\'s distances: about 500 m of full ground, blended over about 100 m', () => {
    expect(NEAR_M).toBe(500);
    expect(BAND_M).toBe(100);
  });

  it('draws the full ground alone up to NEAR_M', () => {
    for (const d of [0, 1, 150, 300, 499.9, NEAR_M]) expect(nearShare(d)).toBe(1);
  });

  it('draws the bake alone from NEAR_M + BAND_M on', () => {
    for (const d of [NEAR_M + BAND_M, 650, 1600, 5000]) expect(nearShare(d)).toBe(0);
  });

  it('blends half and half in the middle of the band, smoothly and never back', () => {
    expect(nearShare(NEAR_M + BAND_M / 2)).toBeCloseTo(0.5, 12);
    let last = 1;
    for (let d = NEAR_M; d <= NEAR_M + BAND_M; d += 1) {
      const s = nearShare(d);
      expect(s).toBeLessThanOrEqual(last);
      expect(s).toBeGreaterThanOrEqual(0);
      last = s;
    }
    // (A smooth step: flat at both ends of the band, so no edge shows where it starts or stops.)
    expect(1 - nearShare(NEAR_M + 1)).toBeLessThan(0.001);
    expect(nearShare(NEAR_M + BAND_M - 1)).toBeLessThan(0.001);
  });

  it('works the full ground out only where it shows', () => {
    expect(needsFull(NEAR_M + BAND_M - 0.5)).toBe(true);
    expect(needsFull(NEAR_M + BAND_M)).toBe(false);
    expect(needsFull(2000)).toBe(false);
  });

  it('takes other distances, and a band of none as a hard edge', () => {
    expect(nearShare(250, 200, 100)).toBeCloseTo(0.5, 12);
    expect(nearShare(300, 300, 0)).toBe(1);
    expect(nearShare(300.1, 300, 0)).toBe(0);
  });

  it('draws the ground plain where the plain ground is on, near and far where the baked far is, else in full', () => {
    expect(groundDrawnOf({ liteGround: true, bakedFar: true })).toBe('plain');
    expect(groundDrawnOf({ liteGround: true, bakedFar: false })).toBe('plain');
    expect(groundDrawnOf({ liteGround: false, bakedFar: true })).toBe('nearFar');
    expect(groundDrawnOf({ liteGround: false, bakedFar: false })).toBe('full');
  });
});
