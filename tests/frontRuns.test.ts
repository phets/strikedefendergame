/**
 * The video game's tests: the front line beyond the battle (src/ui/frontRuns.ts): it leaves the battle's line's end
 * the way the line runs, reaches the edge of the area, and draws nothing over open water.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { LAND } from '../src/area/area';
import { frontRunner, frontRunOf, isOpenWater, nearWater, RUN, type RunFrom } from '../src/ui/frontRuns';

/** An area 10 km a side round the origin. */
const EXTENT = { x0: -5000, y0: -5000, x1: 5000, y1: 5000 };
/** A line's right end at the origin, running on east, the enemy to the north, our edge 100 m behind it. */
const EAST: RunFrom = { end: { x: 0, y: 0 }, way: { x: 1, y: 0 }, toward: { x: 0, y: 1 }, past: 0, depth: 100 };
const dry = (): boolean => false;
/** A lake from x = 1000 to 1400 m (every y), and a river 30 m wide at x = 2000. */
const lakeAndRiver = (x: number): boolean => (x > 1000 && x < 1400) || (x > 2000 && x < 2030);

describe('the front line beyond the battle', () => {
  it('leaves the end the way the line runs, also where the end stretch has gone forward', () => {
    for (const past of [0, 180, -90]) {
      const line = frontRunOf({ ...EAST, past }, dry, EXTENT).lines[0]!;
      expect(line[0]).toEqual({ x: 0, y: 0 });
      // (Its first step, a chord of the swing: along the line's way within 1.5°.)
      expect(Math.abs(Math.atan2(line[1]!.y - line[0]!.y, line[1]!.x - line[0]!.x))).toBeLessThan(0.026);
      // No corner anywhere: from one point to the next the way turns by less than 15°.
      for (let i = 1; i + 1 < line.length; i++) {
        const a = Math.atan2(line[i]!.y - line[i - 1]!.y, line[i]!.x - line[i - 1]!.x), b = Math.atan2(line[i + 1]!.y - line[i]!.y, line[i + 1]!.x - line[i]!.x);
        expect(Math.abs(b - a)).toBeLessThan(Math.PI / 12);
      }
      // Out there the front stands where it stood at the start: `past` m behind the end.
      expect(line[line.length - 1]!.y).toBeCloseTo(-past, 6);
    }
  });

  it('reaches the edge of the area, the tint behind it all the way', () => {
    const run = frontRunOf(EAST, dry, EXTENT), line = run.lines[0]!;
    expect(run.lines).toHaveLength(1);
    expect(EXTENT.x1 - line[line.length - 1]!.x).toBeLessThan(RUN.step);
    expect(Math.max(...run.tint.map(p => p.x))).toBe(line[line.length - 1]!.x);
    // (On our side only: from the line back to our edge's line.)
    expect(Math.max(...run.tint.map(p => p.y))).toBeCloseTo(0, 6);
    expect(Math.min(...run.tint.map(p => p.y))).toBeCloseTo(-100, 6);
  });

  it('draws nothing over open water: it stops at the shore and takes up again beyond; a river is crossed', () => {
    const run = frontRunOf(EAST, lakeAndRiver, EXTENT);
    expect(run.lines).toHaveLength(2);
    const [near, far] = run.lines as [typeof run.lines[0], typeof run.lines[0]];
    expect(near[near.length - 1]!.x).toBeGreaterThan(1000 - 2 * RUN.shore);
    expect(near[near.length - 1]!.x).toBeLessThanOrEqual(1000);
    expect(far[0]!.x).toBeGreaterThanOrEqual(1400);
    expect(far[0]!.x).toBeLessThan(1400 + 2 * RUN.shore);
    expect(far[far.length - 1]!.x).toBeGreaterThan(4900);
    for (const p of run.tint) expect(p.x <= 1000 || p.x >= 1400).toBe(true);
    // A lake behind the line cuts the tint short of it.
    const behind = frontRunOf(EAST, (_x, y) => y < -45, EXTENT);
    expect(Math.min(...behind.tint.map(p => p.y))).toBeGreaterThanOrEqual(-45);
    // An end that stands in the water (a stretch closed by it) starts no line there.
    const closed = frontRunOf(EAST, x => x < 300, EXTENT);
    expect(closed.join).toBe(0);
    expect(closed.lines[0]![0]!.x).toBeGreaterThanOrEqual(300);
  });

  it('reads sea, lake and pond as open water, and keeps a run until its end moves', () => {
    expect([LAND.sea, LAND.lake, LAND.pond, LAND.forest, LAND.urban, null].map(isOpenWater)).toEqual([true, true, true, false, false, false]);
    // (The classes' shore is a cell coarse: a run keeps `shy` m back from it.)
    const shy = nearWater((x: number) => (x > 500 ? LAND.sea : LAND.bare));
    expect([shy(500 - RUN.shy - 1, 0), shy(500 - RUN.shy + 1, 0), shy(600, 0)]).toEqual([false, true, true]);
    const plan = { from: [0, 0] as [number, number], to: [0, 600] as [number, number], stretches: 3, width: 200, ours: { type: 'm1', each: 3, at: 100 }, theirs: { type: 't72', each: 3, gap: 120 } };
    const runs = frontRunner(plan, () => LAND.farm, EXTENT), view = (y: number) => ({ stretches: [{ a: { x: -300, y }, b: { x: -100, y } }, { a: { x: -100, y: 100 }, b: { x: 100, y: 100 } }, { a: { x: 100, y: 100 }, b: { x: 300, y: 100 } }] });
    // (A front still forming, its view without stretches: no run.)
    expect(runs({ stretches: [] })).toEqual([]);
    const [left, right] = runs(view(100)), again = runs(view(100)), moved = runs(view(160));
    expect(left!.lines[0]![left!.lines[0]!.length - 1]!.x).toBeLessThan(EXTENT.x0 + RUN.step);
    expect(right!.lines[0]![right!.lines[0]!.length - 1]!.x).toBeGreaterThan(EXTENT.x1 - RUN.step);
    expect(again[0]).toBe(left);
    expect(moved[0]).not.toBe(left);
    expect(moved[1]).toBe(right);
    // (The left end 60 m forward: its run starts there and ends on the standing line.)
    expect(moved[0]!.lines[0]![0]).toEqual({ x: -300, y: 160 });
    expect(moved[0]!.lines[0]![moved[0]!.lines[0]!.length - 1]!.y).toBeCloseTo(100, 6);
  });
});
