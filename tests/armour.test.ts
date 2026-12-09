/**
 * The video game's tests: the side-hit rule (src/rules/armour.ts): a direct hit (a gun's, a guided missile's) into a
 * vehicle's side or rear counts double, into its front as before; bombs and shells stay flat.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { comingFrom, hitSideOf, plannedSidesOf, sideShareOn } from '../src/rules/armour';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import type { Balance } from '../src/rules/spec';
import { runFor, straightRoute } from './support/battle';

const SHIPPED: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined };
/** One T-72 that no hit knocks out, driving west down a 300 m road to park at the origin (facing west). */
const ONE_TANK: Balance = { ...SHIPPED, column: { ...SHIPPED.column, types: ['t72'], firstAt: 0, every: 1e9 }, position: { x: 5000, y: 5000, radius: 10, hold: 1e9, drain: 0 },
  types: { ...SHIPPED.types, t72: { ...SHIPPED.types.t72!, hp: 1e6 } } };
const FLAT: Balance = { ...ONE_TANK, armour: undefined };
const route = straightRoute(300);
const parked = (b: Balance) => { const s = newBattle([route], b, 1); runFor(s, b, 60); return s; };
const deg = (d: number) => (d * Math.PI) / 180;
const WEST = deg(-90), EAST = deg(90), NORTH = 0;

/** The hit points the parked tank loses to asset `id` laid from `start` to `end`, under table `b`. */
const lossTo = (b: Balance, id: string, start: { x: number; y: number }, end: { x: number; y: number }) => {
  const s = parked(b), a = b.assets.find(q => q.id === id)!, v = s.vehicles[0]!, before = v.hp;
  expect(orderStrike(s, a, a.weapon, start, end)).toBe(true);
  runFor(s, b, 60);
  return before - v.hp;
};

describe('the side-hit rule', () => {
  it('a hit from ahead strikes the front; from the side or from behind, the side', () => {
    expect(hitSideOf(NORTH, NORTH)).toBe('front');
    expect(hitSideOf(NORTH, deg(45))).toBe('front');
    expect(hitSideOf(NORTH, deg(-45))).toBe('front');
    expect(hitSideOf(NORTH, deg(46))).toBe('side');
    expect(hitSideOf(NORTH, EAST)).toBe('side');
    expect(hitSideOf(NORTH, Math.PI)).toBe('side');
    // (Across the ±π seam: a tank facing south, hit from a little east of south.)
    expect(hitSideOf(Math.PI, deg(-170))).toBe('front');
    expect(hitSideOf(NORTH, deg(60), 70)).toBe('front');
    // A hit travelling east comes from the west.
    expect(comingFrom(EAST)).toBeCloseTo(WEST, 9);
  });

  it('a tank facing west takes the whole share from the front, double into its side and rear', () => {
    const s = parked(ONE_TANK), v = s.vehicles[0]!;
    expect(sideShareOn(s, v, EAST)).toBe(1);
    expect(sideShareOn(s, v, NORTH)).toBe(2);
    expect(sideShareOn(s, v, WEST)).toBe(2);
    expect(plannedSidesOf(s, [v], NORTH, true).get(v.id)).toBe('side');
    expect(plannedSidesOf(s, [v], EAST, true).get(v.id)).toBe('front');
    expect(plannedSidesOf(s, [v], NORTH, false).size).toBe(0);
    // A front's tank standing in its line, facing south: struck in its face from the south, in its side from the
    // west; a nest (standing, no facing): flat.
    const tank = { ...v, at: { x: 0, y: 0 }, facing: Math.PI }, nest = { ...v, at: { x: 0, y: 0 } };
    expect(sideShareOn(s, tank, NORTH)).toBe(1);
    expect(sideShareOn(s, tank, EAST)).toBe(2);
    expect(sideShareOn(s, nest, EAST)).toBe(1);
    // No `armour` in the table: every hit flat.
    const f = parked(FLAT);
    expect(sideShareOn(f, f.vehicles[0]!, NORTH)).toBe(1);
  });

  it('the HOG’s gun strafing across a tank or from behind does double; head on, as before', () => {
    const across = [{ x: 0, y: -75 }, { x: 0, y: 75 }] as const, headOn = [{ x: -75, y: 0 }, { x: 75, y: 0 }] as const, fromBehind = [{ x: 75, y: 0 }, { x: -75, y: 0 }] as const;
    const flat = lossTo(FLAT, 'hog', ...across);
    expect(flat).toBeGreaterThan(0);
    expect(lossTo(ONE_TANK, 'hog', ...across)).toBe(2 * flat);
    // (Flying east, into the face of the tank facing west; flying west, into its rear.)
    expect(lossTo(ONE_TANK, 'hog', ...headOn)).toBe(lossTo(FLAT, 'hog', ...headOn));
    expect(lossTo(ONE_TANK, 'hog', ...fromBehind)).toBe(2 * lossTo(FLAT, 'hog', ...fromBehind));
  });

  it('a bomb and a shell stay flat whichever way they are laid', () => {
    for (const id of ['pig', 'light']) {
      const across = [{ x: 0, y: -20 }, { x: 0, y: 20 }] as const, flat = lossTo(FLAT, id, ...across);
      expect(flat).toBeGreaterThan(0);
      expect(lossTo(ONE_TANK, id, ...across)).toBe(flat);
    }
  });
});
