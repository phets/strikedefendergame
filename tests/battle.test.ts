import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { isLost, newBattle, orderStrike, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

// A video game's rules, tested on a small made-up road: east to west into the position at the origin.
const B: Balance = { ...(balance as unknown as Balance), position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const A = B.assets[0]!;
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);
const run = (s: ReturnType<typeof newBattle>, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, B); };

describe('the battle', () => {
  it('sends a column down the road at its speed', () => {
    const s = newBattle([route], B, 1);
    run(s, B.column.firstAt + 10);
    expect(s.vehicles.length).toBe(B.column.vehicles);
    expect(s.vehicles[0]!.along).toBeCloseTo(10 * B.column.speed, 0);
  });
  it('knocks out vehicles where a strike drawn over the column lands', () => {
    const s = newBattle([route], B, 1);
    run(s, B.column.firstAt + 20);
    const lead = s.vehicles[0]!, ahead = lead.along + B.column.speed * A.toImpact - 3 * B.column.gap;
    const a = vehiclePlace(s, { ...lead, along: ahead - 150 }), z = vehiclePlace(s, { ...lead, along: ahead + 150 });
    expect(orderStrike(s, A, a, z)).toBe(true);
    expect(orderStrike(s, A, a, z)).toBe(false);
    run(s, A.toImpact + 1);
    expect(s.kills).toBeGreaterThan(2);
  });
  it('loses the position when the enemy sits in it long enough, and sends no more columns then', () => {
    const s = newBattle([route], B, 1);
    run(s, route.length / B.column.speed + 60);
    expect(s.inside).toBeGreaterThan(0);
    expect(isLost(s)).toBe(true);
    const sent = s.sent;
    run(s, B.column.every * 2);
    expect(s.sent).toBe(sent);
    expect(orderStrike(s, A, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(false);
  });
  it('plays the same battle for the same seed', () => {
    const play = (seed: number) => {
      const s = newBattle([route], B, seed);
      run(s, 30);
      orderStrike(s, A, { x: 2800, y: 0 }, { x: 2600, y: 0 });
      run(s, 30);
      return JSON.stringify({ k: s.kills, v: s.vehicles, b: s.bursts, h: s.hold });
    };
    expect(play(7)).toBe(play(7));
  });
});
