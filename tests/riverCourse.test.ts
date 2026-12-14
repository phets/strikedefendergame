/**
 * The rivers' courses and bridges (in the strike video game's terrain; the owner, 2026-12-13: the terrain along the
 * Ulster "breaks and does strange things", and its bridges must look like bridges): a course's corners rounded within
 * a few metres of the map's line, its water never rising downstream, its channel carved under the water and its banks
 * never under it, the shipped Geisa table's course, and a bridge's deck standing over the water from bank to bank.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carveCourses, falling, rounded, STEP, type Course } from '../tools/bake/riverCourse';
import { bridgeOver, crossingOf } from '../src/render/bridges/riverBridges';
import { deckHeight, buildBridge } from '../src/render/bridges/bridgeKit';

/** The distance from (x, y) to the polyline `pts` (x, y pairs). */
function toLine(pts: readonly number[], x: number, y: number): number {
  let d = Infinity;
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2]!, ay = pts[k - 1]!, dx = pts[k]! - ax, dy = pts[k + 1]! - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return d;
}

describe("a river's course", () => {
  it('rounds a corner by an arc that strays at most a few metres from the map line', () => {
    const map = [0, 0, 100, 0, 100, 100];
    const r = rounded(map);
    expect(r.length).toBeGreaterThan(map.length);
    for (let k = 0; k < r.length; k += 2) expect(toLine(map, r[k]!, r[k + 1]!)).toBeLessThan(4.01);
    // (No corner is left: each step turns by little.)
    for (let k = 4; k < r.length; k += 2) {
      const a = Math.atan2(r[k - 1]! - r[k - 3]!, r[k - 2]! - r[k - 4]!), b = Math.atan2(r[k + 1]! - r[k - 1]!, r[k]! - r[k - 2]!);
      expect(Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))).toBeLessThan(0.5);
    }
  });

  it("keeps its water level from ever rising downstream, a dip shared with its neighbours", () => {
    const fit = falling([10, 9, 7, 8.5, 6, 6.2, 5]);
    for (let k = 1; k < fit.length; k++) expect(fit[k]!).toBeLessThanOrEqual(fit[k - 1]! + 1e-9);
    expect(fit.reduce((a, b) => a + b, 0)).toBeCloseTo(10 + 9 + 7 + 8.5 + 6 + 6.2 + 5);
    expect(fit[2]).toBeCloseTo(7.75);
  });

  it('carves the bed under the water and leaves no bank under it', () => {
    const n = 41, heights = new Float32Array(n * n).fill(100);
    const course: Course = { half: 5, pts: [] };
    for (let y = -10; y <= 170; y += STEP) course.pts.push(80, y, 98);
    carveCourses([course], { x0: 0, y0: 0, w: 160, h: 160 }, heights, n, n, 4);
    for (let i = 0; i < n; i++) {
      const x = i * 4, h = heights[20 * n + i]!, d = Math.abs(x - 80);
      if (d <= 4) expect(h).toBeLessThan(98);
      if (d >= 6) expect(h).toBeGreaterThanOrEqual(98);
      if (d >= 24) expect(h).toBe(100);
    }
  });

  it("is in the Geisa table's patch.json, inside its box, its water falling north", () => {
    const p = JSON.parse(readFileSync('areas/pointalpha-1985/patch-geisa-wide/patch.json', 'utf8')) as { rivers: { list: Course[] } };
    expect(p.rivers.list).toHaveLength(1);
    const c = p.rivers.list[0]!;
    expect(c.half).toBe(5);
    for (let k = 5; k < c.pts.length; k += 3) expect(c.pts[k]!).toBeLessThanOrEqual(c.pts[k - 3]! + 1e-6);
    expect(c.pts[1]!).toBeLessThan(-5456);
    expect(c.pts.at(-2)!).toBeGreaterThan(-2876);
  });
});

describe('a bridge over a river', () => {
  const course = { half: 5, pts: [0, -50, 10, 0, 50, 10] };
  // (A channel: the ground 1.6 m over the water from the banks out.)
  const groundAt = (x: number) => (Math.abs(x) < 5 ? 9 : Math.abs(x) < 8 ? 10 + (Math.abs(x) - 5) * 0.55 : 11.65);

  it('finds where a road crosses the course, and how slantwise', () => {
    const x = crossingOf([[-30, 0], [30, 0]], [course])!;
    expect(x.x).toBeCloseTo(0);
    expect(x.along).toBeCloseTo(30);
    expect(x.sin).toBeCloseTo(1);
    expect(crossingOf([[-30, 60], [30, 60]], [course])).toBeNull();
  });

  it('spans from bank to bank, its deck over the water, its ends on the ground', () => {
    const s = bridgeOver([[-30, 2], [30, 2]], [course], (x, y) => groundAt(x) + y * 0, 6, 'concrete')!;
    expect(s.a[0]).toBeLessThan(-5);
    expect(s.b[0]).toBeGreaterThan(5);
    expect(Math.min(s.za, s.zb)).toBeGreaterThan(10 + 1.5);
    expect(s.shore[0]).toBeGreaterThan(0);
    expect(s.shore[1]).toBeLessThan(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]));
    const built = buildBridge(s);
    expect(built.group.children.length).toBe(3);
    expect(deckHeight([built.deck], 0, 2)).toBeGreaterThan(11.5);
    expect(deckHeight([built.deck], 0, 20)).toBeNull();
  });
});
