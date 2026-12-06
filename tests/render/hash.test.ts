/**
 * The picture's seeded hashes (a video game; src/render/hash.ts) give the very numbers the copies they replaced gave:
 * the values below were worked out with those copies' own formulas before the change, so no puff, piece or tree moves.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { gridHash, sineHash, sineHash3 } from '../../src/render/hash';

describe('the picture\'s seeded hashes', () => {
  it('sineHash gives the old copies\' numbers', () => {
    expect(sineHash(0, 0)).toBe(0);
    expect(sineHash(1, 2)).toBe(0.07390410361767863);
    expect(sineHash(17, -3.5)).toBe(0.9396620749757858);
    expect(sineHash(101, 1234.5)).toBe(0.05027697265177267);
  });

  it('sineHash3 gives the stands\' old numbers', () => {
    expect(sineHash3(0, 0, 0)).toBe(0);
    expect(sineHash3(1, 2, 3)).toBe(0.020162762462859973);
    expect(sineHash3(-250.5, 812.25, 9)).toBe(0.26401719108980615);
  });

  it('gridHash gives the forest\'s and the gun\'s old numbers', () => {
    expect(gridHash(0, 0, 1)).toBe(0.46594196951264166);
    expect(gridHash(3, -4, 9)).toBe(0.1631101311504608);
    expect(gridHash(120, 77, 1)).toBe(0.0679872808032087);
    expect(gridHash(0, 0)).toBe(0);
    expect(gridHash(5, 0.25)).toBe(0.32255878574687813);
    expect(gridHash(42, 7)).toBe(0.8451269782017334);
  });

  it('each is its old copy\'s formula, bit for bit, over many inputs', () => {
    const fract = (v: number) => v - Math.floor(v);
    for (let k = 0; k < 500; k++) {
      const a = k * 7.31 - 500, b = k * k * 0.017 - 30, c = (k % 13) - 4;
      expect(sineHash(a, b)).toBe(fract(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453));
      expect(sineHash3(a, b, c)).toBe(fract(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453));
      expect(gridHash(a, b, c)).toBe(fract(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453));
      expect(gridHash(a, b)).toBe(fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453));
    }
  });
});
