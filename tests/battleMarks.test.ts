/**
 * The battle's marks (src/game/battleMarks.ts) in the strike video game: the next wave's way in along its road.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { wayIn } from '../src/game/battleMarks';

describe('wayIn', () => {
  it('points from the road\'s first point to its second, as a unit vector', () => {
    const w = wayIn([[0, 0], [30, 40], [100, 100]]);
    expect(w.x).toBeCloseTo(0.6, 12);
    expect(w.y).toBeCloseTo(0.8, 12);
  });
  it('points north for a road of one point, or none', () => {
    expect(wayIn([[5, 5]])).toEqual({ x: 0, y: 1 });
    expect(wayIn(undefined)).toEqual({ x: 0, y: 1 });
  });
  it('leaves a road whose first two points meet as it is, no division by zero', () => {
    expect(wayIn([[2, 2], [2, 2]])).toEqual({ x: 0, y: 0 });
  });
});
