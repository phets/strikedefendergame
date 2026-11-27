/**
 * The woods' line (a video game; src/render/trees/areaForest.ts woodsLine): the trees end where the shaders' wood paint
 * and canopy hull end, on the grid's forest share warped by three's noise, not on the 30 m cells' square edges.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { woodsLine } from '../../src/render/trees/areaForest';
import { mxNoise3 } from '../../src/render/trees/mxNoise';

/** A 30 m grid, forest (class 2) west of x = 1500 m, meadow east of it. */
function halfWood() {
  const nx = 100, ny = 100, classes = new Uint8Array(nx * ny).map((_, k) => ((k % nx) < 50 ? 2 : 1));
  return { x0: 0, y0: 0, step: 30, nx, ny, heights: new Float32Array(nx * ny), classes };
}

describe('the woods\' line', () => {
  const inWood = woodsLine(halfWood());
  it('keeps the woods deep inside and nothing far out', () => {
    for (let y = 100; y < 2900; y += 37) { expect(inWood(900, y)).toBe(true); expect(inWood(2100, y)).toBe(false); }
  });
  it('wanders across the cells\' edge, on the shaders\' noise', () => {
    // The share falls from 1 at x = 1470 m to a half at 1500 and none at 1530 (the hull's corners), so the noise moves
    // the line up to 13 m either way of 1500 (about 7 here): along the edge it crosses it both ways.
    const across = Array.from({ length: 200 }, (_, k) => 100 + k * 13).map(y => [1496, 1504].map(x => inWood(x, y)));
    expect(across.some(r => r[1])).toBe(true);
    expect(across.some(r => !r[0])).toBe(true);
    // Where the share is a half, the noise alone decides; past the band, the share alone.
    for (const y of [210, 777, 1333]) expect(inWood(1500, y)).toBe(mxNoise3(1500 / 45, y / 45, 9) > 0);
    for (let y = 100; y < 2900; y += 37) { expect(inWood(1470, y)).toBe(true); expect(inWood(1530, y)).toBe(false); }
  });
});
