import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, orderStrike, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

const B = balance as Balance;
const route = routeOf([[0, 0], [0, 2000], [1500, 3000]]);
const run = (s: ReturnType<typeof newBattle>, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, B); };

describe('step A\'s battle', () => {
  it('sends a column down the road that drives at its speed', () => {
    const s = newBattle(route, B, 1);
    run(s, B.column.firstAt + 10);
    expect(s.vehicles.length).toBe(B.column.vehicles);
    expect(s.vehicles[0]!.along).toBeCloseTo(10 * B.column.speed, 0);
  });
  it('knocks out vehicles where a strike led onto the column lands', () => {
    const s = newBattle(route, B, 1);
    run(s, B.column.firstAt + 20);
    const lead = s.vehicles[0]!, ahead = lead.along + B.column.speed * B.asset.toImpact - 3 * B.column.gap;
    const s2 = { ...s, vehicles: s.vehicles.map(v => ({ ...v })) };
    // Drawn along the road ahead of the column, about 300 m.
    const a = vehiclePlace(s2, { ...lead, along: ahead - 150 }), z = vehiclePlace(s2, { ...lead, along: ahead + 150 });
    expect(orderStrike(s2, B, a, z)).toBe(true);
    expect(orderStrike(s2, B, a, z)).toBe(false);
    run(s2, B.asset.toImpact + 1);
    expect(s2.kills).toBeGreaterThan(2);
  });
  it('plays the same battle for the same seed', () => {
    const play = (seed: number) => {
      const s = newBattle(route, B, seed);
      run(s, 30);
      orderStrike(s, B, { x: 0, y: 300 }, { x: 0, y: 600 });
      run(s, 30);
      return JSON.stringify({ k: s.kills, v: s.vehicles, b: s.bursts });
    };
    expect(play(7)).toBe(play(7));
  });
});
