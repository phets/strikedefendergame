/**
 * The video game's tests: a house's damage stages (src/render/destruction/houseStages.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { createHouseStages, stageLook } from '../src/render/destruction/houseStages';
import type { StagePose } from '../src/contract/snapshot';

// A video game's houses damaged short of their fall (src/render/destruction/houseStages.ts): the soot and fire each
// stage leaves on the standing house, from the stage's own time, and the burning houses' smoke.

const stage = (index: number, s: StagePose['stage'], t: number): StagePose => ({ index, stage: s, t, x: 0, y: 0 });
/** A scene of houses 0 to 9, each 100 m apart along x, its roof 8 m up; what each was last set to. */
function scene() {
  const set = new Map<number, [number, number]>();
  return { set, damage: (k: number, soot: number, heat: number) => { if (k > 9) return false; set.set(k, [soot, heat]); return true; }, houseAt: (k: number) => (k > 9 ? null : { x: k * 100, y: 0, roof: 8 }) };
}

describe('a house\'s damage stages', () => {
  it('soots a damaged house from its stage\'s time, and burns a burning one, kindling', () => {
    expect(stageLook(stage(1, 'damaged', 10), 10)).toEqual({ soot: 0, heat: 0 });
    expect(stageLook(stage(1, 'damaged', 10), 20).soot).toBeCloseTo(0.55, 6);
    const early = stageLook(stage(1, 'burning', 10), 11), late = stageLook(stage(1, 'burning', 10), 30);
    expect(early.heat).toBeGreaterThan(0); expect(early.heat).toBeLessThan(late.heat);
    expect(late).toEqual({ soot: 0.9, heat: 1 });
    // (No time in the record: drawn whole at once.)
    expect(stageLook(stage(1, 'burning', -1e9), 0)).toEqual({ soot: 0.9, heat: 1 });
  });

  it('draws nothing before its time (a scrub back), cleans a house fallen or no longer staged, and smokes only the burning', () => {
    const s = scene(), stages = createHouseStages(s);
    stages.sync([stage(1, 'damaged', 5), stage(2, 'burning', 5), stage(3, 'burning', 50)], new Set(), 20, { x: 0, y: 0 });
    expect(s.set.get(1)![0]).toBeGreaterThan(0); expect(s.set.get(2)![1]).toBe(1); expect(s.set.has(3)).toBe(false);
    expect(stages.signals.map(g => [g.x, g.z, g.isBurning])).toEqual([[200, 8, true]]);
    stages.sync([stage(2, 'burning', 5)], new Set([2]), 21, { x: 0, y: 0 });
    expect(s.set.get(1)).toEqual([0, 0]); expect(s.set.get(2)).toEqual([0, 0]);
    expect(stages.signals).toHaveLength(0);
  });

  it('smokes the nearest eight burning houses only', () => {
    const s = scene(), stages = createHouseStages(s);
    stages.sync(Array.from({ length: 10 }, (_, k) => stage(k, 'burning', 0)), new Set(), 10, { x: 900, y: 0 });
    expect(stages.signals.map(g => g.x)).toEqual([900, 800, 700, 600, 500, 400, 300, 200]);
  });
});
