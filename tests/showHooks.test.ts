/**
 * The rules' hooks for the rules-must-show drawing (a video game's rules; the rules-must-show audit's rows 14, 17 and
 * 18): the WEASEL missile's share on a vehicle (src/rules/step.ts missileShare), each bridge's damage as a share of its
 * hit points (src/rules/bridges.ts bridgeHurt), and the route a wave drives, its entry's or its detour once taken
 * (src/rules/state.ts waveRouteOf), the same index the rules send it on.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, waveRouteOf, type Vehicle } from '../src/rules/state';
import { missileShare, stepBattle } from '../src/rules/step';
import { bridgeHurt, type BridgeSpec } from '../src/rules/bridges';
import type { Balance, GuidedSpec } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';

const B = balance as unknown as Balance;
/** A vehicle of type `type` at the start of route 0. */
const vehicle = (type: string): Vehicle => ({ id: type, type, route: 0, slot: 0, along: 0, hp: 100, reloadAt: 0, wave: 0 });

describe('the route a wave drives', () => {
  it('is its entry’s, by its number among the waves’ routes, or its detour once taken; the rules send it there', () => {
    const b: Balance = { ...B, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0], [0, 4000]], waveRoutes: 2,
      waves: { first: 1, every: 1000, before: [1000, 1000, 1000], mixes: [['t72'], ['t72'], ['t72']], growth: [], bonus: 0, bonusGrowth: 0, last: 3, early: 0 } };
    // Two wave routes, then a detour (index 2) for the second.
    const s = newBattle([routeOf([[4000, 0], [0, 0]]), routeOf([[0, 4000], [0, 0]]), routeOf([[0, 4000], [2000, 2000], [0, 0]])], b, 1);
    expect([waveRouteOf(s), waveRouteOf(s, 1), waveRouteOf(s, 2)]).toEqual([0, 1, 0]);
    s.detoured[1] = 2;
    expect(waveRouteOf(s, 1)).toBe(2);
    for (let k = 0; k < 2 * 50; k++) stepBattle(s, b);
    s.nextColumn = s.time;
    stepBattle(s, b);
    expect(s.vehicles.find(v => v.wave === 1)?.route).toBe(waveRouteOf(s, 1));
  });
});

describe('a bridge’s hurt', () => {
  const bridges: BridgeSpec[] = [{ id: 'b1', from: [0, 0], to: [100, 0], hp: 400 }, { id: 'b2', from: [0, 50], to: [100, 50], hp: 200 }];

  it('is its damage over its hit points, 0 while untouched, at most 1, written into the record given', () => {
    const into: Record<string, number> = {};
    expect(bridgeHurt(bridges, { b1: 100 }, into)).toBe(into);
    expect(into).toEqual({ b1: 0.25, b2: 0 });
    bridgeHurt(bridges, { b1: 400, b2: 500 }, into);
    expect(into).toEqual({ b1: 1, b2: 1 });
  });

  it('is nothing on a mission without bridges', () => {
    expect(bridgeHurt(undefined, {}, {})).toEqual({});
  });
});

describe('a guided missile’s share', () => {
  const s = newBattle([routeOf([[4000, 0], [0, 0]])], B, 1), g: GuidedSpec = { lead: 1, standOff: 1, speed: 1, only: 'any', share: 0.5 };

  it('is its share on a vehicle that is not anti-aircraft, the whole on one that is, or with no share or no target', () => {
    expect(missileShare(s, g, vehicle('t72'))).toBe(0.5);
    expect(missileShare(s, g, vehicle('zsu234'))).toBe(1);
    expect(missileShare(s, { ...g, share: undefined }, vehicle('t72'))).toBe(1);
    expect(missileShare(s, g, undefined)).toBe(1);
  });
});
