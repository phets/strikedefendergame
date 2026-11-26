/**
 * The aircraft flying on after their pass (src/render/units/lookAircraft.ts egressTracker).
 *
 * @module
 */

import { describe, expect, it } from 'vitest';
import { EGRESS, egressTracker } from '../../src/render/units/lookAircraft';

const pose = (x: number, health = 1) => ({ id: 'f1', x, y: 0, z: 150, ground: 0, heading: Math.PI / 2, health });

describe('egress', () => {
  it('flies an aircraft on along its velocity and climbs it away once the snapshot drops it', () => {
    const e = egressTracker();
    e.of([pose(0)], 10);
    e.of([pose(160)], 11);
    expect(e.of([], 11)).toHaveLength(1);
    const [a] = e.of([], 13);
    expect(a).toMatchObject({ id: 'f1~', x: 160 + 2 * 160 });
    expect(a!.z).toBeCloseTo(150 + 2 * 160 * EGRESS.climb);
  });
  it('lets it go after EGRESS.s', () => {
    const e = egressTracker();
    e.of([pose(0)], 0);
    e.of([pose(100)], 1);
    e.of([], 1);
    expect(e.of([], 1 + EGRESS.s + 0.1)).toHaveLength(0);
  });
  it('does not fly on one that fell (its health gone)', () => {
    const e = egressTracker();
    e.of([pose(0, 0)], 0);
    e.of([pose(50, 0)], 1);
    expect(e.of([], 2)).toHaveLength(0);
  });
});
