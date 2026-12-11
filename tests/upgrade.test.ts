/**
 * The shop under a mission (a video game; OL3): a locked type is never sold, and a full fleet buys no more.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { buy, shopOf } from '../src/rules/shop';
import { newBattle } from '../src/rules/state';
import type { Balance } from '../src/rules/spec';
import { missionBalance } from '../src/rules/mission';
import { MISSIONS } from '../src/missions';

const B = balance as unknown as Balance, m = MISSIONS['luebeck-1']!;
const route = { pts: [[0, -200], [0, 0]] as [number, number][], length: 200 } as never;

describe('the shop in a mission', () => {
  it('refuses a type the player has not unlocked', () => {
    const b = missionBalance(B, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    expect(buy(s, 'buy-viper')).toBe(false);
    expect(buy(s, 'buy-hog')).toBe(true);
  });

  it('refuses an aircraft when the flight slots or the shelf’s stands are full', () => {
    // Without the most of a type (below), so the slots and the stands are what fill.
    const b = missionBalance({ ...B, fleet: { ...B.fleet!, perType: undefined } }, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    let bought = 0;
    while (buy(s, 'buy-hog')) bought++;
    // The starting HOG takes a slot and a stand, the battery a stand: whichever fills first.
    expect(bought).toBe(Math.min(b.fleet!.slots! - 1, b.fleet!.stands! - 2));
    expect(shopOf(b).map(i => i.asset)).toEqual(['hog', 'light']);
  });

  it('sells at most 2 of every type, artillery included, those on their way and those shot down counted', () => {
    const b = missionBalance(B, m, ['hog', 'light']), s = newBattle([route], b, 1);
    s.money = 1e6;
    expect(b.fleet!.perType).toBe(2);
    // The start has one HOG and one battery: one more of each, then none.
    expect([buy(s, 'buy-hog'), buy(s, 'buy-hog'), buy(s, 'buy-light'), buy(s, 'buy-light')]).toEqual([true, false, true, false]);
    // A HOG shot down still counts: its stand is dark, not free.
    s.airHp[s.fleet.find(a => a.template === 'hog')!.id] = 0;
    expect(buy(s, 'buy-hog')).toBe(false);
  });
});
