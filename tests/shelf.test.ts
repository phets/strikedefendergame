/**
 * The unit shelf's rules (a video game; the owner's unit shelf, 2026-11-28): six stands, and each unit's turnaround
 * (away, turning, rearming, ready, down) with the share of its rearm done, which drives the shelf's reload.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { buy, canBuy, shopOf, standsTaken } from '../src/rules/shop';
import { newBattle } from '../src/rules/state';
import { orderStrike } from '../src/rules/order';
import { stepBattle } from '../src/rules/step';
import type { Balance } from '../src/rules/spec';
import { rearmOf, storesShown } from '../src/rules/rearm';
import { CHAPTERS, MISSIONS, OUTER, TREES } from '../src/missions';
import { withNode } from '../src/rules/trees';
import { runFor, straightRoute } from './support/battle';

const SHIPPED = balance as unknown as Balance;
const route = straightRoute(3000);
/** A table with no column (nothing shoots back), the fleet `start`, `stands` stands and money to spend. */
const table = (start: string[], stands?: number): Balance => ({
  ...SHIPPED, waves: undefined, column: { ...SHIPPED.column, types: [], firstAt: 1e9, every: 1e9 },
  position: { x: 9000, y: 9000, radius: 10, hold: 1e9, drain: 0 }, fleet: { ...SHIPPED.fleet, start, unlocked: undefined, stands },
});

describe('the shelf’s stands', () => {
  it('six to start: aircraft and artillery share them, those on their way counted; the seventh is refused', () => {
    expect(SHIPPED.fleet?.stands).toBe(6);
    const b = table(['hog', 'light'], 6), s = newBattle([route], b, 1);
    s.money = 1e6;
    for (const id of ['buy-viper', 'buy-heavy', 'buy-pig', 'buy-cobra']) expect(buy(s, id)).toBe(true);
    expect(standsTaken(s)).toBe(6);
    const weasel = shopOf(b).find(i => i.id === 'buy-weasel')!;
    expect(canBuy(s, weasel)).toBe(false);
    expect(buy(s, 'buy-weasel')).toBe(false);
    // One more stand: the seventh fits.
    const more = { ...b, fleet: { ...b.fleet!, stands: 7 } }, t = newBattle([route], more, 1);
    t.money = 1e6;
    for (const id of ['buy-viper', 'buy-heavy', 'buy-pig', 'buy-cobra', 'buy-weasel']) expect(buy(t, id)).toBe(true);
  });

  it('a shot-down aircraft keeps its stand (dark) for the mission', () => {
    const b = table(['hog', 'viper', 'pig', 'cobra', 'weasel', 'buff'], 6), s = newBattle([route], b, 1);
    s.money = 1e6;
    s.airHp.hog = 0;
    expect(buy(s, 'buy-light')).toBe(false);
  });

  it('no mission starts with more units on its line than the six stands', () => {
    for (const c of CHAPTERS) for (const id of c.missions) {
      // (The start line: the mission's own; its `expects` are types to buy.)
      const m = MISSIONS[id]!;
      expect((m.fleet?.start ?? OUTER.roster.start).length, id).toBeLessThanOrEqual(6);
    }
  });
});

describe('a unit’s turnaround, for the shelf’s reload', () => {
  it('an aircraft: away on its pass, back and turning with a round left, ready; emptied, rearming to full, its stores back one by one', () => {
    // (The HOG with its +1 RUN: two charges.)
    const b = withNode(table(['hog']), TREES, 'hog-second-run'), s = newBattle([route], b, 1), a = s.fleet[0]!;
    expect(rearmOf(s, a)).toMatchObject({ state: 'ready', rounds: 2, full: 2, refill: 1 });
    expect(orderStrike(s, a, a.weapon, { x: 1000, y: 0 }, { x: 1200, y: 0 })).toBe(true);
    expect(rearmOf(s, a)).toMatchObject({ state: 'away', rounds: 1 });
    expect(rearmOf(s, a).backAt).toBeGreaterThan(s.time);
    while (rearmOf(s, a).state === 'away') stepBattle(s, b);
    expect(rearmOf(s, a).state === 'turning' || rearmOf(s, a).state === 'ready').toBe(true);
    while (rearmOf(s, a).state !== 'ready') stepBattle(s, b);
    // The second pass empties it: away, then rearming from its landing to its ready time.
    expect(orderStrike(s, a, a.weapon, { x: 1000, y: 0 }, { x: 1200, y: 0 })).toBe(true);
    while (rearmOf(s, a).state === 'away') stepBattle(s, b);
    const v = rearmOf(s, a);
    expect(v).toMatchObject({ state: 'rearming', rounds: 0 });
    expect(v.refill).toBeLessThan(0.1);
    // The stores come back one at a time, never one taken away, all of them as it ends.
    let shown = storesShown(v, 4);
    const seen = [shown];
    while (rearmOf(s, a).state === 'rearming') {
      stepBattle(s, b);
      const now = storesShown(rearmOf(s, a), 4);
      expect(now).toBeGreaterThanOrEqual(shown);
      if (now !== shown) seen.push(now);
      shown = now;
    }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    runFor(s, b, 1);
    expect(rearmOf(s, a)).toMatchObject({ state: 'ready', rounds: 2, refill: 1 });
    expect(storesShown(rearmOf(s, a), 4)).toBe(4);
  });

  it('artillery: never away; its cooldown runs from its order', () => {
    const b = table(['light']), s = newBattle([route], b, 1), a = s.fleet[0]!;
    expect(orderStrike(s, a, a.weapon, { x: 1000, y: 0 }, { x: 1000, y: 0 })).toBe(true);
    expect(rearmOf(s, a)).toMatchObject({ state: 'rearming', refill: 0 });
    runFor(s, b, a.cooldown / 2);
    expect(rearmOf(s, a).refill).toBeCloseTo(0.5, 1);
    runFor(s, b, a.cooldown / 2 + 1);
    expect(rearmOf(s, a).state).toBe('ready');
  });

  it('shot down: down, no stores, never back', () => {
    const b = table(['hog']), s = newBattle([route], b, 1), a = s.fleet[0]!;
    s.airHp.hog = 0;
    expect(rearmOf(s, a).state).toBe('down');
    expect(storesShown(rearmOf(s, a), 4)).toBe(0);
  });
});
