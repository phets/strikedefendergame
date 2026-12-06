/**
 * The snapshot's air fields from the rules' state (src/game/airSnapshot.ts).
 *
 * @module
 */

import { describe, expect, it } from 'vitest';
import { createAirSnapshot } from '../../src/game/airSnapshot';
import type { Battle } from '../../src/rules/state';

/** A battle with only what the air fields read. */
const battle = (over: Partial<Battle>): Battle => ({ time: 10, missiles: [], gunsOn: {}, shots: [], flights: [], vehicles: [], routes: [], ...over }) as unknown as Battle;
const flat = () => 100;

describe('air snapshot', () => {
  it('gives a missile its heading and climb from its motion between frames, z above the ground', () => {
    const air = createAirSnapshot(flat), m = { id: 'm1', asset: 'a', weapon: 'w', target: 't', flight: 'f', launchAt: 0 };
    air.of(battle({ missiles: [{ ...m, at: { x: 0, y: 0, z: 150 } }] }));
    const [p] = air.of(battle({ missiles: [{ ...m, at: { x: 100, y: 0, z: 50 } }] })).missiles;
    expect(p).toMatchObject({ id: 'm1', x: 100, z: 50 });
    expect(p!.heading).toBeCloseTo(Math.PI / 2);
    expect(p!.climb).toBeCloseTo(-Math.PI / 4);
  });
  it('fires a gun from its vehicle at its flight, and drops a shot older than the trail', () => {
    const air = createAirSnapshot(flat);
    const route = { pts: [[0, 0], [1000, 0]], cum: [0, 1000], length: 1000 };
    const s = battle({
      time: 10, gunsOn: { v1: 'f1' }, routes: [route] as never,
      vehicles: [{ id: 'v1', route: 0, along: 50 }] as never,
      flights: [{ id: 'f1', asset: 'a', from: { x: 0, y: 1000 }, heading: 0, speed: 100, height: 150, t0: 10, releaseAt: 20, endAt: 30, side: 1 }],
      shots: [{ from: { x: 5, y: 5 }, flight: 'f1', t: 9.5 }, { from: { x: 5, y: 5 }, flight: 'f1', t: 1 }],
    });
    const out = air.of(s);
    expect(out.aaGuns).toHaveLength(1);
    expect(out.aaGuns[0]!.from).toMatchObject({ x: 50, y: 0, z: 103 });
    expect(out.aaGuns[0]!.to).toMatchObject({ x: 0, y: 1000, z: 250 });
    expect(out.aaMissiles).toEqual([{ from: { x: 5, y: 5, z: 103 }, flight: 'f1', t: 9.5 }]);
  });
});
