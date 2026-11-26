import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightAt } from '../src/rules/air';
import { forecastPass, guidedTarget, newBattle, orderStrike, shopOf, step, vehiclePlace, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

// A video game's rules: the roster, one aircraft one weapon (the owner, 2026-11-26), each told apart by what can
// engage it and what it can take. The anti-aircraft parked at the origin at the end of a short road.
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[]): Balance => ({ ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 5000, y: 5000, radius: 10, hold: 1e9, drain: 0 } });
const route = routeOf([[300, 0], [0, 0]]);
const parked = (b: Balance) => { const s = newBattle([route], b, 1); for (let k = 0; k < 60 * 50; k++) step(s, b); return s; };
/** Asset `id`'s pass over the parked column, east-bound, its weapon's press 100 m past the origin: its hit points lost. */
const lossOver = (types: string[], id: string) => {
  const b = withColumn(types), s = parked(b), a = b.assets.find(q => q.id === id)!, before = s.airHp[id]!;
  expect(orderStrike(s, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 })).toBe(true);
  for (let k = 0; k < 60 * 50; k++) step(s, b);
  return before - Math.max(0, s.airHp[id]!);
};

describe('the roster', () => {
  it('has one weapon a type, every type sold at its own price', () => {
    for (const a of SHIPPED.assets) {
      expect(a.weapon, a.id).toBeDefined();
      expect(a.price, a.id).toBeGreaterThan(0);
    }
    expect(shopOf(SHIPPED).map(i => i.asset)).toEqual(SHIPPED.assets.map(a => a.id));
  });
  it('the PIG flies under the missile launchers: the gun hits it, the SA-9 never does', () => {
    expect(lossOver(['zsu234'], 'pig')).toBeGreaterThan(0);
    expect(lossOver(['sa9'], 'pig')).toBe(0);
  });
  it('the BUFF flies over the guns: the SA-9 hits it, the gun never does', () => {
    expect(lossOver(['zsu234'], 'buff')).toBe(0);
    expect(lossOver(['sa9'], 'buff')).toBeGreaterThan(0);
  });
  it('the WEASEL’s AGM-88 takes only anti-aircraft, from beyond the launcher’s reach', () => {
    const b = withColumn(['t72', 't72', 't72', 'sa9']), s = parked(b), weasel = b.assets.find(a => a.id === 'weasel')!;
    const tank = s.vehicles.find(v => v.type === 't72')!, sa9 = s.vehicles.find(v => v.type === 'sa9')!;
    // Pressed right on a tank: it takes the SA-9.
    const onTank = vehiclePlace(s, tank);
    expect(guidedTarget(s, onTank, weasel.weapon)?.id).toBe(sa9.id);
    expect(orderStrike(s, weasel, weasel.weapon, onTank, { x: onTank.x + 100, y: onTank.y })).toBe(true);
    const f = s.flights[0]!, at = vehiclePlace(s, sa9), reach = b.types.sa9!.aa!.range;
    let nearest = Infinity;
    for (let t = f.t0; t <= f.endAt; t += 0.1) { const p = flightAt(f, t); nearest = Math.min(nearest, Math.hypot(p.x - at.x, p.y - at.y)); }
    expect(nearest).toBeGreaterThan(reach);
    for (let k = 0; k < 30 * 50; k++) step(s, b);
    expect(sa9.hp).toBe(0);
    expect(s.airHp.weasel).toBe(weasel.pass!.hp);
    // With no anti-aircraft running, it has nothing to take.
    const plain = parked(withColumn(['t72']));
    expect(guidedTarget(plain, { x: 0, y: 0 }, weasel.weapon)).toBeNull();
    expect(orderStrike(plain, weasel, weasel.weapon, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(false);
  });
  it('the warning is what happens, for every aircraft over gun and launcher', () => {
    for (const a of SHIPPED.assets.filter(q => q.pass)) {
      const b = withColumn(['zsu234', 'sa9']), s = parked(b), before = s.airHp[a.id]!;
      const f = forecastPass(s, b, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 })!;
      orderStrike(s, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 });
      for (let k = 0; k < 60 * 50; k++) step(s, b);
      expect(f.loss, a.id).toBeCloseTo(before - Math.max(0, s.airHp[a.id]!), 6);
    }
  });
});
