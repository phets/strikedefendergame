/**
 * The route a wave drives (a video game's rules, src/rules/battle.ts waveRouteOf; the rules-must-show audit's row 18):
 * its entry's, or that route's detour once its bridge is down or its dam breached, so the wave sign stands where the
 * wave will come, the same index the rules send it on.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, step, waveRouteOf, type Balance } from '../src/rules/battle';
import { routeOf } from '../src/rules/road';

const B = balance as unknown as Balance;

describe('the route a wave drives', () => {
  it('is its entry’s, by its number among the waves’ routes, or its detour once taken; the rules send it there', () => {
    const b: Balance = { ...B, fleet: undefined, spots: [], position: { x: 0, y: 0, radius: 100, hold: 1e9, drain: 0 }, entries: [[4000, 0], [0, 4000]], waveRoutes: 2,
      waves: { first: 1, every: 1000, before: [1000, 1000, 1000], mixes: [['t72'], ['t72'], ['t72']], growth: [], bonus: 0, bonusGrowth: 0, last: 3, early: 0 } };
    // Two wave routes, then a detour (index 2) for the second.
    const s = newBattle([routeOf([[4000, 0], [0, 0]]), routeOf([[0, 4000], [0, 0]]), routeOf([[0, 4000], [2000, 2000], [0, 0]])], b, 1);
    expect([waveRouteOf(s), waveRouteOf(s, 1), waveRouteOf(s, 2)]).toEqual([0, 1, 0]);
    s.detoured[1] = 2;
    expect(waveRouteOf(s, 1)).toBe(2);
    for (let k = 0; k < 2 * 50; k++) step(s, b);
    s.nextColumn = s.time;
    step(s, b);
    expect(s.vehicles.find(v => v.wave === 1)?.route).toBe(waveRouteOf(s, 1));
  });
});
