/**
 * The drawn roofs' heights by place (a video game; the strike game's nests): the kit stands on the drawn ridge.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { roofTops } from '../src/render/houses/roofTops';
import type { Built, Footprint } from '../src/render/houses/houseShapes';

const square = (x: number, y: number, s: number): Footprint => ({ ring: new Float32Array([x, y, x + s, y, x + s, y + s, x, y + s]), base: 300, top: 306 });
const built = (n: number, top: number) => ({ n, top }) as Built;

describe('roofTops', () => {
  const at = roofTops([square(0, 0, 10), square(30, 0, 10), square(60, 0, 10)], [built(0, 309.5), built(2, 312)]);
  it('gives the drawn roof top of the house a point is inside', () => {
    expect(at(5, 5)).toBe(309.5);
    expect(at(65, 5)).toBe(312);
  });
  it('gives none off the houses and for a house not drawn', () => {
    expect(at(20, 5)).toBeNull();
    expect(at(35, 5)).toBeNull();
  });
  it('finds a house across a bucket edge', () => {
    const b = roofTops([square(20, 20, 10)], [built(0, 301)]);
    expect(b(24, 24)).toBe(301);
    expect(b(26, 26)).toBe(301);
  });
});
