/**
 * The woods' light by their slope (src/render/trees/slopeShade.ts), in the strike video game: 1 on flat ground, more on
 * a face toward the sun, less on one away from it, within its range.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SLOPE, slopeFactor, type ShadeGrid } from '../src/render/trees/slopeShade';

/** A 5 × 5 grid of 30 m rising `rise` m a cell to the east. */
const ramp = (rise: number): ShadeGrid => ({ x0: 0, y0: 0, step: 30, nx: 5, ny: 5, heights: Float32Array.from({ length: 25 }, (_, k) => (k % 5) * rise) });
// (A sun low in the west: toward it is -x and up.)
const sun = new THREE.Vector3(-0.8, 0.6, 0).normalize();

describe('slopeFactor', () => {
  it('is 1 on flat ground', () => expect(slopeFactor(ramp(0), 2, 2, sun)).toBeCloseTo(1, 6));
  it('lights a face toward the sun and shades one away from it', () => {
    // (Rising to the east, the ground faces west, toward the sun; falling, away from it.)
    expect(slopeFactor(ramp(10), 2, 2, sun)).toBeGreaterThan(1.05);
    expect(slopeFactor(ramp(-10), 2, 2, sun)).toBeLessThan(0.95);
  });
  it('stays within its range on a cliff', () => {
    expect(slopeFactor(ramp(200), 2, 2, sun)).toBeLessThanOrEqual(SLOPE.most);
    expect(slopeFactor(ramp(-200), 2, 2, sun)).toBeGreaterThanOrEqual(SLOPE.least);
  });
});
