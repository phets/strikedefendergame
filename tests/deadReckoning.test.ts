/**
 * The video game's tests: the position prediction's dead reckoning (src/game/columns.ts deadReckoned, columnsOf): a
 * vehicle's place at T on along its heading at its speed now, a straight line, never the road it will take.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { speedOf } from '../src/rules/vehicles';
import { columnsOf, deadReckoned, roadVelocity } from '../src/game/columns';
import { runFor } from './support/battle';
import { VELOCITY_WINDOW_S, createVelocities, predictedOf } from '../src/game/velocities';
import type { Battle, Vehicle } from '../src/rules/state';

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
/** A road that turns hard 100 m on from where the column will be: the rules' forecast follows the turn, the dead
 * reckoning does not. */
const route = routeOf([[3000, 0], [1500, 0], [1500, 1500]]);

describe('dead reckoning', () => {
  it('runs on along the heading at the speed, in a straight line', () => {
    const p = deadReckoned({ x: 10, y: 20, heading: Math.PI / 2 }, roadVelocity({ x: 10, y: 20, heading: Math.PI / 2 }, 5), 4);
    expect(p.x).toBeCloseTo(30, 9);
    expect(p.y).toBeCloseTo(20, 9);
    expect(p.heading).toBe(Math.PI / 2);
  });

  it('a stopped vehicle, or no time ahead, stays where it is', () => {
    expect(deadReckoned({ x: 3, y: 4, heading: 1 }, { x: 0, y: 0 }, 10)).toEqual({ x: 3, y: 4, heading: 1 });
    expect(deadReckoned({ x: 3, y: 4, heading: 1 }, { x: 5, y: 1 }, -2)).toEqual({ x: 3, y: 4, heading: 1 });
  });

  it('the columns\' ghosts leave the road at its turn; the rules\' forecast keeps to it', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 1);
    const head = s.vehicles.filter(v => v.along >= 0).sort((a, c) => c.along - a.along)[0]!, inS = 1500 / speedOf(s, B, head);
    const v = columnsOf(s, B, inS)[0]!.vehicles[0]!;
    // (Due west on the first stretch: dead reckoned, still on y = 0, far past the turn at x = 1500.)
    expect(v.then.y).toBeCloseTo(v.now.y, 6);
    expect(v.then.x).toBeCloseTo(v.now.x - speedOf(s, B, head) * inS, 3);
    expect(v.then.x).toBeLessThan(1500);
    // (The rules' own forecast turned north up the road.)
    expect(v.thenAlong - v.along).toBeGreaterThan(1500 - (3000 - v.now.x));
  });
});

describe('a front tank\'s velocity, measured from its movement', () => {
  it('over the window: on at that velocity, its prediction ahead in a straight line; holding still, on itself', () => {
    const v = { id: 'f1', hp: 100, at: { x: 0, y: 0 }, facing: 0, along: 0, route: 0 } as unknown as Vehicle;
    const s = { vehicles: [v], time: 0, routes: [] } as unknown as Battle, vel = createVelocities();
    // (4 m/s north, seen every 0.1 s.)
    for (let k = 0; k <= 10; k++) { s.time = k * 0.1; v.at = { x: 0, y: 4 * s.time }; vel.see(s); }
    expect(s.time).toBeGreaterThanOrEqual(VELOCITY_WINDOW_S);
    expect(vel.of('f1').y).toBeCloseTo(4, 6);
    expect(predictedOf(s, B, v, vel.of, 10).y).toBeCloseTo(4 + 40, 6);
    // (It stops: within the next window its velocity is none, its prediction on itself.)
    for (let k = 11; k <= 22; k++) { s.time = k * 0.1; vel.see(s); }
    expect(vel.of('f1')).toEqual({ x: 0, y: 0 });
    expect(predictedOf(s, B, v, vel.of, 10)).toMatchObject({ x: 0, y: 4 });
  });
});
