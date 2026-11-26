import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, orderStrike, step, type Balance } from '../src/rules/battle';
import { frameSteps, newClock } from '../src/rules/clock';
import { routeOf } from '../src/rules/road';

// A video game: a combined strike is several orders given while paused (the owner, 2026-11-26: "queue while paused",
// no new control). The rules start an order at once; the clock paused steps nothing, so every order given in the pause
// starts in the same instant, and each flies and lands as it would alone.
const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: { start: ['hog', 'hog', 'light', 'heavy'] } };
const route = routeOf([[3000, 0], [0, 0]]);

describe('orders given while paused', () => {
  it('all start in the same instant on the unpause, each landing after its own lag', () => {
    const s = newBattle([route], B, 1), clock = newClock();
    for (let k = 0; k < 30 * 50; k++) step(s, B);
    clock.isPaused = true;
    const at = s.time, [one, two, light, heavy] = s.fleet;
    // Four orders while paused, a frame's worth of time passing between each: the clock steps nothing.
    const orders = [[one!, { x: 1500, y: 0 }], [two!, { x: 1500, y: 300 }], [light!, { x: 1200, y: 0 }], [heavy!, { x: 1800, y: 0 }]] as const;
    for (const [a, p] of orders) {
      for (let k = frameSteps(clock, 0.5); k > 0; k--) step(s, B);
      expect(orderStrike(s, a, a.weapons.find(w => !w.guided)!, p, { x: p.x + 80, y: p.y })).toBe(true);
    }
    expect(s.time).toBe(at);
    expect(s.flights.map(f => f.t0)).toEqual([at, at]);
    s.strikes.forEach((k, n) => expect(k.at - at).toBeCloseTo(orders[n]![0].weapons.find(w => !w.guided)!.toImpact, 6));
    // Unpaused: they run together; every strike lands.
    clock.isPaused = false;
    const bursts = s.bursts.length;
    for (let t = 0; t < 20; t += 0.25) for (let k = frameSteps(clock, 0.25); k > 0; k--) step(s, B);
    expect(s.strikes).toHaveLength(0);
    expect(s.bursts.length).toBeGreaterThan(bursts);
  });
});
