/**
 * The video game's tests: the battle state (src/rules/state.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { cloneBattle, newBattle, waveMix } from '../src/rules/state';
import { positionsOf, type Balance } from '../src/rules/spec';
import { routeOf } from '../src/rules/road';
import { runFor } from './support/battle';

// A video game's rules: the battle's state on its own (src/rules/state.ts), on a small made-up road into the origin.
const B: Balance = { ...(balance as unknown as Balance), waves: undefined, fleet: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const route = routeOf([[3000, 0], [1500, 300], [0, 0]]);

describe('the battle state', () => {
  it('starts with every position held whole and the whole fleet of templates', () => {
    const s = newBattle([route], B, 1);
    expect(s.holds).toEqual(positionsOf(B).map(p => p.hold));
    expect(s.fleet.map(a => a.id)).toEqual(B.assets.map(a => a.id));
  });
  it('copies a battle that can be stepped on without touching the original (the forecast)', () => {
    const s = newBattle([route], B, 1);
    runFor(s, B, B.column.firstAt + 5);
    const before = JSON.stringify({ ...s, rng: s.rng.state, cfg: undefined, routes: undefined });
    const c = cloneBattle(s);
    runFor(c, B, 20);
    expect(c.time).toBeGreaterThan(s.time);
    expect(JSON.stringify({ ...s, rng: s.rng.state, cfg: undefined, routes: undefined })).toBe(before);
    // The copy draws the same numbers the original would.
    expect(cloneBattle(s).rng.next()).toBe(cloneBattle(s).rng.next());
  });
  it('grows the last wave by its growth for every wave past the list', () => {
    const w = { first: 0, every: 10, mixes: [['a'], ['a', 'b']], growth: ['c'], bonus: 0, bonusGrowth: 0 };
    expect(waveMix(w, 1)).toEqual(['a', 'b']);
    expect(waveMix(w, 3)).toEqual(['a', 'b', 'c', 'c']);
  });
});
