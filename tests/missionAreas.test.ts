/**
 * The missions' areas on the mission slide (a video game's mission chooser, src/ui/table/missionAreas.ts; the owner,
 * 2026-12-11: each area's border follows the ground's own lines): each area grown from its mission's place, the
 * border between two settling on a dear line between them rather than half way.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { areaMiddle, areasOf, isBorder, type CostGrid } from '../src/ui/table/missionAreas';

/** A grid `w` x `h` of open ground, `wall(i, j)` cells costing `dear`. */
function grid(w: number, h: number, wall: (i: number, j: number) => boolean = () => false, dear = 40): CostGrid {
  const cost = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cost[j * w + i] = wall(i, j) ? dear : 1;
  return { w, h, cost };
}

describe('the mission areas', () => {
  it('splits open ground half way between two places', () => {
    const ids = areasOf(grid(40, 10), [[5, 5], [34, 5]]);
    expect(ids[5 * 40 + 10]).toBe(0);
    expect(ids[5 * 40 + 30]).toBe(1);
    // (The border between columns 19 and 20.)
    expect([ids[5 * 40 + 19], ids[5 * 40 + 20]]).toEqual([0, 1]);
    expect(ids.every(v => v >= 0)).toBe(true);
  });
  it('settles the border on a dear line (a river, the 1985 border) rather than half way', () => {
    // (A wall down column 28, nearer the second place: the first's area reaches it, not the middle.)
    const ids = areasOf(grid(40, 10, i => i === 28), [[5, 5], [34, 5]]);
    for (let j = 0; j < 10; j++) {
      expect(ids[j * 40 + 26]).toBe(0);
      expect(ids[j * 40 + 30]).toBe(1);
    }
  });
  it('finds each border cell, and each area\'s middle', () => {
    const ids = areasOf(grid(40, 10), [[5, 5], [34, 5]]);
    expect(isBorder(ids, 40, 10, 19, 4)).toBe(true);
    expect(isBorder(ids, 40, 10, 10, 4)).toBe(false);
    const m = areaMiddle(ids, 40, 0);
    expect(m.n).toBe(200);
    expect(m.i).toBeCloseTo(9.5, 9);
  });
  it('keeps every area to its own place where two places share a cell', () => {
    const ids = areasOf(grid(10, 10), [[2, 2], [2, 2], [8, 8]]);
    expect(ids.includes(1)).toBe(false);
    expect(ids[8 * 10 + 8]).toBe(2);
  });
});
