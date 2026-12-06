/**
 * The video game's tests: the battle as a whole: waves, strikes, losses (src/rules/state.ts, step.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { isLost } from '../src/rules/refusal';
import { balanceForLook } from '../src/rules/spec';
import { typeOf, tacticalNumberOf, speedOf, vehiclesIn, vehiclePlace } from '../src/rules/vehicles';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { runFor } from './support/battle';

// A video game's rules, tested on a small made-up road: east to west into the position at the origin.
const BASE: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const B = BASE, A = B.assets[0]!, W = A.weapon;
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);

describe('the battle', () => {
  it('sends a column down the road at its speed', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 10);
    expect(s.vehicles.length).toBe(B.column.types.length);
    expect(s.vehicles[0]!.along).toBeCloseTo(10 * B.column.speed, 0);
  });
  it('knocks out vehicles where a strike drawn over the column lands', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 20);
    const lead = s.vehicles[0]!, ahead = lead.along + B.column.speed * W.toImpact - 3 * B.column.gap;
    const a = vehiclePlace(s, { ...lead, along: ahead - 150 }), z = vehiclePlace(s, { ...lead, along: ahead + 150 });
    expect(orderStrike(s, A, W, a, z)).toBe(true);
    expect(orderStrike(s, A, W, a, z)).toBe(false);
    runFor(s, B, W.toImpact + 1);
    expect(s.kills).toBeGreaterThan(2);
  });
  it('loses the position when the enemy sits in it long enough, and sends no more columns then', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, route.length / B.column.speed + 60);
    expect(s.inside).toBeGreaterThan(0);
    expect(isLost(s)).toBe(true);
    const sent = s.sent;
    runFor(s, B, B.column.every * 2);
    expect(s.sent).toBe(sent);
    expect(orderStrike(s, A, W, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(false);
  });
  it('says where each vehicle will be at impact: ahead of it along its road', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 30);
    const lead = vehiclesIn(s, B, 20)[0]!;
    // Driving west along the road: 20 s on at 12 m/s, about 240 m on.
    expect(Math.hypot(lead.then.x - lead.now.x, lead.then.y - lead.now.y)).toBeGreaterThan(200);
    expect(lead.then.x).toBeLessThan(lead.now.x);
  });
  it('hurts every vehicle the mark of a hit touches: what is seen is what happened', () => {
    // Every asset, a strike drawn over the column, many seeds: when the hits land, any mark (the hit's area at its
    // true radius) that touches a vehicle's body must have taken hit points from it.
    // Every weapon that lands on an area (the guided missile's own test is in tests/air.test.ts).
    // With the map's body and the look's (the owner's 1.5x life on the patch).
    // (Not the C-130's drop: it lands paratroopers, not hits: tests/paratroopers.test.ts.)
    for (const B of [BASE, balanceForLook(BASE)]) for (const a of B.assets) for (const w of [a.weapon].filter(q => !q.guided && !q.drop)) for (let seed = 1; seed <= 6; seed++) {
      const s = newBattle([route], B, seed);
      runFor(s, B, B.column.firstAt + 25);
      const lead = s.vehicles[0]!, at = lead.along + B.column.speed * w.toImpact - 2 * B.column.gap;
      const p = vehiclePlace(s, { ...lead, along: at - 120 }), q = vehiclePlace(s, { ...lead, along: at + 120 });
      expect(orderStrike(s, a, w, p, q)).toBe(true);
      // Stepped to the step the hits land on: the vehicles stand where they were when the hits burst.
      while (s.strikes.length) stepBattle(s, B);
      expect(s.bursts.length).toBeGreaterThan(0);
      for (const v of s.vehicles.filter(w => w.along >= 0)) {
        const where = vehiclePlace(s, v), isTouched = s.bursts.some(b => Math.hypot(b.x - where.x, b.y - where.y) < b.radius + B.column.body);
        if (isTouched) expect(v.hp, `body ${B.column.body} ${a.id} ${w.id} seed ${seed}: ${v.id} under a mark took nothing`).toBeLessThan(typeOf(B, v).hp);
      }
    }
  });
  it('gives each vehicle its speed and its tactical number for the picture', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 5);
    expect(speedOf(s, B, s.vehicles[0]!)).toBe(B.column.speed);
    expect(s.vehicles.map(tacticalNumberOf).slice(0, 3)).toEqual([101, 102, 103]);
    runFor(s, B, route.length / B.column.speed + 30);
    expect(speedOf(s, B, s.vehicles[0]!)).toBe(0);
  });
  it('plays the same battle for the same seed', () => {
    const play = (seed: number) => {
      const s = newBattle([route], B, seed);
      runFor(s, B, 30);
      orderStrike(s, A, W, { x: 2800, y: 0 }, { x: 2600, y: 0 });
      runFor(s, B, 30);
      return JSON.stringify({ k: s.kills, v: s.vehicles, b: s.bursts, h: s.hold });
    };
    expect(play(7)).toBe(play(7));
  });
});
