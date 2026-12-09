/**
 * The rules the upgrade nodes need (a video game's rules; the owner's answers of 2026-11-30): a guided call that picks
 * several vehicles, one press each, then flies (R1); an aircraft that takes only a share of the guns' damage (R2, the
 * PIG's guns path); a radar-hunting missile that may take any vehicle at full damage (R3, the WEASEL's multi-role
 * path; at half damage off air defence on its first node, `share`); and a node setting a word on a row (`only`),
 * not just a number.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { picksOf, pickedTargets } from '../src/rules/refusal';
import { stepBattle } from '../src/rules/step';
import { vehiclePlace } from '../src/rules/vehicles';
import type { AssetSpec, Balance } from '../src/rules/spec';
import { catchOf } from '../src/rules/catch';
import { routeOf } from '../src/rules/road';
import { setIn } from '../src/rules/upgrade';
import { runFor } from './support/battle';

const SHIPPED = balance as unknown as Balance;
/** One road east to west, a column of `types`, nothing of ours on the ground. */
const tableOf = (types: string[], assets = SHIPPED.assets): Balance => ({
  ...SHIPPED, assets, waves: undefined, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 200, hold: 1e9, drain: 0 }, entries: [[4000, 0]],
  column: { ...SHIPPED.column, types },
});
const route = routeOf([[4000, 0], [2000, 400], [0, 0]]);
const row = (id: string) => SHIPPED.assets.find(a => a.id === id)!;
/** Row `id` with the figures `set` laid over it, as a tree node lays them. */
const withSet = (id: string, set: Record<string, number | string>): AssetSpec => Object.entries(set).reduce((r, [p, v]) => setIn(r, p, v), row(id));
const swap = (a: AssetSpec) => SHIPPED.assets.map(q => (q.id === a.id ? a : q));

describe('the upgrade nodes’ rules', () => {
  it('R1: a call that picks two takes two presses, one vehicle each, one pass, both rounds spent', () => {
    const viper = withSet('viper', { 'weapon.picks': 2 }), B = tableOf(['t72', 't72', 't72', 't72'], swap(viper));
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 3 * B.column.every / 4 + 40);
    const [v1, , v3] = s.vehicles, p1 = vehiclePlace(s, v1!), p3 = vehiclePlace(s, v3!);
    const a = s.fleet.find(q => q.id === 'viper') ?? viper;
    expect(picksOf(s, a, a.weapon)).toBe(2);
    expect(pickedTargets(s, a.weapon, [p1, p3]).map(v => v?.id)).toEqual([v1!.id, v3!.id]);
    expect(catchOf(s, a, a.weapon, p1, p1, [p3]).caught.sort()).toEqual([v1!.id, v3!.id].sort());
    // Three presses for a weapon that picks two: refused, nothing spent.
    expect(orderStrike(s, a, a.weapon, p1, p1, [p3, p3])).toBe(false);
    const flights = s.flights.length;
    expect(orderStrike(s, a, a.weapon, p1, p1, [p3])).toBe(true);
    expect(s.flights.length).toBe(flights + 1);
    expect(s.missiles.map(m => m.target)).toEqual([v1!.id, v3!.id]);
    expect(s.rounds[a.id]![a.weapon.id]).toBe(0);
  });

  it('R1: one round left picks one; a weapon that picks one, or is not guided, refuses further presses', () => {
    const viper = withSet('viper', { 'weapon.picks': 2, 'weapon.rounds': 1 }), B = tableOf(['t72', 't72'], swap(viper));
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 40);
    const p = vehiclePlace(s, s.vehicles[0]!);
    expect(picksOf(s, viper, viper.weapon)).toBe(1);
    expect(orderStrike(s, viper, viper.weapon, p, p, [p])).toBe(false);
    const plain = row('viper'), hog = row('hog');
    expect(picksOf(s, plain, plain.weapon)).toBe(1);
    expect(picksOf(s, hog, hog.weapon)).toBe(1);
    expect(orderStrike(s, hog, hog.weapon, p, p, [p])).toBe(false);
  });

  it('R2: an aircraft with a gun share of one half loses half the guns’ damage', () => {
    const lossWith = (share: number) => {
      // Hit points no gun can take, so both passes fly the whole way and only the share differs.
      const pig = withSet('pig', { 'pass.gunShare': share, 'pass.hp': 1e6 }), B = tableOf(['zsu234', 'zsu234', 'zsu234'], swap(pig));
      const s = newBattle([route], B, 1);
      runFor(s, B, B.column.firstAt + 40);
      const lead = s.vehicles[0]!, p = vehiclePlace(s, lead), q = vehiclePlace(s, { ...lead, along: lead.along + 120 });
      expect(orderStrike(s, pig, pig.weapon, p, q)).toBe(true);
      runFor(s, B, 60);
      return 1e6 - s.airHp[pig.id]!;
    };
    const full = lossWith(1);
    expect(full).toBeGreaterThan(10);
    expect(lossWith(0.5)).toBeCloseTo(full / 2, 6);
  });

  it('R3: the radar-hunting missile set to take any vehicle takes the nearest at full damage', () => {
    const B0 = tableOf(['t72', 't72']), s0 = newBattle([route], B0, 1);
    runFor(s0, B0, B0.column.firstAt + 40);
    const p = vehiclePlace(s0, s0.vehicles[0]!), weasel = row('weasel');
    // As shipped it takes only air defence: none here, refused.
    expect(pickedTargets(s0, weasel.weapon, [p])).toEqual([null]);
    expect(orderStrike(s0, weasel, weasel.weapon, p, p)).toBe(false);
    const multi = withSet('weasel', { 'weapon.guided.only': 'any' }), B = tableOf(['t72', 't72'], swap(multi));
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 40);
    const v = s.vehicles[0]!, hp = v.hp;
    expect(orderStrike(s, multi, multi.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
    while (s.missiles.length) stepBattle(s, B);
    expect(hp - Math.max(0, s.vehicles.find(q => q.id === v.id)!.hp)).toBe(Math.min(hp, multi.weapon.damage));
  });

  it('R3: on path A’s first node it takes a vehicle that is not air defence at half damage, air defence at full', () => {
    const half = withSet('weasel', { 'weapon.guided.only': 'any', 'weapon.guided.share': 0.5 });
    const lossOf = (type: string) => {
      // Hit points no hit takes whole, so half and full damage differ.
      // (The side-hit rule off, src/rules/armour.ts: the share alone measured, whichever side the missile strikes.)
      const B0 = tableOf([type, type], swap(half)), B = { ...B0, armour: undefined, types: { ...B0.types, [type]: { ...B0.types[type]!, hp: 1000 } } };
      const s = newBattle([route], B, 1);
      runFor(s, B, B.column.firstAt + 40);
      const v = s.vehicles[0]!, hp = v.hp;
      expect(orderStrike(s, half, half.weapon, vehiclePlace(s, v), vehiclePlace(s, v))).toBe(true);
      while (s.missiles.length) stepBattle(s, B);
      return hp - Math.max(0, s.vehicles.find(q => q.id === v.id)!.hp);
    };
    expect(lossOf('t72')).toBe(half.weapon.damage / 2);
    expect(lossOf('zsu234')).toBe(half.weapon.damage);
  });

  it('a node may set a word where the row has one, never a number for a word or a figure the row lacks', () => {
    expect(withSet('weasel', { 'weapon.guided.only': 'any' }).weapon.guided!.only).toBe('any');
    expect(() => withSet('weasel', { 'weapon.guided.only': 1 })).toThrow();
    expect(() => withSet('hog', { 'weapon.rounds': 'many' })).toThrow();
    expect(() => withSet('hog', { 'pass.gunShare': 0.5 })).toThrow();
  });
});
