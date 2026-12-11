/**
 * The video game's tests: a chip at the screen's edge (src/ui/edgeChip.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { edgePoint, setFloor } from '../src/ui/edgeChip';

describe('a chip at the screen’s edge', () => {
  const w = 1280, h = 720, watch = { left: 1030, top: 18, right: 1250, bottom: 270 };
  it('stands at the edge toward the thing off the screen', () => {
    expect(edgePoint(1000, 0, w, h, 34, null)).toEqual({ x: 1246, y: 360 });
  });
  it('slides down the right edge out of the stopwatch’s box', () => {
    const p = edgePoint(1000, -300, w, h, 34, watch);
    expect(p.x).toBeCloseTo(1246);
    expect(p.y).toBeGreaterThanOrEqual(watch.bottom + 34);
  });
  it('slides left along the top edge out of the stopwatch’s box', () => {
    const p = edgePoint(500, -1000, w, h, 34, watch);
    expect(p.y).toBeCloseTo(34);
    expect(p.x).toBeLessThanOrEqual(watch.left - 34);
  });
  it('is not moved when it is clear of the box', () => {
    expect(edgePoint(-1000, 0, w, h, 34, watch)).toEqual({ x: 34, y: 360 });
  });
  it('stands on the unit shelf, never over its labels, and back at the edge past it', () => {
    const shelf = { left: 6, top: 610, right: 700, bottom: 720 };
    setFloor('shelf', shelf);
    try {
      expect(edgePoint(-200, 1000, w, h, 34, null).y).toBe(shelf.top - 34);
      const past = edgePoint(600, 1000, w, h, 34, null);
      expect(past.x).toBeGreaterThan(shelf.right + 34);
      expect(past.y).toBe(h - 34);
    } finally { setFloor('shelf', null); }
    expect(edgePoint(-200, 1000, w, h, 34, null).y).toBe(h - 34);
  });
});

