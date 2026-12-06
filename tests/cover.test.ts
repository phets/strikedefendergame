/**
 * Forest cover (a video game's rules; P5 of the Harz design, on with `column.cover`, as shipped): a call that picks a
 * vehicle can't pick one under trees: pressed nearest one, it is refused and nothing is fired, never handed to another
 * in the open (the owner, 2026-12-02: "Refuse, fire nothing"); a pattern's hits land on it as anywhere; with the table's
 * cover unset nothing changes.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { guidedTarget, refusingVehicle } from '../src/rules/refusal';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { vehiclePlace } from '../src/rules/vehicles';
import type { Balance } from '../src/rules/spec';
import { coveredShare, isCovered, withCover } from '../src/rules/cover';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
/** A road 4 km west from x = 4000, under trees between x = 1500 and x = 2500. */
const road = straightRoute(4000);
const wood = (x: number) => x > 1500 && x < 2500;
const tableOf = (cover: boolean): Balance => ({
  ...SHIPPED, waves: undefined, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  column: { ...SHIPPED.column, types: ['t72', 't72', 't72', 't72', 't72', 't72'], firstAt: 0, every: 1e9, cover },
});
/** A battle whose column's lead is in the wood and its tail still in the open. */
const battleOf = (cover: boolean) => {
  const b = tableOf(cover), s = newBattle([withCover(road, wood)], b, 1);
  runFor(s, b, 1620 / b.column.speed);
  return { b, s };
};

describe('forest cover', () => {
  it('marks the legs under trees, and how much of a road they are', () => {
    const r = withCover(road, wood);
    expect(isCovered(r, 2000)).toBe(true);
    expect(isCovered(r, 500)).toBe(false);
    expect(isCovered(r, 3000)).toBe(false);
    expect(coveredShare(r)).toBeCloseTo(0.25, 1);
    expect(isCovered(road, 2000)).toBe(false);
  });

  it('a guided call pressed on a vehicle under trees is refused, nothing fired, though others stand in the open', () => {
    const { s } = battleOf(true), r = s.routes[0]!;
    const under = s.vehicles.find(v => isCovered(r, v.along))!, open = s.vehicles.filter(v => v.along >= 0 && !isCovered(r, v.along));
    expect(under).toBeDefined();
    expect(open.length).toBeGreaterThan(0);
    expect(guidedTarget(s, vehiclePlace(s, under))).toBeNull();
    const cobra = s.fleet.find(a => a.id === 'cobra')!, before = s.rounds.cobra!.tow!;
    expect(orderStrike(s, cobra, cobra.weapon, vehiclePlace(s, under), vehiclePlace(s, under))).toBe(false);
    expect(s.rounds.cobra!.tow).toBe(before);
    // Pressed on one in the open, it takes that one.
    expect(guidedTarget(s, vehiclePlace(s, open[0]!))).toBe(open[0]);
  });

  it('the VIPER’s missile pressed on a vehicle under trees is refused too', () => {
    const { s } = battleOf(true), r = s.routes[0]!, under = s.vehicles.find(v => isCovered(r, v.along))!;
    const viper = s.fleet.find(a => a.id === 'viper')!, before = s.rounds.viper!.agm65!;
    expect(orderStrike(s, viper, viper.weapon, vehiclePlace(s, under), vehiclePlace(s, under))).toBe(false);
    expect(s.rounds.viper!.agm65).toBe(before);
  });

  it('a pattern lands on vehicles under trees as anywhere', () => {
    const { b, s } = battleOf(true), r = s.routes[0]!, under = s.vehicles.find(v => isCovered(r, v.along))!;
    const heavy = s.fleet.find(a => a.id === 'heavy')!, at = vehiclePlace(s, under);
    expect(orderStrike(s, heavy, heavy.weapon, at, at)).toBe(true);
    const hp = s.vehicles.filter(v => isCovered(r, v.along)).reduce((n, v) => n + v.hp, 0);
    runFor(s, b, heavy.weapon.toImpact + 1);
    expect(s.vehicles.filter(v => isCovered(r, v.along) || v.hp < 100).reduce((n, v) => n + v.hp, 0)).toBeLessThan(hp);
  });

  it('names the vehicle under trees that refuses a call that picks one (its mark and sound), and none for a pattern', () => {
    const { s } = battleOf(true), r = s.routes[0]!, under = s.vehicles.find(v => isCovered(r, v.along))!, at = vehiclePlace(s, under);
    const open = s.vehicles.find(v => v.along >= 0 && !isCovered(r, v.along))!;
    const weaponOf = (id: string) => s.fleet.find(a => a.id === id)!.weapon;
    expect(refusingVehicle(s, at, weaponOf('cobra'))).toBe(under);
    expect(refusingVehicle(s, at, weaponOf('viper'))).toBe(under);
    expect(refusingVehicle(s, at, weaponOf('heavy'))).toBeNull();
    expect(refusingVehicle(s, vehiclePlace(s, open), weaponOf('viper'))).toBeNull();
  });

  it('with the table’s cover unset, a vehicle under trees is picked as before', () => {
    const { s } = battleOf(false), r = s.routes[0]!, under = s.vehicles.find(v => isCovered(r, v.along))!;
    expect(guidedTarget(s, vehiclePlace(s, under))).toBe(under);
  });
});
