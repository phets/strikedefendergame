/**
 * The sand table's relief blur (reliefPaint.ts boxBlur) worked a few lines at a time, between frames, gives the same
 * bytes as the blur done at once.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { boxBlur } from '../src/ui/table/reliefPaint';

/** A picture of `w` × `h` RGBA with a fixed pattern of colours. */
function picture(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < d.length; k++) d[k] = (k * 37 + ((k >> 7) * 11)) % 256;
  return d;
}

describe('In the strike video game: the relief blur worked a few lines at a time', () => {
  it('gives the same bytes as the blur done at once, along rows and columns', () => {
    const w = 53, h = 29, r = 3;
    const whole = picture(w, h), sliced = picture(w, h), line = new Float32Array(3 * Math.max(w, h));
    for (let pass = 0; pass < 3; pass++) for (const isRows of [true, false]) {
      boxBlur(whole, w, h, r, isRows);
      const lines = isRows ? h : w;
      for (let l = 0; l < lines; l += 8) boxBlur(sliced, w, h, r, isRows, l, Math.min(lines, l + 8), line);
    }
    expect(sliced).toEqual(whole);
  });
});
