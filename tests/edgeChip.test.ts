import { describe, expect, it } from 'vitest';
import { edgePoint, pushOut } from '../src/ui/edgeChip';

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
});

describe('a board pushed out of the stopwatch’s box', () => {
  const watch = { left: 1030, top: 18, right: 1250, bottom: 270 };
  it('moves left when that is the shorter way, clear by the gap', () => {
    const b = { left: 960, top: 150, right: 1100, bottom: 240 }, { dx, dy } = pushOut(b, 12, 1280, 720, watch);
    expect(dy).toBe(0);
    expect(b.right + dx).toBe(watch.left - 12);
  });
  it('moves down when that is the shorter way', () => {
    const b = { left: 1080, top: 230, right: 1220, bottom: 320 }, { dx, dy } = pushOut(b, 12, 1280, 720, watch);
    expect(dx).toBe(0);
    expect(b.top + dy).toBe(watch.bottom + 12);
  });
  it('is not moved when it is clear of the box, or there is none', () => {
    expect(pushOut({ left: 100, top: 100, right: 300, bottom: 200 }, 12, 1280, 720, watch)).toEqual({ dx: 0, dy: 0 });
    expect(pushOut({ left: 1080, top: 100, right: 1200, bottom: 200 }, 12, 1280, 720, null)).toEqual({ dx: 0, dy: 0 });
  });
  it('below, it is held in from the screen’s right edge', () => {
    const b = { left: 1150, top: 200, right: 1300, bottom: 300 }, { dx, dy } = pushOut(b, 12, 1280, 720, watch);
    expect(b.top + dy).toBe(watch.bottom + 12);
    expect(b.right + dx).toBeLessThanOrEqual(1280 - 12);
  });
});
