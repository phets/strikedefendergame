/**
 * The player's position drawn as a defended place (src/render/units/commandPost.ts): a roadblock where each road
 * crosses its edge, near crossings made one, and the roadblocks overrun one by one as the hold drains.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { fallenCount, flagHeight, roadCrossings, smokeColour } from '../src/render/units/commandPost';
import type { Road } from '../src/area/area';

const road = (pts: [number, number][]): Road => ({ id: 'r', kind: 'minor', width: 5, pts });

describe('roadCrossings', () => {
  it('finds where a road running through crosses the edge, both sides', () => {
    const out = roadCrossings([road([[-300, 0], [300, 0]])], { x: 0, y: 0 }, 150);
    expect(out.map(o => Math.round(o.x)).sort((a, b) => a - b)).toEqual([-150, 150]);
    for (const o of out) expect(o.width).toBe(5);
  });
  it('finds one crossing for a road ending inside, none for one passing outside', () => {
    expect(roadCrossings([road([[0, 0], [0, 400]])], { x: 0, y: 0 }, 150)).toHaveLength(1);
    expect(roadCrossings([road([[-300, 200], [300, 200]])], { x: 0, y: 0 }, 150)).toHaveLength(0);
  });
  it('makes crossings closer than 25 m one roadblock', () => {
    expect(roadCrossings([road([[0, 0], [0, 400]]), road([[10, 0], [10, 400]])], { x: 0, y: 0 }, 150)).toHaveLength(1);
  });
});

describe('fallenCount', () => {
  it('overruns none at full hold, one more each share lost, the last only once lost', () => {
    expect(fallenCount(9, 1)).toBe(0);
    expect(fallenCount(9, 0.8)).toBe(1);
    expect(fallenCount(9, 0.01)).toBe(8);
    expect(fallenCount(9, 0)).toBe(9);
  });
});

describe('the hold carried by the big things', () => {
  it('puts the flag at the top when full, lower as it drains, above the roofs at the end', () => {
    expect(flagHeight(1)).toBeGreaterThan(flagHeight(0.5));
    expect(flagHeight(0.5)).toBeGreaterThan(flagHeight(0));
    expect(flagHeight(0)).toBeGreaterThanOrEqual(15);
  });
  it('turns the smoke from blue through grey to black', () => {
    const full = smokeColour(1, [0, 0, 0]), half = smokeColour(0.5, [0, 0, 0]), gone = smokeColour(0, [0, 0, 0]);
    expect(full[2]!).toBeGreaterThan(full[0]! * 3);
    expect(Math.abs(half[2]! - half[0]!)).toBeLessThan(0.06);
    expect(Math.max(...gone)).toBeLessThan(0.05);
  });
});
