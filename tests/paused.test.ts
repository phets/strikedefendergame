/**
 * The video game's tests: orders given while paused (src/rules/state.ts, step.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { forecastFlights } from '../src/rules/forecast';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { frameSteps, newClock } from '../src/rules/clock';
import { runFor, straightRoute } from './support/battle';

// A video game: a combined strike is several orders given while paused (the owner, 2026-11-26: "queue while paused",
// no new control). The rules start an order at once; the clock paused steps nothing, so every order given in the pause
// starts in the same instant, and each flies and lands as it would alone.
const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: { start: ['hog', 'hog', 'light', 'heavy'] } };
const route = straightRoute(3000);

describe('orders given while paused', () => {
  it('all start in the same instant on the unpause, each landing after its own lag', () => {
    const s = newBattle([route], B, 1), clock = newClock();
    runFor(s, B, 30);
    clock.isPaused = true;
    const at = s.time, [one, two, light, heavy] = s.fleet;
    // Four orders while paused, a frame's worth of time passing between each: the clock steps nothing.
    const orders = [[one!, { x: 1500, y: 0 }], [two!, { x: 1500, y: 300 }], [light!, { x: 1200, y: 0 }], [heavy!, { x: 1800, y: 0 }]] as const;
    for (const [a, p] of orders) {
      for (let k = frameSteps(clock, 0.5); k > 0; k--) stepBattle(s, B);
      expect(orderStrike(s, a, a.weapon, p, { x: p.x + 80, y: p.y })).toBe(true);
    }
    expect(s.time).toBe(at);
    expect(s.flights.map(f => f.t0)).toEqual([at, at]);
    s.strikes.forEach((k, n) => expect(k.at - at).toBeCloseTo(orders[n]![0].weapon.toImpact, 6));
    // Unpaused: they run together; every strike lands.
    clock.isPaused = false;
    const bursts = s.bursts.length;
    for (let t = 0; t < 20; t += 0.25) for (let k = frameSteps(clock, 0.25); k > 0; k--) stepBattle(s, B);
    expect(s.strikes).toHaveLength(0);
    expect(s.bursts.length).toBeGreaterThan(bursts);
  });
  it('shows each queued pass what it will cost, the warning what happens, the orders sharing the guns’ fire', () => {
    const b: Balance = { ...B, column: { ...B.column, types: ['zsu234', 't72'], firstAt: 0, every: 1e9 }, position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 } };
    const s = newBattle([straightRoute(300)], b, 1);
    runFor(s, b, 60);
    const [one, two] = s.fleet, at = vehiclePlace(s, s.vehicles[0]!);
    // Two HOGs queued in one pause, both strafing past the gun: each pass's warning is its own, in the plan.
    expect(orderStrike(s, one!, one!.weapon, { x: at.x + 100, y: at.y }, { x: at.x + 300, y: at.y })).toBe(true);
    expect(orderStrike(s, two!, two!.weapon, { x: at.x + 100, y: at.y + 40 }, { x: at.x + 300, y: at.y + 40 })).toBe(true);
    const shown = forecastFlights(s, b), before = [one!, two!].map(a => s.airHp[a.id]!);
    expect(shown.map(f => f.flight.asset)).toEqual([one!.id, two!.id]);
    runFor(s, b, 60);
    shown.forEach((f, k) => expect(f.loss, f.flight.asset).toBeCloseTo(before[k]! - Math.max(0, s.airHp[f.flight.asset]!), 6));
    expect(shown.some(f => f.loss > 0)).toBe(true);
  });
});
