/**
 * The video game's tests: the roster (src/rules/state.ts, step.ts, air.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { flightAt } from '../src/rules/air';
import { buy, modelOf, shopOf } from '../src/rules/shop';
import { forecastPass } from '../src/rules/forecast';
import { guidedTarget } from '../src/rules/refusal';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { runFor, straightRoute } from './support/battle';

// A video game's rules: the roster, one aircraft one weapon (the owner, 2026-11-26), each told apart by what can
// engage it and what it can take. The anti-aircraft parked at the origin at the end of a short road.
const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
const withColumn = (types: string[]): Balance => ({ ...SHIPPED, column: { ...SHIPPED.column, types, firstAt: 0, every: 1e9 }, position: { x: 5000, y: 5000, radius: 10, hold: 1e9, drain: 0 } });
const route = straightRoute(300);
const parked = (b: Balance) => { const s = newBattle([route], b, 1); runFor(s, b, 60); return s; };
/** Asset `id`'s pass over the parked column, east-bound, its weapon's press 100 m past the origin: its hit points lost. */
const lossOver = (types: string[], id: string) => {
  const b = withColumn(types), s = parked(b), a = b.assets.find(q => q.id === id)!, before = s.airHp[id]!;
  expect(orderStrike(s, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 })).toBe(true);
  runFor(s, b, 60);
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
  it('names each aircraft’s 3D model, kept by its copies and by one shot down', () => {
    expect(SHIPPED.assets.filter(a => a.pass).map(a => a.model)).toEqual(['a10', 'f16', 'f111', 'b52', 'f4g', 'ah1', 'c130']);
    const s = newBattle([route], { ...SHIPPED, fleet: { start: ['viper', 'viper'] } }, 1);
    expect(s.fleet.map(a => modelOf(s, a.id))).toEqual(['f16', 'f16']);
    s.fleet = [];
    expect(modelOf(s, 'viper-2')).toBe('f16');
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
    runFor(s, b, 30);
    expect(sa9.hp).toBe(0);
    expect(s.airHp.weasel).toBe(weasel.pass!.hp);
    // With no anti-aircraft running, it has nothing to take.
    const plain = parked(withColumn(['t72']));
    expect(guidedTarget(plain, { x: 0, y: 0 }, weasel.weapon)).toBeNull();
    expect(orderStrike(plain, weasel, weasel.weapon, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(false);
  });
  it('the COBRA is seen only by a gun near its target, never by a launcher', () => {
    const cobraLoss = (types: string[], gap: number, from: 'west' | 'east') => {
      const shipped = withColumn(types), b: Balance = { ...shipped, column: { ...shipped.column, gap } };
      const s = newBattle([straightRoute(4000)], b, 1);
      runFor(s, b, 400);
      const a = b.assets.find(q => q.id === 'cobra')!, target = vehiclePlace(s, s.vehicles[0]!), before = s.airHp.cobra!;
      const dx = from === 'west' ? 100 : -100;
      expect(orderStrike(s, a, a.weapon, target, { x: target.x + dx, y: target.y })).toBe(true);
      runFor(s, b, 30);
      return before - Math.max(0, s.airHp.cobra!);
    };
    // A gun parked beside its target: hit. The same gun 2 km down the road, the Cobra coming from the other side: not.
    expect(cobraLoss(['t72', 'zsu234'], 45, 'west')).toBeGreaterThan(0);
    expect(cobraLoss(['t72', ...Array(20).fill('t72'), 'zsu234'], 200, 'west')).toBe(0);
    expect(cobraLoss(['t72', 'sa9'], 45, 'west')).toBe(0);
  });
  it('fills only its flight slots with aircraft, its batteries with artillery, and sells only the unlocked types', () => {
    const b: Balance = { ...SHIPPED, fleet: { start: [], slots: 2, batteries: 1, unlocked: ['hog', 'light'] } };
    const s = newBattle([route], b, 1);
    s.money = 1e6;
    expect(shopOf(b).map(i => i.asset)).toEqual(['hog', 'light']);
    expect(buy(s, 'buy-hog')).toBe(true);
    expect(buy(s, 'buy-hog')).toBe(true);
    expect(buy(s, 'buy-hog')).toBe(false);
    expect(buy(s, 'buy-light')).toBe(true);
    expect(buy(s, 'buy-light')).toBe(false);
    expect(buy(s, 'buy-viper')).toBe(false);
    // A slot freed by an aircraft lost can be filled again.
    runFor(s, b, 40);
    // (Shot down on a pass: it leaves the fleet, as tests/economy.test.ts has it.)
    const lost = s.fleet.find(a => a.pass)!;
    s.airHp[lost.id] = 0;
    s.flights.push({ id: 'fx', asset: lost.id, from: { x: 0, y: 0 }, heading: 0, speed: 100, height: 100, t0: s.time, releaseAt: s.time + 5, endAt: s.time + 50, side: 1 });
    stepBattle(s, b);
    expect(buy(s, 'buy-hog')).toBe(true);
  });
  it('keeps on each vehicle knocked out the order that did it, two strikes of one pause told apart', () => {
    const b = withColumn(['t72', 't72']), s = parked(b), [one, two] = s.vehicles, light = b.assets.find(a => a.id === 'light')!, heavy = b.assets.find(a => a.id === 'heavy')!;
    const p = vehiclePlace(s, one!), q = vehiclePlace(s, two!);
    expect(orderStrike(s, light, light.weapon, p, p)).toBe(true);
    expect(orderStrike(s, heavy, heavy.weapon, q, q)).toBe(true);
    const [k1, k2] = s.strikes.map(k => k.id);
    expect(k1).not.toBe(k2);
    runFor(s, b, 20);
    for (const v of s.vehicles.filter(w => w.hp <= 0)) expect([k1, k2]).toContain(v.by);
    expect(s.vehicles.some(v => v.hp <= 0)).toBe(true);
  });
  it('the warning is what happens, for every aircraft over gun and launcher', () => {
    for (const a of SHIPPED.assets.filter(q => q.pass)) {
      // (A row of houses under the line, so the C-130's drop may be released there: src/rules/ground.ts dropPlan.)
      const b = { ...withColumn(['zsu234', 'sa9']), spots: Array.from({ length: 16 }, (_, k) => ({ id: `h${k}`, x: 20 + k * 20, y: 0, heading: 0, kind: 'building' as const })) }, s = parked(b), before = s.airHp[a.id]!;
      const f = forecastPass(s, b, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 })!;
      orderStrike(s, a, a.weapon, { x: 100, y: 0 }, { x: 190, y: 0 });
      runFor(s, b, 60);
      expect(f.loss, a.id).toBeCloseTo(before - Math.max(0, s.airHp[a.id]!), 6);
    }
  });
});
