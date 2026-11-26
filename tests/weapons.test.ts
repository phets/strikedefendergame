import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightAt } from '../src/rules/air';
import { forecastPass, isReady, newBattle, orderStrike, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

// A video game's rules: an aircraft's weapons, rounds and guided missiles.
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[], route = routeOf([[300, 0], [0, 0]])) => ({ b: { ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 } } as Balance, route });
// The Maverick's aircraft: the VIPER (F-16), its one weapon the AGM-65.
const viper = (b: Balance) => b.assets.find(a => a.id === 'viper')!;
const agm65 = (b: Balance) => viper(b).weapon;
const steps = (s: ReturnType<typeof newBattle>, b: Balance, seconds: number) => { for (let k = 0; k < seconds * 50; k++) step(s, b); };

describe('weapons per aircraft', () => {
  it('spends one round a pass, turns between passes, and rearms once its weapon is empty', () => {
    const { b, route } = withColumn(['t72', 't72', 't72']), s = newBattle([route], b, 1), a = viper(b), missile = agm65(b);
    steps(s, b, 40);
    expect(orderStrike(s, a, missile, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    expect(s.rounds.viper!.agm65).toBe(missile.rounds - 1);
    // Turning: not ready again until its turn is over.
    expect(isReady(s, a)).toBe(false);
    steps(s, b, a.turn + 0.1);
    expect(orderStrike(s, a, missile, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    steps(s, b, a.turn + 0.1);
    expect(s.rounds.viper!.agm65).toBe(0);
    expect(isReady(s, a, missile)).toBe(false);
    steps(s, b, a.rearm + 30);
    expect(s.rounds.viper).toEqual({ agm65: missile.rounds });
  });
  it('a guided missile follows a moving vehicle and knocks it out, a press on empty ground taking the nearest', () => {
    const { b } = withColumn(['t72']), route = routeOf([[2500, 0], [0, 0]]), s = newBattle([route], b, 1);
    steps(s, b, 20);
    const v = s.vehicles[0]!, before = vehiclePlace(s, v);
    // Pressed 300 m off it, on empty ground.
    expect(orderStrike(s, viper(b), agm65(b), { x: before.x, y: before.y + 300 }, { x: before.x, y: before.y + 300 })).toBe(true);
    expect(s.missiles[0]!.target).toBe(v.id);
    steps(s, b, 20);
    expect(v.hp).toBe(0);
    expect(Math.hypot(vehiclePlace(s, v).x - before.x, vehiclePlace(s, v).y - before.y)).toBeGreaterThan(50);
  });
  it('launches from stand-off: outside the gun’s reach, not outside the missile launcher’s', () => {
    for (const [types, outOfReach] of [[['zsu234'], true], [['sa9'], false]] as const) {
      const { b, route } = withColumn([...types]), s = newBattle([route], b, 1);
      steps(s, b, 60);
      const aa = b.types[types[0]]!.aa!, at = vehiclePlace(s, s.vehicles[0]!), before = s.airHp.viper!;
      orderStrike(s, viper(b), agm65(b), { x: at.x, y: at.y }, { x: at.x + 100, y: at.y });
      const f = s.flights[0]!;
      let nearest = Infinity;
      for (let t = f.t0; t <= f.endAt; t += 0.1) { const p = flightAt(f, t); nearest = Math.min(nearest, Math.hypot(p.x - at.x, p.y - at.y)); }
      expect(nearest > aa.range, `${types[0]}: nearest ${nearest.toFixed(0)} m, reach ${aa.range}`).toBe(outOfReach);
      steps(s, b, 20);
      if (outOfReach) expect(s.airHp.viper).toBe(before);
      expect(s.vehicles[0]!.hp, `${types[0]} knocked out by one missile`).toBe(0);
    }
  });
  it('gun by missile from the side away from the SA-9 costs nothing; from the SA-9’s side it costs', () => {
    // The gun parked at the origin, the SA-9 about 1,050 m east of it on the same road, tanks between.
    const { b: shipped } = withColumn(['zsu234', ...Array(20).fill('t72'), 'sa9'], routeOf([[4000, 0], [0, 0]]));
    // The gap pinned (the vehicles park at the road's end half a gap apart): the SA-9 about 1,050 m behind the gun,
    // beyond reach of the aircraft through its break after a 950 m stand-off launch.
    const b: Balance = { ...shipped, column: { ...shipped.column, gap: 100 } };
    const cost = (approach: { x: number; y: number }) => {
      const s = newBattle([routeOf([[4000, 0], [0, 0]])], b, 1);
      steps(s, b, 400);
      const gun = s.vehicles[0]!, at = vehiclePlace(s, gun), before = s.airHp.viper!;
      expect(orderStrike(s, viper(b), agm65(b), at, { x: at.x + approach.x, y: at.y + approach.y })).toBe(true);
      steps(s, b, 20);
      expect(gun.hp).toBe(0);
      return before - Math.max(0, s.airHp.viper!);
    };
    // The drag sets the approach: from the west (flying east) it launches 950 m west of the gun, far from the SA-9.
    expect(cost({ x: 100, y: 0 })).toBe(0);
    expect(cost({ x: -100, y: 0 })).toBeGreaterThan(0);
  });
  it('the warning is what happens for a missile pass too', () => {
    const { b, route } = withColumn(['sa9', 'zsu234']), s = newBattle([route], b, 1);
    steps(s, b, 60);
    const at = vehiclePlace(s, s.vehicles[0]!), before = s.airHp.viper!;
    const f = forecastPass(s, b, viper(b), agm65(b), at, { x: at.x + 100, y: at.y })!;
    orderStrike(s, viper(b), agm65(b), at, { x: at.x + 100, y: at.y });
    steps(s, b, 30);
    expect(f.target).toBe(s.vehicles[0]!.id);
    expect(f.loss).toBeCloseTo(before - Math.max(0, s.airHp.viper!), 6);
  });
});
