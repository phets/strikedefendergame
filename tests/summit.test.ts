// The Brocken's summit on its patch (a video game; src/render/houses/summit.ts): the wall's elements along its course,
// their feet inward, the gate left open; inside the wall.
import { describe, expect, it } from 'vitest';
import { isInsideRing, wallPlaces } from '../src/render/houses/summit';

/** A square course 12 m a side round (0, 0), anticlockwise. */
const SQUARE: [number, number][] = [[-6, -6], [6, -6], [6, 6], [-6, 6]];

describe('wallPlaces', () => {
  it('lays one element each width all round the course', () => {
    expect(wallPlaces(SQUARE, 1.2)).toHaveLength(40);
  });
  it('turns each element so its foot (its own +Z) points inward', () => {
    for (const w of wallPlaces(SQUARE, 1.2)) {
      // (Three's +Z turned by `turn` points to (sin, cos) in three's x, z: in the area's frame east sin, north −cos.)
      const east = Math.sin(w.turn), north = -Math.cos(w.turn);
      expect(east * -w.x + north * -w.y).toBeGreaterThan(0);
    }
  });
  it('does so for a course run the other way round', () => {
    for (const w of wallPlaces([...SQUARE].reverse(), 1.2)) expect(Math.sin(w.turn) * -w.x - Math.cos(w.turn) * -w.y).toBeGreaterThan(0);
  });
  it('leaves the gate open', () => {
    const all = wallPlaces(SQUARE, 1.2), open = wallPlaces(SQUARE, 1.2, { x: 0, y: -6, width: 4 });
    expect(open.length).toBeLessThan(all.length);
    expect(open.every(w => Math.hypot(w.x, w.y + 6) >= 2.6)).toBe(true);
  });
});

describe('isInsideRing', () => {
  it('tells the inside of the wall from the outside', () => {
    expect(isInsideRing(SQUARE, 0, 0)).toBe(true);
    expect(isInsideRing(SQUARE, 7, 0)).toBe(false);
  });
});
