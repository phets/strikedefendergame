/**
 * The video game's tests: the smoke layer's puff atlas (src/render/units/smokeAtlas.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { SMOKE_SHAPES, smokeAtlasPixels } from '../src/render/units/smokeAtlas';

describe('the puff atlas (smokeAtlas.ts)', () => {
  it('draws the same every load: distinct soft shapes, each clear of the rim of its cell', () => {
    const px = smokeAtlasPixels(), C = SMOKE_SHAPES.cell, W = C * SMOKE_SHAPES.cols;
    expect(smokeAtlasPixels()).toEqual(px);
    const alpha = (v: number, i: number, j: number) => px[((Math.floor(v / SMOKE_SHAPES.cols) * C + j) * W + (v % SMOKE_SHAPES.cols) * C + i) * 4 + 3]!;
    const covers: number[][] = [];
    for (let v = 0; v < SMOKE_SHAPES.n; v++) {
      const cells: number[] = [];
      for (let j = 0; j < C; j += 2) for (let i = 0; i < C; i += 2) cells.push(alpha(v, i, j));
      for (let k = 0; k < C; k++) expect(alpha(v, k, 0) + alpha(v, 0, k) + alpha(v, k, C - 1) + alpha(v, C - 1, k)).toBe(0);
      const share = cells.filter(a => a > 64).length / cells.length;
      expect(share).toBeGreaterThan(0.06);
      expect(share).toBeLessThan(0.6);
      covers.push(cells);
    }
    // (Every two shapes differ in a good share of the cell: not one round stamped over and over.)
    for (let a = 0; a < SMOKE_SHAPES.n; a++) for (let b = a + 1; b < SMOKE_SHAPES.n; b++) {
      expect(covers[a]!.filter((x, k) => Math.abs(x - covers[b]![k]!) > 64).length / covers[a]!.length).toBeGreaterThan(0.04);
    }
  });
});
