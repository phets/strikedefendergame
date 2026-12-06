/**
 * Climbs (a video game's rules; P2 of the Harz design, on with `column.climb`, 4 in the shipped table): a column
 * climbing is slowed by the grade, level and downhill it is not, and with the table's climb unset nothing changes.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { alongAfter, speedOf } from '../src/rules/vehicles';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import type { Battle } from '../src/rules/state';
import { advanceClimbing, CLIMB_FLOOR, climbShare, gradeOf, withHeights } from '../src/rules/climb';
import { advance } from '../src/rules/water';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
/** A road 3 km west from x = 3000: level for its first kilometre, a 10 % climb for the second, level after. */
const road = straightRoute(3000);
const hill = (x: number) => (x > 2000 ? 0 : x > 1000 ? (2000 - x) * 0.1 : 100);

describe('climbs', () => {
  it('a route reads its heights every 50 m at most and keeps its ends', () => {
    const r = withHeights(road, hill);
    expect(r.pts[0]).toEqual([3000, 0]);
    expect(r.pts.at(-1)).toEqual([0, 0]);
    expect(r.length).toBeCloseTo(3000);
    expect(Math.max(...r.cum.slice(1).map((c, k) => c - r.cum[k]!))).toBeLessThanOrEqual(50 + 1e-9);
    expect(r.zs).toHaveLength(r.pts.length);
    const k = r.cum.findIndex(c => c > 1500);
    expect(gradeOf(r, k)).toBeCloseTo(0.1);
  });

  it('slows by the grade climbing, never under the floor, and not at all level or downhill', () => {
    expect(climbShare(0.08, 4)).toBeCloseTo(0.68);
    expect(climbShare(0.5, 4)).toBe(CLIMB_FLOOR);
    expect(climbShare(0, 4)).toBe(1);
    expect(climbShare(-0.1, 4)).toBe(1);
  });

  it('a vehicle crosses the climb slower than the level, and on the level drives as without climbs', () => {
    const r = withHeights(road, hill), o = { speed: 10, share: 1 / 3, climb: 4 };
    // Level: 50 s from the start covers 500 m, as advance does.
    expect(advanceClimbing(r, 0, { ...o, dtS: 50 })).toBeCloseTo(advance(road, 0, { speed: 10, share: 1 / 3, dtS: 50 }));
    // The climb (1000 m at 10 %): 60 % of the speed, so 1000 m takes 166.7 s, against 100 s level.
    expect(advanceClimbing(r, 1000, { ...o, dtS: 1000 / 6 })).toBeCloseTo(2000, 0);
    // Across the climb's foot in one call: 100 m level, then the climb.
    expect(advanceClimbing(r, 900, { ...o, dtS: 10 + 10 })).toBeCloseTo(1000 + 10 * 6, 0);
    // Before the start (a vehicle queued off the map) and past the end, at the first and last legs' speeds.
    expect(advanceClimbing(r, -100, { ...o, dtS: 5 })).toBeCloseTo(-50);
    expect(advanceClimbing(r, 2990, { ...o, dtS: 5 })).toBeCloseTo(3040);
  });

  describe('in a battle', () => {
    const tableOf = (climb?: number, types = ['t72']): Balance => ({
      ...SHIPPED, waves: undefined, fleet: { start: [] }, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[3000, 0]],
      column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9, climb },
    });
    const lead = (s: Battle) => Math.max(...s.vehicles.map(v => v.along));

    it('the shipped table reads climbs', () => {
      expect(SHIPPED.column.climb).toBe(4);
    });

    it('with the table’s climb unset, a route with heights drives as before', () => {
      const b = tableOf(), plain = newBattle([road], b, 1), high = newBattle([withHeights(road, hill)], b, 1);
      runFor(plain, b, 200); runFor(high, b, 200);
      expect(lead(high)).toBeCloseTo(lead(plain), 6);
    });

    it('with it on, the column is behind on the climb, and its drawn speed and forecast agree', () => {
      const b = tableOf(4), s = newBattle([withHeights(road, hill)], b, 1), flat = newBattle([road], b, 1);
      runFor(s, b, 150); runFor(flat, b, 150);
      expect(lead(s)).toBeLessThan(lead(flat) - 50);
      const v = s.vehicles.find(q => q.along > 1100 && q.along < 1900)!;
      expect(speedOf(s, b, v)).toBeCloseTo(b.column.speed * 0.6, 6);
      expect(alongAfter(s, b, v, 1)).toBeCloseTo(v.along + b.column.speed * 0.6, 6);
    });

  });
});
