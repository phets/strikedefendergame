/**
 * The stand-ins' upright check (a video game; src/render/trees/standInCheck.ts): an outline matches itself as drawn,
 * and one turned over matches it turned over.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { outlineAgreement } from '../src/render/trees/standInCheck';

/** A tree's outline, `size` px, row 0 its top: a wide crown over a narrow trunk (rows turned over if `isTurned`). */
function tree(size: number, isTurned = false): Uint8Array {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = isTurned ? size - 1 - y : y, half = row < size * 0.7 ? size * 0.4 * (row / (size * 0.7)) : size * 0.05;
    if (Math.abs(x - size / 2) <= half) px[4 * (y * size + x) + 3] = 255;
  }
  return px;
}

describe('stand-in upright check', () => {
  it('an upright stand-in matches its tree better as drawn', () => {
    const a = outlineAgreement(tree(32), tree(32), 32);
    expect(a.upright).toBe(1);
    expect(a.upright).toBeGreaterThan(a.flipped);
  });
  it('one drawn upside down matches its tree better turned over', () => {
    const a = outlineAgreement(tree(32), tree(32, true), 32);
    expect(a.flipped).toBe(1);
    expect(a.upright).toBeLessThan(a.flipped);
  });
});
