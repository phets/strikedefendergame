/**
 * The battle's marks (src/game/battleMarks.ts) in the strike video game: the next wave's way in along its road, and the
 * drop's ground field fading in and out.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { fieldFaded, wayIn } from '../src/game/battleMarks';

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

describe('fieldFaded', () => {
  it('fades in over 200 ms and holds at 1', () => {
    expect(fieldFaded(0, true, 100)).toBeCloseTo(0.5, 12);
    expect(fieldFaded(0.5, true, 1000)).toBe(1);
  });
  it('fades out and holds at 0', () => {
    expect(fieldFaded(1, false, 50)).toBeCloseTo(0.75, 12);
    expect(fieldFaded(0.1, false, 1000)).toBe(0);
  });
  it('stays where it is with no time gone', () => {
    expect(fieldFaded(0.3, true, 0)).toBe(0.3);
  });
});
