/**
 * The video game's tests: the sand table's flags (src/ui/table/flagFan.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { crosses, fanOut, shapeOf } from '../src/ui/table/flagFan';

/** Whether any two flags at `sites`, stood as `fanOut` says, cross as the camera sees them. */
function anyCrossed(sites: { x: number; z: number }[]): boolean {
  const shapes = fanOut(sites).map((s, k) => shapeOf(sites[k]!.x, sites[k]!.z, s));
  return shapes.some((a, i) => shapes.some((o, j) => i < j && crosses(a, o)));
}

describe('the sand table’s flags', () => {
  it('stand plainly, pennant to the right, when far apart', () => {
    expect(fanOut([{ x: -0.8, z: 0 }, { x: 0.6, z: 0.1 }])).toEqual([{ side: 1, level: 0 }, { side: 1, level: 0 }]);
  });
  it('fan out at sites close together: no pennant crossed by another or by a pole (Lübeck Bay’s SPIT, SURF, HARBOUR)', () => {
    expect(anyCrossed([{ x: 0.36, z: -0.2 }, { x: 0.3, z: -0.22 }, { x: 0.33, z: -0.18 }, { x: -0.4, z: 0.1 }])).toBe(false);
  });
  it('keep a tall pole further back out of a nearer pennant', () => {
    expect(anyCrossed([{ x: 0.2, z: 0 }, { x: 0.1, z: 0.02 }, { x: 0.26, z: -0.12 }])).toBe(false);
  });
});
