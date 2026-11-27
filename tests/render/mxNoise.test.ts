/**
 * three's mx_noise_float on the CPU (a video game; src/render/trees/mxNoise.ts): the trees' placement thins the woods'
 * edges by the very noise the shaders warp the wood paint and the canopy hull with. Checked against the GPU's own
 * (headless Chrome on the 5080, an 8-bit target: 256 points within 0.0043 of it, 2026-11-27); these are its first.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { mxNoise2, mxNoise3 } from '../../src/render/trees/mxNoise';

/** The GPU's mx_noise_float at x = 0.5, 1.5, 2.5 (vec2(x·0.137 − 40.3, x·0.071 + 12.9), vec3(x·0.093 + 5.1, −x·0.121 +
 * 80.4, 2.5)), read back as bytes (v · 0.5 + 0.5). */
const GPU_2D = [162, 135, 111], GPU_3D = [136, 153, 167];

describe('mx_noise_float on the CPU', () => {
  it('is the GPU\'s, within an 8-bit read\'s rounding', () => {
    GPU_2D.forEach((g, i) => { const x = i + 0.5; expect(Math.abs(mxNoise2(x * 0.137 - 40.3, x * 0.071 + 12.9) - (g / 255 * 2 - 1))).toBeLessThan(0.005); });
    GPU_3D.forEach((g, i) => { const x = i + 0.5; expect(Math.abs(mxNoise3(x * 0.093 + 5.1, x * -0.121 + 80.4, 2.5) - (g / 255 * 2 - 1))).toBeLessThan(0.005); });
  });

  it('is nought on the integer lattice and smooth between', () => {
    expect(mxNoise2(3, -7)).toBe(0);
    expect(mxNoise3(-2, 5, 1)).toBe(0);
    expect(Math.abs(mxNoise2(0.5, 0.5) - mxNoise2(0.5001, 0.5))).toBeLessThan(0.001);
  });
});
