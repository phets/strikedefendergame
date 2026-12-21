/**
 * The video game's tests: the position prediction's dead reckoning (src/game/columns.ts deadReckoned, columnsOf): a
 * vehicle's place at T on at its velocity measured from its own movement, a straight line, never the road it will take
 * nor the road's heading (the owner, 2026-12-21).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { speedOf } from '../src/rules/vehicles';
import { columnsOf, deadReckoned } from '../src/game/columns';
import { measure, runFor } from './support/battle';
import { VELOCITY_WINDOW_S, createVelocities, predictedOf } from '../src/game/velocities';
import type { Battle, Vehicle } from '../src/rules/state';
import type { XY } from '../src/rules/pattern';

const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
/** A road that turns hard 100 m on from where the column will be: the rules' forecast follows the turn, the dead
 * reckoning does not. */
const route = routeOf([[3000, 0], [1500, 0], [1500, 1500]]);

describe('dead reckoning', () => {
  it('runs on along the heading at the speed, in a straight line', () => {
    const p = deadReckoned({ x: 10, y: 20, heading: 0 }, { x: 5, y: 0 }, 4);
    expect(p.x).toBeCloseTo(30, 9);
    expect(p.y).toBeCloseTo(20, 9);
    // (Heading the way it moves, east, whatever heading it had.)
    expect(p.heading).toBeCloseTo(Math.PI / 2, 9);
  });

  it('a stopped vehicle, or no time ahead, stays where it is', () => {
    expect(deadReckoned({ x: 3, y: 4, heading: 1 }, { x: 0, y: 0 }, 10)).toEqual({ x: 3, y: 4, heading: 1 });
    expect(deadReckoned({ x: 3, y: 4, heading: 1 }, { x: 5, y: 1 }, -2)).toMatchObject({ x: 3, y: 4 });
  });

  it('the columns\' ghosts leave the road at its turn; the rules\' forecast keeps to it', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt);
    const seen = measure(s, B, 1), head = s.vehicles.filter(v => v.along >= 0).sort((a, c) => c.along - a.along)[0]!, inS = 1500 / speedOf(s, B, head);
    const v = columnsOf(s, B, inS, seen)[0]!.vehicles[0]!;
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
    expect(predictedOf(s, v, vel.of, 10).y).toBeCloseTo(4 + 40, 6);
    // (It stops: within the next window its velocity is none, its prediction on itself.)
    for (let k = 11; k <= 22; k++) { s.time = k * 0.1; vel.see(s); }
    expect(vel.of('f1')).toEqual({ x: 0, y: 0 });
    expect(predictedOf(s, v, vel.of, 10)).toMatchObject({ x: 0, y: 4 });
  });
});

describe('a vehicle turned back at the call-off (src/rules/frontCallOff.ts): reckoned the way it is seen to drive', () => {
  /** A straight road due west, so the rules' own movement can be checked against the ghost. */
  const straight = routeOf([[3000, 0], [0, 0]]);
  const started = () => { const s = newBattle([straight], B, 1); runFor(s, B, B.column.firstAt + 30); return s; };
  const headOf = (s: Battle) => s.vehicles.filter(v => v.along > 0).sort((a, c) => c.along - a.along)[0]!;
  const ghostOf = (s: Battle, seen: (id: string) => XY, id: string, inS: number) => columnsOf(s, B, inS, seen).flatMap(c => c.vehicles).find(q => q.id === id)!;

  it('advancing: its ghost ahead of it down the road west, as far as it drives in the lag', () => {
    const s = started(), seen = measure(s, B), head = headOf(s), v = ghostOf(s, seen, head.id, 10), speed = speedOf(s, B, head);
    expect(speed).toBeGreaterThan(0);
    expect(v.then.x).toBeCloseTo(v.now.x - speed * 10, 3);
    expect(Math.sin(v.then.heading)).toBeCloseTo(-1, 6);
  });

  it('retreating, moving against its road\'s direction: its ghost behind it on its way back east, the lag times its speed, where the rules put it', () => {
    const s = started(), head = headOf(s);
    for (const v of s.vehicles) if (v.along >= 0) v.isTurned = true;
    const seen = measure(s, B), inS = 10, speed = speedOf(s, B, head), v = ghostOf(s, seen, head.id, inS);
    expect(speed).toBeGreaterThan(0);
    // (Its road runs west; it drives east: the ghost east of it by what it drives in the lag, heading east.)
    expect(v.then.x).toBeCloseTo(v.now.x + speed * inS, 3);
    expect(v.then.y).toBeCloseTo(v.now.y, 6);
    expect(Math.sin(v.then.heading)).toBeCloseTo(1, 6);
    expect(predictedOf(s, head, seen, inS).x).toBeCloseTo(v.then.x, 6);
    // (The rules drive it there: the lag on, the vehicle within a metre of its ghost.)
    runFor(s, B, inS);
    expect(Math.abs(3000 - head.along - v.then.x)).toBeLessThan(1);
  });

  it('turning: a window after the turn its ghost is behind it, never on up its road', () => {
    const s = started(), head = headOf(s);
    for (const v of s.vehicles) if (v.along >= 0) v.isTurned = true;
    const seen = measure(s, B, VELOCITY_WINDOW_S * 2), v = ghostOf(s, seen, head.id, 10);
    expect(v.then.x).toBeGreaterThan(v.now.x);
  });

  it('one turned back at its road\'s end drives back (not stopped there); one gone by its start is no ghost', () => {
    const s = started(), v = headOf(s);
    v.along = straight.length; v.isTurned = true;
    expect(speedOf(s, B, v)).toBeGreaterThan(0);
    v.along = 0;
    expect(speedOf(s, B, v)).toBe(0);
    expect(columnsOf(s, B, 10, () => ({ x: 0, y: 0 })).some(c => c.vehicles.some(q => q.id === v.id))).toBe(false);
  });

  it('stopped: its ghost on itself, its own heading kept', () => {
    const s = started(), head = headOf(s), v = ghostOf(s, () => ({ x: 0, y: 0 }), head.id, 10);
    expect(v.then).toEqual(v.now);
  });
});
