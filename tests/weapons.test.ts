/**
 * The video game's tests: the weapons per aircraft (src/rules/state.ts, step.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightAt } from '../src/rules/air';
import { forecastPass } from '../src/rules/forecast';
import { isReady } from '../src/rules/refusal';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { vehiclePlace } from '../src/rules/vehicles';
import { chargeGapOf, chargesOf, type Balance } from '../src/rules/spec';
import { runFor, straightRoute } from './support/battle';

// A video game's rules: an aircraft's weapons, rounds and guided missiles.
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[], route = straightRoute(300)) => ({ b: { ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 } } as Balance, route });
// The Maverick's aircraft: the VIPER (F-16), its one weapon the AGM-65.
const viper = (b: Balance) => b.assets.find(a => a.id === 'viper')!;
const agm65 = (b: Balance) => viper(b).weapon;

describe('weapons per aircraft', () => {
  it('spends one charge a pass, waits its charge gap between, and cools down once its charges are spent', () => {
    const { b, route } = withColumn(['t72', 't72', 't72']), s = newBattle([route], b, 1), a = viper(b), missile = agm65(b);
    runFor(s, b, 40);
    expect(orderStrike(s, a, missile, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    expect(s.rounds.viper!.agm65).toBe(chargesOf(a) - 1);
    // In its charge gap: not ready again until the gap is over.
    expect(isReady(s, a)).toBe(false);
    runFor(s, b, chargeGapOf(a) + 0.1);
    expect(orderStrike(s, a, missile, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    runFor(s, b, chargeGapOf(a) + 0.1);
    expect(s.rounds.viper!.agm65).toBe(0);
    expect(isReady(s, a, missile)).toBe(false);
    runFor(s, b, a.cooldown);
    expect(s.rounds.viper).toEqual({ agm65: chargesOf(a) });
  });
  it('a guided missile follows a moving vehicle and knocks it out, a press on empty ground taking the nearest', () => {
    const { b } = withColumn(['t72']), route = straightRoute(2500), s = newBattle([route], b, 1);
    runFor(s, b, 20);
    const v = s.vehicles[0]!, before = vehiclePlace(s, v);
    // Pressed 300 m off it, on empty ground.
    expect(orderStrike(s, viper(b), agm65(b), { x: before.x, y: before.y + 300 }, { x: before.x, y: before.y + 300 })).toBe(true);
    expect(s.missiles[0]!.target).toBe(v.id);
    runFor(s, b, 20);
    expect(v.hp).toBe(0);
    expect(Math.hypot(vehiclePlace(s, v).x - before.x, vehiclePlace(s, v).y - before.y)).toBeGreaterThan(50);
  });
  it('launches from stand-off: outside the gun’s reach, not outside the missile launcher’s', () => {
    for (const [types, outOfReach] of [[['zsu234'], true], [['sa9'], false]] as const) {
      const { b, route } = withColumn([...types]), s = newBattle([route], b, 1);
      runFor(s, b, 60);
      const aa = b.types[types[0]]!.aa!, at = vehiclePlace(s, s.vehicles[0]!), before = s.airHp.viper!;
      orderStrike(s, viper(b), agm65(b), { x: at.x, y: at.y }, { x: at.x + 100, y: at.y });
      const f = s.flights[0]!;
      let nearest = Infinity;
      for (let t = f.t0; t <= f.endAt; t += 0.1) { const p = flightAt(f, t); nearest = Math.min(nearest, Math.hypot(p.x - at.x, p.y - at.y)); }
      expect(nearest > aa.range, `${types[0]}: nearest ${nearest.toFixed(0)} m, reach ${aa.range}`).toBe(outOfReach);
      runFor(s, b, 20);
      if (outOfReach) expect(s.airHp.viper).toBe(before);
      expect(s.vehicles[0]!.hp, `${types[0]} knocked out by one missile`).toBe(0);
    }
  });
  it('gun by missile from the side away from the SA-9 costs nothing; from the SA-9’s side it costs', () => {
    // The gun parked at the origin, the SA-9 about 750 m east of it on the same road, tanks between.
    const { b: shipped } = withColumn(['zsu234', ...Array(20).fill('t72'), 'sa9'], straightRoute(4000));
    // The gap pinned (the vehicles park at the road's end half a gap apart): the SA-9 about 735 m behind the gun.
    const b: Balance = { ...shipped, column: { ...shipped.column, gap: 70 } };
    const cost = (approach: { x: number; y: number }) => {
      const s = newBattle([straightRoute(4000)], b, 1);
      runFor(s, b, 400);
      const gun = s.vehicles[0]!, at = vehiclePlace(s, gun), before = s.airHp.viper!;
      expect(orderStrike(s, viper(b), agm65(b), at, { x: at.x + approach.x, y: at.y + approach.y })).toBe(true);
      runFor(s, b, 20);
      expect(gun.hp).toBe(0);
      return before - Math.max(0, s.airHp.viper!);
    };
    // The drag sets the approach: from the west (flying east) it launches 1,200 m west of the gun, far from the SA-9.
    expect(cost({ x: 100, y: 0 })).toBe(0);
    expect(cost({ x: -100, y: 0 })).toBeGreaterThan(0);
  });
  it('the warning is what happens for a missile pass too', () => {
    const { b, route } = withColumn(['sa9', 'zsu234']), s = newBattle([route], b, 1);
    runFor(s, b, 60);
    const at = vehiclePlace(s, s.vehicles[0]!), before = s.airHp.viper!;
    const f = forecastPass(s, b, viper(b), agm65(b), at, { x: at.x + 100, y: at.y })!;
    orderStrike(s, viper(b), agm65(b), at, { x: at.x + 100, y: at.y });
    runFor(s, b, 30);
    expect(f.target).toBe(s.vehicles[0]!.id);
    expect(f.loss).toBeCloseTo(before - Math.max(0, s.airHp.viper!), 6);
  });
});
