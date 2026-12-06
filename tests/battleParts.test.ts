/**
 * The video game's tests: the battle, piece by piece (src/rules/state.ts, spec.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { newBattle, type Vehicle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { isPickable } from '../src/rules/vehicles';
import { buy, canBuy, shopOf, standsTaken } from '../src/rules/shop';
import { approachOf } from '../src/rules/order';
import { withCover } from '../src/rules/cover';
import { straightRoute } from './support/battle';

// A video game's rules: the pieces split out of the old src/rules/battle.ts, each on its own, on a small made-up road.
const B: Balance = { ...(balance as unknown as Balance), waves: undefined, position: { x: 0, y: 0, radius: 200, hold: 20, drain: 1 }, entries: [[3000, 0]] };
const route = straightRoute(3000);
const car = (along: number, at?: { x: number; y: number }): Vehicle => ({ id: 'c0-0', type: B.column.types[0]!, route: 0, slot: 0, along, hp: 100, reloadAt: 0, wave: 0, ...(at ? { at } : {}) });

describe('the battle, piece by piece', () => {
  it('lets a call pick a vehicle under forest only when the table has no cover, and a nest always', () => {
    const forest = withCover(route, x => x > 1000 && x < 2000);
    const open = newBattle([forest], { ...B, column: { ...B.column, cover: false } }, 1);
    const covered = newBattle([forest], { ...B, column: { ...B.column, cover: true } }, 1);
    expect(isPickable(open, car(1500))).toBe(true);
    expect(isPickable(covered, car(1500))).toBe(false);
    expect(isPickable(covered, car(500))).toBe(true);
    expect(isPickable(covered, car(1500, { x: 1500, y: 0 }))).toBe(true);
  });
  it('turns an asset’s approach from degrees to radians', () => {
    expect(approachOf({ ...B.assets[0]!, approach: 90 })).toBeCloseTo(Math.PI / 2);
  });
  it('sells only what the money and the stands allow, and buying fills a stand', () => {
    const s = newBattle([route], { ...B, fleet: { start: [], stands: 1 } }, 1), item = shopOf(s.cfg)[0]!;
    s.money = 0;
    expect(canBuy(s, item)).toBe(false);
    s.money = item.price;
    expect(buy(s, item.id)).toBe(true);
    expect(standsTaken(s)).toBe(1);
    s.money = item.price;
    expect(canBuy(s, item)).toBe(false);
  });
});
